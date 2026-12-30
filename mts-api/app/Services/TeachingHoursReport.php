<?php

namespace App\Services;

use App\Models\{Batch, ClassModel, Department, ManualTeachingHour, Module, Phase, Staff, Strand, User};
use App\Support\{ClassAccess, RolePolicy, UserEligibility};
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Schema;

/** Shared integer-minute calculation for the dashboard and both export formats. */
class TeachingHoursReport
{
    public function range(array $filters): array
    {
        $now = CarbonImmutable::now(config('timetable.timezone'));
        $start = match ($filters['period'] ?? 'month') {
            'quarter' => $now->startOfMonth()->subMonths(2),
            'year' => $now->startOfYear(),
            default => $now->startOfMonth(),
        };
        return [$filters['from'] ?? $start->format('Y-m-d'), $filters['to'] ?? $now->endOfMonth()->format('Y-m-d')];
    }

    public function options(User $user): array
    {
        $lecturers = $this->lecturerOptions($user);
        $faculty = RolePolicy::allows($user, [RolePolicy::SUPER_ADMIN, RolePolicy::SYSTEM_ADMIN, RolePolicy::MANAGER]);
        $assignments = ClassAccess::modules(\App\Models\BatchModule::query(), $user);
        $moduleIds = $assignments->pluck('module_id');
        $batchIds = ClassAccess::modules(\App\Models\BatchModule::query(), $user)->pluck('batch_id');
        $modules = Module::query()->when(! $faculty, fn ($q) => $q->whereIn('id', $moduleIds))->orderBy('name')->get(['id', 'name', 'code', 'phase_id', 'strand_id']);
        $batches = Batch::query()->when(! $faculty, fn ($q) => $q->whereIn('id', $batchIds))->orderByDesc('batch_number')->get(['id', 'code', 'batch_number', 'academic_year']);
        return ['lecturers' => $lecturers, 'departments' => Department::whereIn('id', array_filter(array_column($lecturers, 'department_id')))->orderBy('name')->get(['id', 'name']),
            'modules' => $modules, 'batches' => $batches,
            'phases' => Phase::when(! $faculty, fn ($q) => $q->whereIn('id', $modules->pluck('phase_id')))->orderBy('name')->get(['id', 'name']),
            'strands' => Strand::when(! $faculty, fn ($q) => $q->whereIn('id', $modules->pluck('strand_id')))->orderBy('name')->get(['id', 'name']),
            'academic_years' => $batches->pluck('academic_year')->filter()->unique()->sort()->values(),
            'programmes' => collect([config('timetable.programme', 'MBBS')])->merge(Schema::hasTable('degree_programs') ? app(ProgramAccess::class)->programs(\App\Models\DegreeProgram::query(), $user)->pluck('code') : [])->merge($this->canReadManual($user) && Schema::hasTable('manual_teaching_hours')
                ? ManualTeachingHour::distinct()->pluck('programme') : [])->unique()->sort()->values()];
    }

