<?php

namespace App\Observers;

use App\Models\ClassModel;
use App\Services\LabBookingCoordinator;
use Illuminate\Support\Str;

class LabClassObserver
{
    public function saving(ClassModel $class): void
    {
        if (!$class->laboratory_id && !$class->lab_class_reference) return;
        $lab = $class->laboratory_id ? \App\Models\Laboratory::find($class->laboratory_id) : null;
        if ($lab?->isNoVenue()) {
            // The legacy catalogue contains a placeholder, not a bookable room.
            // Normalize stale clients sending that ID as well as the new UI.
            $class->laboratory_id = null;
            $class->venue = null;
        }
        if (!$class->laboratory_id && $class->isDirty('laboratory_id')) $class->venue = null;
        if (!$class->laboratory_id && !$class->lab_class_reference) return;
        if (!app(LabBookingCoordinator::class)->tracking) {
            throw new \LogicException('Laboratory classes must be changed through LabBookingCoordinator.');
        }
        if (!$class->lab_class_reference) $class->lab_class_reference = (string) Str::uuid();
        if ($class->laboratory_id && !in_array($class->status, ['cancelled', 'postponed'], true)
            && (!$class->class_date || !$class->start_time || !$class->end_time || $class->start_time >= $class->end_time)) {
            throw \Illuminate\Validation\ValidationException::withMessages([
                'laboratory_id' => 'A laboratory reservation requires a date and a valid start and end time.',
            ]);
        }
        if ($class->laboratory_id && ($class->isDirty('laboratory_id') || $class->isDirty('venue'))) {
            if (!$lab) throw \Illuminate\Validation\ValidationException::withMessages(['laboratory_id' => 'The selected laboratory does not exist.']);
            $class->venue = $lab->lab_nm;
        }
    }

    public function saved(ClassModel $class): void
    {
        app(LabBookingCoordinator::class)->track($class);
    }

    public function deleting(ClassModel $class): void
    {
        if ($class->lab_class_reference && !app(LabBookingCoordinator::class)->tracking) {
            throw new \LogicException('Laboratory classes must be deleted through LabBookingCoordinator.');
        }
    }

    public function deleted(ClassModel $class): void
    {
        app(LabBookingCoordinator::class)->track($class);
    }
}
