<?php

namespace App\Services;

use App\Models\ClassModel;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** Coordinates class changes using only the existing shared reserve table. */
class LabBookingCoordinator
{
    public bool $tracking = false;
    private array $classes = [];

    public function track(ClassModel $class): void
    {
        if ($this->tracking && $class->lab_class_reference) $this->classes[$class->id] = $class->lab_class_reference;
    }

    public function cascade($query): void
    {
        foreach ($query->whereNotNull('lab_class_reference')->orderBy('id')->lockForUpdate()->get() as $class) {
            if (!$this->tracking) throw new \LogicException('Delete laboratory class parents through LabBookingCoordinator.');
            $this->track($class);
        }
    }

    public function run(callable $action)
    {
        $primary = DB::connection();
        $level = $primary->transactionLevel();
        $this->tracking = true;
        $this->classes = [];
        $primary->beginTransaction();
        try {
            $response = $action();
            if ($response->getStatusCode() >= 400) {
                $primary->rollBack($level);
                return $response;
            }
            if (!$this->classes) { $primary->commit(); return $response; }
            $legacy = app(LegacyLabReservations::class);
            return $legacy->locked(function () use ($legacy, $primary, $response) {
                $table = $legacy->connection()->table(config('laboratories.legacy_reservations_table'));
                $snapshots = [];
                $createdIds = [];
                try {
                    foreach ($this->classes as $id => $reference) {
                        $owned = fn () => (clone $table)->where('res_source', 'T')
                            ->where('remarks', 'like', '%[MTS:'.$reference.':%');
                        $snapshots[$reference] = $owned()->get()->all();
                        $class = ClassModel::withTrashed()->find($id);
                        $target = $class ? $this->target($class) : null;
                        if ($target) {
                            app(LaboratoryAvailability::class)->assertAvailable($target['laboratory_id'], $target, $reference);
                        }
                        // Only deactivate reservations marked as belonging to this class.
                        $owned()->where('res_st', 1)->update(['res_st' => 0]);
                        if ($target) $createdIds[] = (clone $table)->insertGetId(
                            $legacy->payload($class, (string) Str::uuid()), 'res_id');
                    }
                    $primary->commit();
                    return $response;
                } catch (\Throwable $exception) {
                    // reserve can be MyISAM: explicitly undo this request's writes.
                    if ($createdIds) (clone $table)->whereIn('res_id', $createdIds)->delete();
                    foreach ($snapshots as $rows) foreach ($rows as $row) {
                        (clone $table)->where('res_id', $row->res_id)->update(['res_st' => $row->res_st]);
                    }
                    throw $exception;
                }
            });
        } catch (\Throwable $exception) {
            if ($primary->transactionLevel() > $level) $primary->rollBack($level);
            throw $exception;
        } finally {
            $this->tracking = false;
            $this->classes = [];
        }
    }

    private function target(ClassModel $class): ?array
    {
        if (!$class->laboratory_id || $class->trashed() || in_array($class->status, ['cancelled', 'postponed'], true)) return null;
        if (!$class->class_date || !$class->start_time || !$class->end_time || $class->start_time >= $class->end_time) {
            throw ValidationException::withMessages(['laboratory_id' => 'A laboratory reservation requires a date and a valid start and end time.']);
        }
        return ['laboratory_id' => (int) $class->laboratory_id, 'reservation_date' => $class->class_date->format('Y-m-d'),
            'start_time' => substr($class->start_time, 0, 5).':00', 'end_time' => substr($class->end_time, 0, 5).':00'];
    }


    // Retained for CLI compatibility; there is no auxiliary lab journal to recover.
    public function recover(?array $references = null): int { return 0; }
    public function synchronizeLegacy(): int { return 0; }
}