    public function build(User $user, array $filters, bool $forExport = false): array
    {
        [$from, $to] = $this->range($filters);
        $summary = $this->blank();
        $lecturers = [];
        $options = $this->lecturerOptions($user);
        foreach ($options as $staff) {
            if ($this->matchesStaff($staff, $filters)) $lecturers[$staff['id']] = [...$staff, ...$this->blank()];
        }
        $modules = [];
        $months = [];
        for ($month = CarbonImmutable::parse($from)->startOfMonth(), $end = CarbonImmutable::parse($to); $month->lte($end); $month = $month->addMonth()) {
            $months[$month->format('Y-m')] = ['month' => $month->format('Y-m'), 'label' => $month->format('M'), ...$this->blank()];
        }
        $sessionPage = (int) ($filters['session_page'] ?? 1);
        $sessionLimit = $forExport ? 0 : $sessionPage * 100;
        $recent = new \SplPriorityQueue();
        $completed = [];
        $programmeTotals = [];
        $sessionCount = 0;
        foreach ($this->sessions($user, $filters) as $session) {
            $id = $session['lecturer_id'];
            $lecturers[$id] ??= ['id' => $id, 'name' => $session['lecturer'], 'department' => $session['department'],
                'department_id' => $session['department_id'], ...$this->blank()];
            $moduleKey = $session['source'] === 'timetable' ? $session['batch_module_id'] : $session['source'].':'.$session['programme'].':'.($session['module_id'] ?? 0).':'.($session['batch_id'] ?? 0);
            $modules[$moduleKey] ??= ['id' => $moduleKey, 'name' => $session['module'], 'code' => $session['module_code'], 'phase' => $session['phase'] ?? null, 'batch' => $session['batch'], ...$this->blank()];
            $monthKey = substr($session['date'], 0, 7);
            foreach ([$session['state'].'_minutes' => $session['minutes'], $session['state'].'_classes' => 1] as $key => $amount) {
                $summary[$key] += $amount;
                $lecturers[$id][$key] += $amount;
                $modules[$moduleKey][$key] += $amount;
                $months[$monthKey][$key] += $amount;
            }
            if ($session['state'] === 'held') {
                $completed[$session['source'].':'.$session['id']] = true;
                $programmeTotals[$session['programme']] = ($programmeTotals[$session['programme']] ?? 0) + $session['minutes'];
                $lecturers[$id]['programme_minutes'][$session['programme']] = ($lecturers[$id]['programme_minutes'][$session['programme']] ?? 0) + $session['minutes'];
                $months[$monthKey]['programme_minutes'][$session['programme']] = ($months[$monthKey]['programme_minutes'][$session['programme']] ?? 0) + $session['minutes'];
            }
            if (($filters['view'] ?? '') !== 'faculty' || $session['state'] === 'held') {
                $sessionCount++;
                // Existing components show latest 100; faculty details have bounded pagination.
                if ($sessionLimit > 0) {
                    $recent->insert($session, [-strtotime($session['date'].' '.$session['start_time']), -$session['id'], -$session['lecturer_id'], $session['source']]);
                    if ($recent->count() > $sessionLimit) $recent->extract();
                }
            }
        }
        $sessions = iterator_to_array($recent, false);
        usort($sessions, fn ($a, $b) => [$b['date'], $b['start_time'], $b['id'], $b['lecturer_id'], $a['source']] <=> [$a['date'], $a['start_time'], $a['id'], $a['lecturer_id'], $b['source']]);
        $sort = $filters['sort'] ?? 'held_minutes';
        $direction = ($filters['direction'] ?? ($sort === 'name' || $sort === 'department' ? 'asc' : 'desc')) === 'asc' ? 1 : -1;
        $lecturers = array_values($lecturers);
        usort($lecturers, fn ($a, $b) => $direction * ((is_string($a[$sort]) ? strcasecmp($a[$sort], $b[$sort]) : $a[$sort] <=> $b[$sort]) ?: strcasecmp($a['name'], $b['name'])));
        $count = count($lecturers);
        $page = (int) ($filters['page'] ?? 1);
        $perPage = (int) ($filters['per_page'] ?? 25);
        return ['period' => $filters['period'] ?? 'month', 'from' => $from, 'to' => $to, 'timezone' => config('timetable.timezone'),
            'faculty_name' => config('timetable.faculty_name', 'Faculty of Medicine'), 'generated_at' => CarbonImmutable::now(config('timetable.timezone'))->toIso8601String(),
            'summary' => $summary, 'total_lecturers' => $count, 'completed_classes' => count($completed), 'selected_period_minutes' => $summary['held_minutes'],
            'applied_filters' => $this->filterLabels($filters, $options), 'lecturer_options' => $options,
            'department_options' => collect($options)->filter(fn ($staff) => $staff['department_id'])->map(fn ($staff) => ['id' => $staff['department_id'], 'name' => $staff['department']])->unique('id')->sortBy('name')->values()->all(),
            'lecturers' => ($filters['view'] ?? '') === 'faculty' ? array_slice($lecturers, ($page - 1) * $perPage, $perPage) : $lecturers,
            'all_lecturers' => $lecturers, 'modules' => array_values($modules), 'months' => array_values($months), 'programme_totals' => $programmeTotals,
            'pagination' => ['current_page' => $page, 'per_page' => $perPage, 'total' => $count, 'last_page' => max(1, (int) ceil($count / $perPage))],
            'session_count' => $sessionCount, 'sessions' => array_slice($sessions, ((int) ($filters['session_page'] ?? 1) - 1) * 100, 100),
            'session_pagination' => ['current_page' => (int) ($filters['session_page'] ?? 1), 'per_page' => 100, 'total' => $sessionCount, 'last_page' => max(1, (int) ceil($sessionCount / 100))]];
    }

