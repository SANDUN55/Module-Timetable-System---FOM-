<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BatchRepresentative;
use App\Models\ClassAttendanceReport;
use App\Models\ClassModel;
use App\Support\ClassAccess;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ClassAttendanceController extends Controller
{
    public function store(Request $request, ClassModel $class)
    {
        abort_unless($request->user()->hasRole('Batch Representative'), 403, 'Only batch representatives can report whether a class was held.');
        abort_unless(ClassAccess::classes(ClassModel::query(), $request->user())->whereKey($class->id)->exists(), 403, 'This class is not assigned to you.');
        $data = $request->validate(['was_held' => 'required|boolean', 'note' => 'nullable|string|max:1000']);
        $report = DB::transaction(function () use ($request, $class, $data) {
            $locked = ClassModel::lockForUpdate()->findOrFail($class->id);
            abort_unless(in_array($locked->status, ['published', 'conducted'], true) && $locked->attendanceEndsAt()?->lte(now()), 422, 'You can report attendance only after the class has finished.');
            $rep = BatchRepresentative::where('user_id', $request->user()->id)->where('is_active', true)
                ->whereHas('batchModules', fn ($module) => $module->where('batch_module.id', $locked->batch_module_id))->firstOrFail();
            abort_if($locked->attendanceReports()
                ->where(fn ($query) => $query->where('reported_by', $request->user()->id)->orWhere('representative_id', $rep->id))
                ->exists(), 409, 'You already confirmed this class. Your response cannot be changed.');

            return ClassAttendanceReport::create([
                'class_id' => $locked->id, 'representative_id' => $rep->id,
                'reported_by' => $request->user()->id, 'was_held' => $data['was_held'], 'note' => $data['note'] ?? null, 'reported_at' => now()]);
        });
        return response()->json(['success' => true, 'message' => 'Class attendance confirmation saved.', 'data' => $report]);
    }
}
