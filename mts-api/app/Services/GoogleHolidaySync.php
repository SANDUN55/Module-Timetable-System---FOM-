<?php

namespace App\Services;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;
use Throwable;

class GoogleHolidaySync
{
    public function __construct(private GoogleHolidayFeed $feed) {}

    public function status(): array
    {
        $state = DB::table('holiday_sync_states')->where('calendar_id', config('holidays.calendar_id'))->first();
        return ['enabled' => (bool) config('holidays.enabled'), 'label' => config('holidays.label'),
            'last_success_at' => $state?->last_success_at ? CarbonImmutable::parse($state->last_success_at, 'UTC')->toIso8601String() : null,
            'current_year' => CarbonImmutable::now(config('timetable.timezone'))->year,
            'needs_retry' => $state?->last_error !== null,
            'available_years' => json_decode($state?->available_years ?? '[]', true)];
    }

    public function sync(bool $force = false): array
    {
        if (!config('holidays.enabled')) return ['status' => 'disabled'];
        $calendar = config('holidays.calendar_id');
        if (!is_string($calendar) || $calendar === '' || strlen($calendar) > 191) {
            throw new RuntimeException('Configure a valid public Google holiday calendar ID.');
        }
        $lock = Cache::lock('google-holidays:'.hash('sha256', $calendar), 180);
        if (!$lock->get()) return ['status' => 'busy'];
        try {
            $now = CarbonImmutable::now(config('timetable.timezone'));
            $state = DB::table('holiday_sync_states')->where('calendar_id', $calendar)->first();
            if (!$force && $state) {
                $success = $state->last_success_at ? CarbonImmutable::parse($state->last_success_at, 'UTC') : null;
                $attempt = $state->last_attempt_at ? CarbonImmutable::parse($state->last_attempt_at, 'UTC') : null;
                // A new Colombo year always becomes eligible, even after a Dec 31 refresh.
                if (!$state->last_error && $success && $success->greaterThan($now->subDay())
                    && $success->setTimezone(config('timetable.timezone'))->year === $now->year) {
                    return ['status' => 'fresh'];
                }
                if ($attempt && $attempt->greaterThan($now->subHour())
                    && $attempt->setTimezone(config('timetable.timezone'))->year === $now->year) return ['status' => 'retry_later'];
            }
            DB::table('holiday_sync_states')->updateOrInsert(['calendar_id' => $calendar], ['last_attempt_at' => $now->utc()]);
            try {
                $response = Http::connectTimeout(10)->timeout(30)->retry(2, 500)
                    ->get('https://calendar.google.com/calendar/ical/'.rawurlencode($calendar).'/public/basic.ics')->throw();
                $rows = $this->feed->parse($response->body(), [$now->year, $now->year + 1]);
                $years = collect($rows)->map(fn ($row) => (int) substr($row['holiday_date'], 0, 4))->unique()->sort()->values()->all();
                if (!in_array($now->year, $years, true)) {
                    throw new RuntimeException('Google has not published holidays for the current year. Existing holidays were preserved.');
                }
                $count = DB::transaction(function () use ($rows, $years, $now, $calendar) {
                    $seen = [];
                    $count = 0;
                    foreach ($rows as $row) {
                        $query = DB::table('holidays')->where('google_calendar_id', $calendar)
                            ->where('google_event_id', $row['google_event_id'])->whereDate('holiday_date', $row['holiday_date']);
                        $existing = $query->first();
                        // Preserve manual holidays, including matching spreadsheet imports.
                        if (!$existing && DB::table('holidays')->whereNull('google_calendar_id')->where('type', 'public')
                            ->whereDate('holiday_date', $row['holiday_date'])
                            ->whereRaw('LOWER(TRIM(title)) = ?', [mb_strtolower($row['title'])])->exists()) continue;
                        $values = [...$row, 'google_calendar_id' => $calendar, 'google_synced_at' => $now->utc(), 'updated_at' => $now->utc()];
                        if ($existing) {
                            $query->update($values);
                            $seen[] = $existing->id;
                        } else {
                            $seen[] = DB::table('holidays')->insertGetId([...$values, 'created_at' => $now->utc()]);
                        }
                        $count++;
                    }
                    // Only reconcile published years and this source; historical/manual dates survive.
                    DB::table('holidays')->where('google_calendar_id', $calendar)
                        ->whereIn(DB::raw('YEAR(holiday_date)'), $years)->whereNotIn('id', $seen)->delete();
                    DB::table('holiday_sync_states')->where('calendar_id', $calendar)->update([
                        'last_success_at' => $now->utc(), 'last_error' => null, 'available_years' => json_encode($years),
                    ]);
                    return $count;
                });
                return ['status' => 'synced', 'count' => $count, 'years' => $years];
            } catch (Throwable $exception) {
                DB::table('holiday_sync_states')->where('calendar_id', $calendar)->update(['last_error' => mb_substr($exception->getMessage(), 0, 2000)]);
                Log::warning('Google holiday sync failed; saved holidays preserved.', ['error' => $exception->getMessage()]);
                throw $exception;
            }
        } finally {
            $lock->release();
        }
    }
}