    /** Chunk-loaded models avoid retaining the timetable graph for large exports. */
    public function sessions(User $user, array $filters): \Generator
    {
        [$from, $to] = $this->range($filters);
        $now = CarbonImmutable::now(config('timetable.timezone'));
        if (RolePolicy::allows($user, [1, 2, 3, 4, 6]) && (empty($filters['programme']) || $filters['programme'] === config('timetable.programme', 'MBBS')) && empty($filters['program_module_id']) && empty($filters['program_batch_id']) && (empty($filters['approval_status']) || $filters['approval_status'] === 'approved')) {
            $query = ClassAccess::classes(ClassModel::query(), $user)->whereIn('status', ['scheduled', 'published', 'conducted'])
                ->whereBetween('class_date', [$from, $to]);
            $this->academicFilters($query, $filters, 'batchModule.module', 'batchModule.batch');
            if (! empty($filters['activity_type_id'])) $query->where('activity_type_id', $filters['activity_type_id']);
            $query->with(['staff.department', 'batchModule' => fn ($q) => $q->without(['coChair', 'secondManager']), 'batchModule.module', 'batchModule.batch', 'attendanceReports:id,class_id,reported_by,was_held']);
            foreach ($query->lazyById(250, 'classes.id', 'id') as $class) {
                if (! $class->class_date || ! $class->start_time || ! $class->end_time) continue;
                $day = $class->class_date->format('Y-m-d');
                $starts = CarbonImmutable::parse($day.' '.$class->start_time, config('timetable.timezone'));
                $ends = CarbonImmutable::parse($day.' '.$class->end_time, config('timetable.timezone'));
                $minutes = intdiv($ends->getTimestamp() - $starts->getTimestamp(), 60);
                if ($minutes <= 0) continue;
                $reports = $class->attendanceReports->unique('reported_by');
                $held = $reports->where('was_held', true)->count();
                $notHeld = $reports->count() - $held;
                $state = match (true) {
                    $ends->gt($now) => 'upcoming',
                    $held >= 2 => 'held',
                    $notHeld >= 2 => 'not_held',
                    $held === 1 && $notHeld === 1 => 'disputed',
                    default => 'pending',
                };
                foreach ($class->staff as $staff) {
                    if ($this->selfOnly($user) && (int) $staff->id !== (int) $user->staff_id) continue;
                    $info = $this->staffInfo($staff);
                    if (! $this->matchesStaff($info, $filters)) continue;
                    yield ['id' => $class->id, 'source' => 'timetable', 'lecturer_id' => $staff->id, 'lecturer' => $info['name'],
                        'department' => $info['department'], 'department_id' => $info['department_id'], 'programme' => config('timetable.programme', 'MBBS'),
                        'date' => $day, 'start_time' => substr($class->start_time, 0, 5), 'end_time' => substr($class->end_time, 0, 5),
                        'topic' => $class->topic, 'module_id' => $class->batchModule?->module_id, 'module' => $class->batchModule?->module?->name ?? 'Module',
                        'phase' => $class->batchModule?->module?->phase?->only(['id', 'code', 'name']),
                        'module_code' => $class->batchModule?->module?->code, 'batch_module_id' => $class->batch_module_id,
                        'batch_id' => $class->batchModule?->batch_id, 'batch' => $class->batchModule?->batch?->batch_number,
                        'minutes' => $minutes, 'state' => $state, 'reports' => $reports->count()];
                }
            }
        }
        if ($this->canReadManual($user) && Schema::hasTable('manual_teaching_hours') && empty($filters['activity_type_id']) && empty($filters['program_module_id']) && empty($filters['program_batch_id']) && (empty($filters['approval_status']) || $filters['approval_status'] === 'approved')) {
            $query = ManualTeachingHour::whereBetween('class_date', [$from, $to]);
            $this->academicFilters($query, $filters, 'module', 'batch');
            if (! empty($filters['programme'])) $query->where('programme', $filters['programme']);
            foreach ($query->with(['staff.department', 'module', 'batch'])->lazyById(250) as $record) {
                $info = $this->staffInfo($record->staff);
                if (! $this->matchesStaff($info, $filters)) continue;
                yield ['id' => $record->id, 'source' => 'manual', 'lecturer_id' => $record->staff_id, 'lecturer' => $info['name'],
                    'department' => $info['department'], 'department_id' => $info['department_id'], 'programme' => $record->programme,
                    'date' => $record->class_date->format('Y-m-d'), 'start_time' => substr($record->start_time, 0, 5), 'end_time' => substr($record->end_time, 0, 5),
                    'topic' => $record->topic, 'module_id' => $record->module_id, 'module' => $record->module?->name ?? 'Manual teaching',
                    'phase' => $record->module?->phase?->only(['id', 'code', 'name']),
                    'module_code' => $record->module?->code, 'batch_module_id' => null, 'batch_id' => $record->batch_id, 'batch' => $record->batch?->batch_number,
                    'minutes' => $record->minutes, 'state' => 'held', 'reports' => 0];
            }
        }
        yield from app(ExternalTeachingHours::class)->sessions($user, $filters);
    }

    private function academicFilters(Builder $query, array $filters, string $module, string $batch): void
    {
        foreach (['phase_id', 'strand_id'] as $key) {
            if (! empty($filters[$key])) $query->whereHas($module, fn ($q) => $q->where($key, $filters[$key]));
        }
        if (! empty($filters['module_id'])) $query->whereHas($module, fn ($q) => $q->whereKey($filters['module_id']));
        if (! empty($filters['batch_id'])) $query->whereHas($batch, fn ($q) => $q->whereKey($filters['batch_id']));
        if (! empty($filters['academic_year'])) $query->whereHas($batch, fn ($q) => $q->where('academic_year', $filters['academic_year']));
    }

