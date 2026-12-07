<?php
namespace App\Services;

use App\Models\{ClassModel, ExternalTeachingSession, ManualTeachingHour, User};
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\ValidationException;

class ExternalTeachingHours
{
    public function minutes(string $start, string $end, int $break = 0): int
    {
        $time = fn ($value) => ((int) substr($value, 0, 2)) * 60 + ((int) substr($value, 3, 2));
        $duration = $time($end) - $time($start);
        if ($duration <= 0) throw ValidationException::withMessages(['end_time' => 'End time must follow start time within the same day. Overnight sessions are not supported.']);
        if ($break !== 0) throw ValidationException::withMessages(['break_minutes' => 'Other programme teaching uses the full session duration, without a break deduction.']);
        return $duration;
    }
    public function fullAllocations(array $allocations, int $minutes): array
    {
        $allocations = array_map(fn ($allocation) => ['staff_id' => $allocation['staff_id'], 'credited_minutes' => $minutes], $allocations);
        $this->validateAllocations($allocations, $minutes, 'full_per_lecturer');
        return $allocations;
    }
    public function validateAllocations(array $allocations, int $minutes, string $rule): void
    {
        if (! $allocations || count(array_unique(array_column($allocations, 'staff_id'))) !== count($allocations)) {
            throw ValidationException::withMessages(['allocations' => 'Select at least one lecturer, with each lecturer selected only once.']);
        }
        foreach ($allocations as $allocation) {
            if ($allocation['credited_minutes'] < 1 || $allocation['credited_minutes'] > $minutes) {
                throw ValidationException::withMessages(['allocations' => 'Each lecturer must receive positive minutes, up to the net session duration.']);
            }
        }
        if ($rule !== 'full_per_lecturer' && array_sum(array_column($allocations, 'credited_minutes')) > $minutes) {
            throw ValidationException::withMessages(['allocations' => 'Shared allocations cannot exceed the net session duration. Split the minutes between lecturers.']);
        }
    }
    public function conflicts(array $data, ?int $exclude = null): array
    {
        $staff = array_column($data['allocations'], 'staff_id');
        $result = [];
        $overlap = fn ($q) => $q->where('start_time', '<', $data['end_time'])->where('end_time', '>', $data['start_time']);
        $external = ExternalTeachingSession::whereDate('teaching_date', $data['teaching_date'])->where('status', '!=', 'cancelled')
            ->when($exclude, fn ($q) => $q->where('id', '!=', $exclude))->where($overlap)
            ->whereHas('allocations', fn ($q) => $q->whereIn('staff_id', $staff))->get(['id', 'start_time', 'end_time']);
        foreach ($external as $record) $result[] = 'An assigned lecturer has another programme session at '.substr($record->start_time, 0, 5).'–'.substr($record->end_time, 0, 5).'.';
        $mbbs = ClassModel::whereDate('class_date', $data['teaching_date'])->whereNotIn('status', ['cancelled', 'postponed'])
            ->where($overlap)->whereHas('staff', fn ($q) => $q->whereIn('staff.id', $staff))->get(['id', 'start_time', 'end_time']);
        foreach ($mbbs as $record) {
            if (substr($record->start_time, 0, 5) === $data['start_time'] && substr($record->end_time, 0, 5) === $data['end_time']) {
                throw ValidationException::withMessages(['duplicate' => 'A lecturer already has an MBBS session with these exact times. Do not enter the same teaching in both workflows.']);
            }
            $result[] = 'An assigned lecturer has an overlapping MBBS class at '.substr($record->start_time, 0, 5).'–'.substr($record->end_time, 0, 5).'.';
        }
        if (Schema::hasTable('manual_teaching_hours')) {
            foreach (ManualTeachingHour::whereDate('class_date', $data['teaching_date'])->whereIn('staff_id', $staff)->where($overlap)->get() as $record) {
                if (substr($record->start_time, 0, 5) === $data['start_time'] && substr($record->end_time, 0, 5) === $data['end_time']) {
                    throw ValidationException::withMessages(['duplicate' => 'This lecturer already has a legacy manual record for these exact times. Correct the existing record instead of counting it twice.']);
                }
                $result[] = 'An assigned lecturer has an overlapping legacy manual teaching record.';
            }
        }
        return array_values(array_unique($result));
    }

    /** Match the existing report row contract; one row per approved lecturer allocation. */
    public function sessions(User $user, array $filters): \Generator
    {
        if (! Schema::hasTable('external_teaching_sessions')) return;
        if (array_filter(array_intersect_key($filters, array_flip(['phase_id', 'strand_id', 'module_id', 'batch_id'])))) return;
        if (! empty($filters['approval_status']) && $filters['approval_status'] !== 'approved') return;
        [$from, $to] = app(TeachingHoursReport::class)->range($filters);
        $query = app(ProgramAccess::class)->sessions(ExternalTeachingSession::query(), $user)->where('status', 'approved')
            ->whereBetween('teaching_date', [$from, $to])->whereNotNull('approved_at')->whereNotNull('approved_by')
            ->whereDoesntHave('allocations', fn ($a) => $a->where('verification_status', '!=', 'verified')->orWhereNull('verified_at')->orWhereNull('verified_by'));
        foreach (['degree_program_id', 'program_module_id', 'program_batch_id', 'activity_type_id'] as $key) {
            if (! empty($filters[$key])) $query->where($key, $filters[$key]);
        }
        if (! empty($filters['programme'])) $query->whereHas('program', fn ($q) => $q->where('code', $filters['programme']));
        if (! empty($filters['academic_year'])) $query->whereHas('batch', fn ($q) => $q->where('academic_year', $filters['academic_year']));
        foreach ($query->with(['program', 'module', 'batch', 'allocations.staff.department'])->lazyById(200) as $session) {
            if (CarbonImmutable::parse($session->teaching_date->format('Y-m-d').' '.$session->end_time, config('timetable.timezone'))->isFuture()) continue;
            foreach ($session->allocations as $allocation) {
                $staff = $allocation->staff;
                if (! empty($filters['lecturer_id']) && (int) $staff->id !== (int) $filters['lecturer_id']) continue;
                if (! empty($filters['department_id']) && (int) $staff->department_id !== (int) $filters['department_id']) continue;
                if (! empty($filters['search']) && ! str_contains(mb_strtolower($staff->full_name.' '.$staff->department?->name), mb_strtolower(trim($filters['search'])))) continue;
                if (\App\Support\RolePolicy::allows($user, [6]) && (int) $staff->id !== (int) $user->staff_id) continue;
                yield ['id' => $session->id, 'allocation_id' => $allocation->id, 'source' => 'external', 'lecturer_id' => $staff->id,
                    'lecturer' => $staff->full_name, 'department' => $staff->department?->name ?? 'Unassigned', 'department_id' => $staff->department_id,
                    'programme' => $session->program->code, 'date' => $session->teaching_date->format('Y-m-d'),
                    'start_time' => substr($session->start_time, 0, 5), 'end_time' => substr($session->end_time, 0, 5), 'topic' => $session->topic,
                    'module_id' => $session->program_module_id, 'module' => $session->module->module_name, 'module_code' => $session->module->module_code,
                    'batch_module_id' => null, 'batch_id' => $session->program_batch_id, 'batch' => $session->batch->batch_code,
                    'minutes' => $allocation->credited_minutes, 'state' => 'held', 'reports' => 0];
            }
        }
    }
}
