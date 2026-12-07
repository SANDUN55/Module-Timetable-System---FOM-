<?php

namespace App\Services;

use App\Models\Laboratory;
use App\Support\ClassAccess;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class LaboratoryAvailability
{
    public function laboratories()
    {
        return Laboratory::orderBy('lab_nm')->get()->reject->isNoVenue()->values();
    }

    public function hours(Laboratory $lab): array
    {
        $open = max(config('timetable.operating_start').':00', $lab->lab_st_tm ?: '00:00:00');
        $close = min(config('timetable.operating_end').':00', $lab->lab_en_tm ?: '23:59:59');
        return [$open, $close];
    }

    public function legacy(?string $excludeReference = null)
    {
        return app(LegacyLabReservations::class)->query($excludeReference);
    }

    public function conflicts(int $labId, array $slot, ?string $excludeReference = null, bool $lock = false): bool
    {
        return $this->legacy($excludeReference)->where('lab_code', $labId)
            ->where('res_date', $slot['reservation_date'])->where('st_tm', '<', $slot['end_time'])
            ->where('en_time', '>', $slot['start_time'])->exists();
    }

    public function allows(Laboratory $lab, array $slot): bool
    {
        [$open, $close] = $this->hours($lab);
        return !$lab->isNoVenue() && $lab->lab_status === '1' && $slot['start_time'] < $slot['end_time']
            && $slot['start_time'] >= $open && $slot['end_time'] <= $close;
    }

    public function assertAvailable(int $labId, array $slot, string $reference): void
    {
        $lab = Laboratory::find($labId);
        if (!$lab || !$this->allows($lab, $slot)) {
            throw ValidationException::withMessages(['laboratory_id' => 'Choose an active laboratory and a time within its operating hours.']);
        }
        if ($this->conflicts($labId, $slot, $reference, true)) {
            $date = CarbonImmutable::parse($slot['reservation_date'])->format('d M Y');
            $start = substr($slot['start_time'], 0, 5);
            $end = substr($slot['end_time'], 0, 5);
            throw ValidationException::withMessages([
                'laboratory_id' => "{$lab->lab_nm} is already booked on {$date}, {$start}–{$end}. Choose another lab or time.",
            ]);
        }
    }

    public function available(array $slot, ?string $excludeReference = null): array
    {
        $occupied = $this->legacy($excludeReference)->where('res_date', $slot['reservation_date'])
            ->where('st_tm', '<', $slot['end_time'])->where('en_time', '>', $slot['start_time'])
            ->pluck('lab_code')->flip();
        return $this->laboratories()->filter(fn ($lab) => $this->allows($lab, $slot)
            && !$occupied->has($lab->lab_code))
            ->map(fn ($lab) => $lab->catalogue())->values()->all();
    }

    /** Clip to operating hours and merge both overlapping and adjacent bookings. */
    public function intervals(array $bookings, string $open, string $close): array
    {
        if ($open >= $close) return [];
        $busy = [];
        foreach ($bookings as $booking) {
            $start = max($open, $booking['start_time']);
            $end = min($close, $booking['end_time']);
            if ($start < $end) $busy[] = [$start, $end];
        }
        usort($busy, fn ($a, $b) => $a[0] <=> $b[0]);
        $merged = [];
        foreach ($busy as [$start, $end]) {
            $last = count($merged) - 1;
            if ($last >= 0 && $start <= $merged[$last][1]) $merged[$last][1] = max($end, $merged[$last][1]);
            else $merged[] = [$start, $end];
        }
        $periods = [];
        $cursor = $open;
        foreach ($merged as [$start, $end]) {
            if ($cursor < $start) $periods[] = ['start_time' => $cursor, 'end_time' => $start, 'available' => true];
            $periods[] = ['start_time' => $start, 'end_time' => $end, 'available' => false];
            $cursor = $end;
        }
        if ($cursor < $close) $periods[] = ['start_time' => $cursor, 'end_time' => $close, 'available' => true];
        return $periods;
    }

    public function calendar(Laboratory $lab, string $date, string $view, $user): array
    {
        $start = CarbonImmutable::parse($date, config('timetable.timezone'));
        if ($view === 'week') $start = $start->startOfWeek();
        $end = $view === 'week' ? $start->addDays(6) : $start;
        $legacy = $this->legacy()->where('lab_code', $lab->lab_code)
            ->whereBetween('res_date', [$start->toDateString(), $end->toDateString()])
            ->get(['res_id', 'res_date', 'st_tm', 'en_time', 'remarks']);
        [$open, $close] = $this->hours($lab);
        $days = [];
        for ($day = $start; $day <= $end; $day = $day->addDay()) {
            $key = $day->toDateString();
            $bookings = [];
            foreach ($legacy->where('res_date', $key) as $record) {
                if ($record->st_tm < $record->en_time) $bookings[] = ['id' => 'legacy-'.$record->res_id,
                    'start_time' => $record->st_tm, 'end_time' => $record->en_time,
                    'state' => 'reserved', 'label' => 'Existing laboratory booking'];
            }
            usort($bookings, fn ($a, $b) => $a['start_time'] <=> $b['start_time']);
            $days[] = ['date' => $key, 'bookings' => $bookings,
                'periods' => $lab->lab_status === '1' ? $this->intervals($bookings, $open, $close) : []];
        }
        return ['laboratory' => $lab->catalogue(), 'view' => $view, 'starts_on' => $start->toDateString(),
            'ends_on' => $end->toDateString(), 'opens_at' => $open, 'closes_at' => $close,
            'timezone' => config('timetable.timezone'), 'days' => $days];
    }
}
