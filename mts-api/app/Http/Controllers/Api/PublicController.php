<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Batch;
use App\Models\BatchModule;
use App\Models\ClassModel;
use App\Models\Holiday;
use App\Support\PublicTimetableData;
use Illuminate\Http\Request;

class PublicController extends Controller
{
    private function modules()
    {
        return BatchModule::query()->publiclyVisible();
    }

    private function published()
    {
        return ClassModel::query()->whereIn('status', ['published', 'conducted'])
            ->whereHas('batchModule', fn ($module) => $module->publiclyVisible())
            ->with(ClassModel::TIMETABLE_RELATIONS);
    }

    public function home()
    {
        $now = now(config('timetable.timezone'));
        $upcoming = $this->published()->whereDate('class_date', $now->toDateString())
            ->orderBy('class_date')->orderBy('start_time')->get();

        return response()->json(['success' => true, 'data' => [
            'batches' => Batch::where('is_active', true)->orderBy('batch_number')->get()->map(fn ($batch) => PublicTimetableData::batch($batch)),
            'batch_modules' => $this->modules()->with(['batch', 'module', 'chair.department'])->orderBy('batch_id')->get()->map(fn ($module) => [
                ...PublicTimetableData::module($module),
                'convener' => $module->chair?->only(['id', 'title', 'first_name', 'last_name']),
            ]),
            'upcoming_classes' => $upcoming->map(fn ($class) => PublicTimetableData::classRecord($class)),
            'timezone' => config('timetable.timezone'), 'server_time' => $now->toIso8601String(),
        ]]);
    }

    public function classes(Request $request)
    {
        $data = $request->validate(['batch_id' => 'nullable|integer|min:1', 'batch_module_id' => 'nullable|integer|min:1']);
        abort_unless($request->filled('batch_id') !== $request->filled('batch_module_id'), 422, 'Select one batch or batch module.');
        $query = $this->published();
        if ($request->filled('batch_module_id')) {
            $module = $this->modules()->with(['batch', 'module', 'chair.department'])->findOrFail($data['batch_module_id']);
            $query->where('batch_module_id', $module->id);
            $scope = PublicTimetableData::module($module);
        } else {
            $batch = Batch::where('is_active', true)->findOrFail($data['batch_id']);
            $query->whereHas('batchModule', fn ($module) => $module->where('batch_id', $batch->id));
            $scope = ['batch' => PublicTimetableData::batch($batch), 'module' => null];
        }

        return response()->json(['success' => true, 'data' => $query->orderBy('class_date')->orderBy('start_time')->get()->map(fn ($class) => PublicTimetableData::classRecord($class)), 'scope' => $scope]);
    }

    public function upcoming(Request $request)
    {
        $data = $request->validate(['days' => ['sometimes', 'integer', 'min:1', 'max:90']]);
        $now = now(config('timetable.timezone'));
        $until = $now->copy()->addDays(($data['days'] ?? 60) - 1)->endOfDay();
        $classes = $this->published()->where('status', 'published')
            ->whereDate('class_date', '>=', $now->toDateString())
            ->whereDate('class_date', '<=', $until->toDateString())
            ->where(function ($query) use ($now) {
                $query->whereDate('class_date', '>', $now->toDateString())
                    ->orWhere(fn ($today) => $today->whereDate('class_date', $now->toDateString())
                        ->where('end_time', '>', $now->format('H:i:s')));
            })->orderBy('class_date')->orderBy('start_time')->orderBy('id')->get();

        return response()->json(['success' => true, 'data' => $classes->map(fn ($class) => PublicTimetableData::classRecord($class)),
            'timezone' => config('timetable.timezone'), 'server_time' => $now->toIso8601String(), 'until' => $until->toDateString()]);
    }

    public function holidays()
    {
        return response()->json(['success' => true, 'data' => Holiday::orderBy('holiday_date')->get(['id', 'title', 'holiday_date', 'type', 'description'])]);
    }
}
