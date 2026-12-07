<?php

namespace App\Services;

use App\Models\{ClassModel, Laboratory};
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** Publishes MTS holds into the reservation table read by the other lab system. */
class LegacyLabReservations
{
    private int $lockDepth = 0;

    public function connection()
    {
        // LOCK TABLES implicitly commits transactions. Keep it off both the
        // primary connection and the transactional lab operation journal.
        $settings = config('database.connections.labls');
        if (config('database.connections.lab_legacy') !== $settings) {
            DB::purge('lab_legacy');
            config(['database.connections.lab_legacy' => $settings]);
        }
        return DB::connection('lab_legacy');
    }

    public function locked(callable $action)
    {
        $table = config('laboratories.legacy_reservations_table');
        if (!$table) return $action();
        $db = $this->connection();
        if ($this->lockDepth === 0) {
            $db->unprepared('LOCK TABLES '.$db->getQueryGrammar()->wrapTable($table).' WRITE');
        }
        $this->lockDepth++;
        try {
            return $action();
        } finally {
            if (--$this->lockDepth === 0) $db->unprepared('UNLOCK TABLES');
        }
    }

    public function query(?string $excludeReference = null)
    {
        $table = config('laboratories.legacy_reservations_table');
        if (!$table) return null;
        return $this->connection()->table($table)->where('res_st', 1)
            ->when($excludeReference, fn ($q) => $q->where('remarks', 'not like', '%[MTS:'.$excludeReference.':%'));
    }

    public function marker(object $reservation): string
    {
        return '[MTS:'.$reservation->class_reference.':'.$reservation->operation_id.']';
    }

    public function payload(ClassModel $class, string $operation): array
    {
        $class->loadMissing(['batchModule.batch', 'batchModule.module', 'activityType', 'createdBy']);
        $module = $class->batchModule?->module;
        $lab = Laboratory::findOrFail($class->laboratory_id);
        $stamp = now(config('timetable.timezone'));
        $marker = '[MTS:'.$class->lab_class_reference.':'.$operation.']';
        $description = Str::ascii(implode(' | ', array_filter([$module?->name, $class->topic, $class->remarks])));
        $actor = substr(Str::ascii(auth()->user()?->username ?? $class->createdBy?->username ?? 'MTS'), 0, 20);
        $ip = request()->ip() ?? '';
        if (strlen($ip) > 20) $ip = '';

        return [
            'lab_code' => (int) $class->laboratory_id,
            // The legacy calendar joins dep and pos: IDs must belong to those
            // catalogues, never to MTS's unrelated module/activity tables.
            'res_dep' => (int) (config('laboratories.legacy_department_map', [])[$module?->code] ?? $lab->lab_dep),
            'res_date' => $class->class_date->format('Y-m-d'),
            'st_tm' => substr($class->start_time, 0, 5).':00',
            'en_time' => substr($class->end_time, 0, 5).':00',
            'pos' => (int) config('laboratories.legacy_programme', 1),
            'batch' => (int) $class->batchModule?->batch?->batch_number,
            'bgroup' => substr(Str::ascii($class->group_name ?? ''), 0, 20),
            'reason' => substr(Str::ascii($class->activityType?->name ?? 'Class'), 0, 100),
            'remarks' => substr($description, 0, 499 - strlen($marker)).' '.$marker,
            'res_source' => 'T', 'res_by' => $actor, 'res_on' => $stamp->toDateTimeString(),
            'res_ip' => $ip, 'res_st' => 1,
            'st_change_by' => $actor, 'st_change_on' => $stamp->toDateTimeString(), 'st_change_ip' => $ip,
            'res_edit' => '', 'res_edit_date' => $stamp->toDateString(), 'res_edit_by' => '', 'res_edit_ip' => '',
        ];
    }

}
