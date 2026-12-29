<?php

namespace App\Support;

/** Explicit allowlists keep public timetables separate from authenticated records. */
final class PublicTimetableData
{
    public static function batch($batch): array
    {
        return $batch->only(['id', 'code', 'batch_number', 'academic_year', 'current_year']);
    }

    public static function module($item): array
    {
        return ['id' => $item->id, 'batch_id' => $item->batch_id, 'module_id' => $item->module_id,
            'convener_department' => $item->chair?->department?->only(['directory_source_id', 'name']),
            'batch' => self::batch($item->batch),
            'module' => [
                ...$item->module->only(['id', 'code', 'name']),
                'phase' => $item->module->phase?->only(['id', 'code', 'name']),
            ],
        ];
    }

    public static function classRecord($class): array
    {
        return ['id' => $class->id, 'topic' => $class->topic, 'group_name' => $class->group_name,
            'class_date' => $class->class_date?->format('Y-m-d'), 'start_time' => $class->start_time, 'end_time' => $class->end_time,
            'venue' => $class->venue, 'status' => $class->status,
            'activity_type' => $class->activityType?->only(['id', 'name']),
            'staff' => $class->staff->map(fn ($staff) => $staff->only(['id', 'title', 'first_name', 'last_name']))->values(),
            'batch_module' => self::module($class->batchModule)];
    }
}
