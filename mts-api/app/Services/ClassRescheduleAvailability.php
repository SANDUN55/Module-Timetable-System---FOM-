<?php

namespace App\Services;

use App\Models\ClassModel;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ClassRescheduleAvailability
{
    public function lockResources(ClassModel $class): void
    {
        // Take shared resource locks before the individual class row so two
        // moves for the same batch/lecturer cannot both accept an empty slot.
        $batchId = $class->batchModule()->value('batch_id');
        DB::table('batches')->where('id', $batchId)->lockForUpdate()->first();
        $staffIds = $class->staff()->pluck('staff.id');
        DB::table('staff')->whereIn('id', $staffIds)->orderBy('id')->lockForUpdate()->get();
    }

    public function unchanged(ClassModel $class, array $schedule): bool
    {
        $current = [...$class->only(['venue', 'laboratory_id', 'group_name']),
            'class_date' => $class->class_date?->format('Y-m-d'),
            'start_time' => substr($class->start_time ?? '', 0, 5),
            'end_time' => substr($class->end_time ?? '', 0, 5)];
        foreach ($schedule as $field => $value) {
            if ((string) ($current[$field] ?? '') !== (string) ($value ?? '')) {
                return false;
            }
        }

        return true;
    }

    public function assertAvailable(ClassModel $class, array $schedule): void
    {
        $start = Carbon::parse($schedule['class_date'].' '.$schedule['start_time'], config('timetable.timezone'));
        if ($start->lt(now(config('timetable.timezone')))) {
            throw ValidationException::withMessages(['start_time' => 'Choose a future start time for the moved class.']);
        }

        $overlapping = ClassModel::query()->whereKeyNot($class->id)
            ->whereDate('class_date', $schedule['class_date'])
            ->whereNotIn('status', ['cancelled', 'postponed'])
            ->where('start_time', '<', $schedule['end_time'].':00')
            ->where('end_time', '>', $schedule['start_time'].':00');
        $class->loadMissing('batchModule');
        $target = array_replace($class->only(['group_name', 'laboratory_id', 'venue']), $schedule);
        $group = trim($target['group_name'] ?? '');
        $batch = (clone $overlapping)->whereHas('batchModule', fn ($module) => $module->where('batch_id', $class->batchModule->batch_id));
        if ($group !== '') {
            // Different groups can run in parallel, but a whole-batch class
            // and another session for the same group still occupy its time.
            $batch->where(fn ($classes) => $classes->whereNull('group_name')
                ->orWhereRaw('TRIM(group_name) = ?', [''])
                ->orWhereRaw('LOWER(TRIM(group_name)) = ?', [mb_strtolower($group)]));
        }
        if ($batch->lockForUpdate()->first()) {
            throw ValidationException::withMessages(['start_time' => 'This batch or group already has another class at the selected time.']);
        }

        $staffIds = $class->staff()->pluck('staff.id');
        if ($staffIds->isNotEmpty() && (clone $overlapping)->whereHas('staff', fn ($staff) => $staff->whereIn('staff.id', $staffIds))
            ->lockForUpdate()->first()) {
            throw ValidationException::withMessages(['staff_ids' => 'A lecturer assigned to this class already has another class at the selected time.']);
        }

        $labId = $target['laboratory_id'];
        $venue = trim($target['venue'] ?? '');
        if (!$labId && $venue !== '' && (clone $overlapping)->whereRaw('LOWER(TRIM(venue)) = ?', [mb_strtolower($venue)])
            ->lockForUpdate()->first()) {
            throw ValidationException::withMessages(['venue' => 'This venue already has another class at the selected time.']);
        }
        // The laboratory coordinator checks current MTS/shared reservations,
        // active status and operating hours under its own locks before commit.
    }
}
