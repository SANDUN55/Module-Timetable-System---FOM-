<?php
namespace App\Services;

use App\Models\{DegreeProgram, ExternalTeachingSession, User};

/** Consolidates the existing authoritative report, without redefining MBBS attendance eligibility. */
class CombinedTeachingHoursReport
{
    public function __construct(private TeachingHoursReport $report, private ProgramAccess $access) {}
    public function build(User $user, array $filters, bool $export = false): array
    {
        $result = $this->report->build($user, [...$filters, 'view' => 'faculty'], $export);
        $codes = collect([config('timetable.programme', 'MBBS')])
            ->merge($this->access->programs(DegreeProgram::query(), $user)->pluck('code'))->merge(array_keys($result['programme_totals']))->unique()->values()->all();
        $transform = function ($row) use ($codes) {
            $row['programme_minutes'] = array_replace(array_fill_keys($codes, 0), $row['programme_minutes'] ?? []);
            $row['mbbs_minutes'] = $row['programme_minutes'][config('timetable.programme', 'MBBS')] ?? 0;
            $row['external_minutes'] = $row['held_minutes'] - $row['mbbs_minutes'];
            $row['total_minutes'] = $row['held_minutes'];
            return $row;
        };
        $result['lecturers'] = array_map($transform, $result['lecturers']);
        $result['all_lecturers'] = array_map($transform, $result['all_lecturers']);
        $result['programme_columns'] = $codes;
        $result['programme_totals'] = array_replace(array_fill_keys($codes, 0), $result['programme_totals']);
        $result['summary']['mbbs_minutes'] = $result['programme_totals'][config('timetable.programme', 'MBBS')] ?? 0;
        $result['summary']['external_minutes'] = $result['summary']['held_minutes'] - $result['summary']['mbbs_minutes'];
        $departments = [];
        foreach ($result['all_lecturers'] as $row) {
            $key = $row['department_id'] ?? 0;
            $departments[$key] ??= ['id' => $key, 'name' => $row['department'], 'minutes' => 0];
            $departments[$key]['minutes'] += $row['held_minutes'];
        }
        $result['departments'] = array_values($departments);
        $query = $this->access->sessions(ExternalTeachingSession::query(), $user)->whereBetween('teaching_date', [$result['from'], $result['to']]);
        foreach (['degree_program_id', 'program_module_id', 'program_batch_id', 'activity_type_id'] as $key) if (! empty($filters[$key])) $query->where($key, $filters[$key]);
        if (! empty($filters['programme'])) $query->whereHas('program', fn ($p) => $p->where('code', $filters['programme']));
        if (! empty($filters['lecturer_id'])) $query->whereHas('allocations', fn ($a) => $a->where('staff_id', $filters['lecturer_id']));
        if (! empty($filters['department_id'])) $query->whereHas('allocations.staff', fn ($a) => $a->where('department_id', $filters['department_id']));
        if (! empty($filters['academic_year'])) $query->whereHas('batch', fn ($b) => $b->where('academic_year', $filters['academic_year']));
        $result['status_counts'] = $query->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status')->all();
        $result['title'] = 'Combined MBBS and Programme Teaching Hours';
        $result['report_type'] = 'combined';
        return $result;
    }
}