    private function lecturerOptions(User $user): array
    {
        $faculty = RolePolicy::allows($user, [RolePolicy::SUPER_ADMIN, RolePolicy::SYSTEM_ADMIN, RolePolicy::MANAGER]);
        $query = Staff::query()->with('department');
        if ($this->selfOnly($user)) $query->whereKey($user->staff_id ?: 0);
        elseif (! $faculty) $query->where(function ($q) use ($user) {
            $q->whereHas('classes', fn ($c) => ClassAccess::classes($c, $user));
            if (Schema::hasTable('external_session_lecturers')) $q->orWhereIn('id', \App\Models\ExternalSessionLecturer::whereHas('session', fn ($s) => app(ProgramAccess::class)->sessions($s, $user))->select('staff_id'));
        });
        else $query->where(function ($q) use ($user) {
            $eligible = UserEligibility::staff(Staff::query(), RolePolicy::LECTURER)->select('staff.id');
            $q->whereIn('staff.id', $eligible)->orWhereHas('classes');
            if ($this->canReadManual($user) && Schema::hasTable('manual_teaching_hours')) {
                $q->orWhereIn('staff.id', ManualTeachingHour::select('staff_id'));
            }
            if (Schema::hasTable('external_session_lecturers')) $q->orWhereIn('staff.id', \App\Models\ExternalSessionLecturer::whereHas('session', fn ($s) => app(ProgramAccess::class)->sessions($s, $user))->select('staff_id'));
        });
        // Include eligible lecturers with zero hours and historical teachers after role/account changes.
        return $query->orderBy('last_name')->orderBy('first_name')->get()->map(fn ($s) => [
            ...$this->staffInfo($s), 'designation' => $s->designation,
            'selectable' => !$s->directory_source_id || ($s->is_active
                && in_array($s->directory_category_id, StaffProvisioning::TEACHING_CATEGORIES, true)),
        ])->all();
    }

    private function staffInfo(Staff $staff): array
    {
        return ['id' => $staff->id, 'name' => $staff->full_name, 'department' => $staff->department?->name ?? 'Unassigned', 'department_id' => $staff->department_id];
    }

    private function matchesStaff(array $staff, array $filters): bool
    {
        return (empty($filters['lecturer_id']) || (int) $filters['lecturer_id'] === (int) $staff['id'])
            && (empty($filters['department_id']) || (int) $filters['department_id'] === (int) $staff['department_id'])
            && (empty($filters['search']) || str_contains(mb_strtolower($staff['name'].' '.$staff['department']), mb_strtolower(trim($filters['search']))));
    }

    private function selfOnly(User $user): bool
    {
        return RolePolicy::allows($user, [RolePolicy::LECTURER]) && ! RolePolicy::allows($user, [RolePolicy::SUPER_ADMIN, RolePolicy::SYSTEM_ADMIN, RolePolicy::MANAGER, RolePolicy::MODULE_CHAIR]);
    }

    private function canReadManual(User $user): bool
    {
        return RolePolicy::allows($user, [RolePolicy::SUPER_ADMIN, RolePolicy::MANAGER]);
    }

    private function blank(): array
    {
        return ['held_minutes' => 0, 'not_held_minutes' => 0, 'pending_minutes' => 0, 'disputed_minutes' => 0, 'upcoming_minutes' => 0,
            'held_classes' => 0, 'not_held_classes' => 0, 'pending_classes' => 0, 'disputed_classes' => 0, 'upcoming_classes' => 0];
    }

    private function filterLabels(array $filters, array $lecturers): array
    {
        $labels = [];
        $models = ['department_id' => Department::class, 'module_id' => Module::class, 'phase_id' => Phase::class, 'strand_id' => Strand::class];
        foreach ($models as $key => $model) if (! empty($filters[$key])) $labels[str_replace('_id', '', $key)] = $model::find($filters[$key])?->name ?? $filters[$key];
        if (! empty($filters['lecturer_id'])) $labels['lecturer'] = collect($lecturers)->firstWhere('id', (int) $filters['lecturer_id'])['name'] ?? 'Selected lecturer';
        if (! empty($filters['batch_id'])) { $batch = Batch::find($filters['batch_id']); $labels['batch'] = $batch?->batch_number ? 'Batch '.$batch->batch_number : $batch?->code; }
        foreach (['academic_year', 'programme', 'search'] as $key) if (! empty($filters[$key])) $labels[$key] = $filters[$key];
        return $labels;
    }
}
