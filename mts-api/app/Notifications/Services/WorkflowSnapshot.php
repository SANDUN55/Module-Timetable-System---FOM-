<?php

namespace App\Notifications\Services;

use App\Models\BatchModule;
use App\Models\ClassAttendanceReport;
use App\Models\ClassModel;
use Illuminate\Http\Request;

class WorkflowSnapshot
{
    public function __construct(private RecipientResolver $recipients) {}

    public function module(int $id): ?array
    {
        $module = BatchModule::with(['module', 'batch', 'representatives'])->find($id);
        if (! $module) {
            return null;
        }

        return [
            'id' => $module->id, 'type' => 'batch_module',
            'chair_ids' => array_values(array_filter([(int) $module->chair_id, (int) $module->deputy_chair_id])),
            'manager_ids' => collect([$module->co_chair_id, $module->second_manager_id])->filter()->map(fn ($id) => (int) $id)->unique()->sort()->values()->all(),
            'representative_ids' => $module->representatives->pluck('id')->sort()->values()->all(),
            'variables' => ['module_name' => $module->module?->name ?? '', 'module_code' => $module->module?->code ?? '',
                'batch_code' => (string) ($module->batch?->code ?: $module->batch?->batch_number),
                'application_url' => rtrim(config('notifications.application_url'), '/'),
                'action_url' => rtrim(config('notifications.application_url'), '/').'/batch-modules'],
            'recipients' => $this->recipients->module($module),
        ];
    }

    public function classRecord(int $id): ?array
    {
        $class = ClassModel::with(['batchModule.module', 'batchModule.batch', 'staff'])->find($id);
        if (! $class) {
            return null;
        }
        $module = $class->batchModule ? $this->module($class->batch_module_id) : null;
        $schedule = ['class_date' => $class->class_date?->format('Y-m-d') ?? '', 'start_time' => substr($class->start_time ?? '', 0, 5),
            'end_time' => substr($class->end_time ?? '', 0, 5), 'venue' => $class->venue ?? '', 'laboratory_id' => $class->laboratory_id];

        return [
            'id' => $class->id, 'type' => 'class', 'status' => $class->status, 'schedule' => $schedule,
            'staff_ids' => $class->staff->pluck('id')->sort()->values()->all(),
            'last_history_id' => (int) $class->histories()->max('id'),
            'variables' => [...($module['variables'] ?? []), 'class_topic' => $class->topic ?? 'Class', ...collect($schedule)->except('laboratory_id')->all(),
                'lecturer_names' => $class->staff->map->full_name->implode(', '),
                'action_url' => rtrim(config('notifications.application_url'), '/').'/timetable?batch_module_id='.$class->batch_module_id],
            'recipients' => $this->recipients->classRecipients($class),
        ];
    }

    public function report(int $classId, int $userId): ?array
    {
        $report = ClassAttendanceReport::where('class_id', $classId)->where('reported_by', $userId)->first();

        return $report ? ['id' => $report->id, 'was_held' => $report->was_held, 'note' => $report->note,
            'reported_at' => $report->reported_at?->toIso8601String()] : null;
    }

    public function context(Request $request): ?array
    {
        $controller = class_basename($request->route()->getControllerClass());
        $method = $request->route()->getActionMethod();
        if ($method === 'destroy' && in_array($controller, ['ModuleController', 'BatchController'], true)) {
            $field = $controller === 'ModuleController' ? 'module' : 'batch';
            $parent = $request->route($field);
            $ids = BatchModule::where($field.'_id', $parent->id)->orderBy('id')->lockForUpdate()->pluck('id')->all();

            return ['kind' => 'module', 'ids' => $ids, 'method' => $method];
        }
        if ($controller === 'BatchModuleController' && in_array($method, ['store', 'update', 'syncManagers', 'syncRepresentatives', 'destroy'], true)) {
            $model = $request->route('batch_module');
            if ($model) {
                $model = BatchModule::whereKey($model->id)->lockForUpdate()->firstOrFail();
                $request->route()->setParameter('batch_module', $model);
            }

            return ['kind' => 'module', 'ids' => $model ? [$model->id] : [], 'method' => $method];
        }
        if ($controller === 'ClassController' && in_array($method, ['store', 'update', 'reschedule', 'publish', 'bulkPublish', 'cancel', 'restore', 'postpone', 'confirm', 'destroy'], true)) {
            $model = $request->route('class');

            return ['kind' => 'class', 'ids' => $model ? [$model->id] : ($request->input('class_ids', $request->input('ids', []))), 'method' => $method];
        }
        if ($controller === 'ClassRescheduleRequestController' && $method === 'review') {
            return ['kind' => 'class', 'ids' => [$request->route('reschedule_request')->class_id], 'method' => $method];
        }
        if ($controller === 'ClassAttendanceController' && $method === 'store') {
            return ['kind' => 'confirmation', 'ids' => [$request->route('class')->id], 'method' => $method];
        }

        return null;
    }
}
