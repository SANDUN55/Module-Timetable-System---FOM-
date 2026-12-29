<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\{ClassModel, ManualTeachingHour, Staff};
use App\Services\StaffProvisioning;
use App\Support\{RolePolicy, UserEligibility};
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ManualTeachingHoursController extends Controller
{
    private const RELATIONS = ['staff:id,title,first_name,last_name,department_id', 'staff.department:id,name', 'module:id,name,code,phase_id', 'batch:id,batch_number,code'];

    public function index(Request $request)
    {
        abort_unless(RolePolicy::allows($request->user(), [RolePolicy::SUPER_ADMIN, RolePolicy::MANAGER]), 403);
        $data = $request->validate(['page' => ['sometimes', 'integer', 'min:1'], 'per_page' => ['sometimes', 'integer', 'between:1,100']]);
        return ManualTeachingHour::with(self::RELATIONS)
            ->orderByDesc('class_date')->orderByDesc('id')->paginate($data['per_page'] ?? 25);
    }

    public function store(Request $request)
    {
        $this->authorizeWrite($request);
        $data = $this->validated($request);
        $record = DB::transaction(function () use ($request, $data) {
            // Serialize entries for one lecturer and reject duplicate timetable credits.
            DB::table('staff')->where('id', $data['staff_id'])->lockForUpdate()->first();
            $this->checkOverlap($data);
            app(StaffProvisioning::class)->lecturers([$data['staff_id']]);
            return ManualTeachingHour::create([...$data, 'created_by' => $request->user()->id,
                'updated_by' => $request->user()->id, 'confirmed_by' => $request->user()->id]);
        });
        return response()->json(['data' => $record->load(self::RELATIONS), 'message' => 'Completed teaching hours recorded.'], 201);
    }

    public function update(Request $request, ManualTeachingHour $manualTeachingHour)
    {
        $this->authorizeWrite($request);
        $data = $this->validated($request, $manualTeachingHour);
        DB::transaction(function () use ($request, $data, $manualTeachingHour) {
            DB::table('staff')->whereIn('id', array_unique([$manualTeachingHour->staff_id, $data['staff_id']]))->orderBy('id')->lockForUpdate()->get();
            $manualTeachingHour->refresh();
            $this->checkOverlap($data, $manualTeachingHour->id);
            if ((int) $manualTeachingHour->staff_id !== (int) $data['staff_id']) {
                app(StaffProvisioning::class)->lecturers([$data['staff_id']]);
            }
            $manualTeachingHour->update([...$data, 'updated_by' => $request->user()->id, 'confirmed_by' => $request->user()->id]);
        });
        return response()->json(['data' => $manualTeachingHour->load(self::RELATIONS), 'message' => 'Teaching hours updated.']);
    }

    public function destroy(Request $request, ManualTeachingHour $manualTeachingHour)
    {
        $this->authorizeWrite($request);
        $manualTeachingHour->update(['updated_by' => $request->user()->id]);
        $manualTeachingHour->delete();
        return response()->json(['message' => 'Teaching hours removed.']);
    }

    private function authorizeWrite(Request $request): void
    {
        abort_unless(RolePolicy::allows($request->user(), [RolePolicy::SUPER_ADMIN]), 403);
    }

    private function validated(Request $request, ?ManualTeachingHour $record = null): array
    {
        $input = [...($record ? $record->only(['staff_id', 'programme', 'topic', 'class_date', 'start_time', 'end_time', 'module_id', 'batch_id']) : []), ...$request->all()];
        if ($record && ! $request->has('class_date')) $input['class_date'] = $record->class_date->format('Y-m-d');
        if ($record && ! $request->has('start_time')) $input['start_time'] = substr($record->start_time, 0, 5);
        if ($record && ! $request->has('end_time')) $input['end_time'] = substr($record->end_time, 0, 5);
        $data = validator($input, [
            'staff_id' => ['required', 'integer', 'exists:staff,id'], 'programme' => ['required', 'string', 'max:100'],
            'topic' => ['required', 'string', 'max:255'], 'class_date' => ['required', 'date_format:Y-m-d'],
            'start_time' => ['required', 'date_format:H:i'], 'end_time' => ['required', 'date_format:H:i', 'after:start_time'],
            'batch_id' => ['nullable', 'integer', 'exists:batches,id'], 'module_id' => ['nullable', 'integer', 'exists:modules,id'],
            'confirmed' => ['required', 'accepted'],
        ])->validate();
        if ((int) $record?->staff_id !== (int) $data['staff_id'] && !Staff::whereKey($data['staff_id'])->where(function ($q) {
            $q->whereIn('staff.id', UserEligibility::staff(Staff::query(), RolePolicy::LECTURER)->select('staff.id'))
                ->orWhere(fn ($local) => $local->whereNull('directory_source_id')
                    ->where(fn ($history) => $history->whereHas('classes')->orWhereIn('staff.id', ManualTeachingHour::select('staff_id'))));
        })->exists()) throw ValidationException::withMessages(['staff_id' => 'Select an eligible staff member.']);
        $ends = CarbonImmutable::parse($data['class_date'].' '.$data['end_time'], config('timetable.timezone'));
        if ($ends->gt(CarbonImmutable::now(config('timetable.timezone')))) {
            throw ValidationException::withMessages(['class_date' => 'Only completed teaching sessions may be recorded.']);
        }
        $starts = CarbonImmutable::parse($data['class_date'].' '.$data['start_time'], config('timetable.timezone'));
        $data['minutes'] = intdiv($ends->getTimestamp() - $starts->getTimestamp(), 60);
        $data['programme'] = trim($data['programme']);
        $data['topic'] = trim($data['topic']);
        unset($data['confirmed']);
        return $data;
    }

    private function checkOverlap(array $data, ?int $except = null): void
    {
        $duplicate = ManualTeachingHour::where('staff_id', $data['staff_id'])->whereDate('class_date', $data['class_date'])
            ->when($except, fn ($q) => $q->whereKeyNot($except))
            ->where('start_time', '<', $data['end_time'])->where('end_time', '>', $data['start_time'])->exists();
        $scheduled = ClassModel::whereHas('staff', fn ($q) => $q->where('staff.id', $data['staff_id']))
            ->whereDate('class_date', $data['class_date'])->whereIn('status', ['scheduled', 'published', 'conducted'])
            ->where('start_time', '<', $data['end_time'])->where('end_time', '>', $data['start_time'])->exists();
        if ($duplicate || $scheduled) throw ValidationException::withMessages(['start_time' => 'This lecturer already has a teaching session overlapping this time. Edit the existing record to avoid duplicate hours.']);
    }
}
