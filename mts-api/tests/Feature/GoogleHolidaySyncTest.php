<?php

namespace Tests\Feature;

use App\Models\{Holiday, Role, User};
use App\Services\GoogleHolidaySync;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\{Cache, DB, Http};
use Illuminate\Support\Str;
use Tests\TestCase;

class GoogleHolidaySyncTest extends TestCase
{
    private string $responseBody = '';
    private int $responseStatus = 200;

    protected function setUp(): void
    {
        parent::setUp();
        DB::beginTransaction();
        config(['holidays.enabled' => true, 'holidays.calendar_id' => 'en.lk.official#holiday@group.v.calendar.google.com',
            'timetable.timezone' => 'Asia/Colombo', 'cache.default' => 'array']);
        Cache::flush();
        Http::preventStrayRequests();
        Http::fake(['https://calendar.google.com/calendar/ical/*' => fn () => Http::response($this->responseBody, $this->responseStatus)]);
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-11 10:00:00', 'Asia/Colombo'));
    }

    protected function tearDown(): void
    {
        CarbonImmutable::setTestNow();
        DB::rollBack();
        parent::tearDown();
    }

    private function feed(array $events): string
    {
        return "BEGIN:VCALENDAR\r\nVERSION:2.0\r\n".implode('', array_map(fn ($event) => "BEGIN:VEVENT\r\n".$event."\r\nEND:VEVENT\r\n", $events))."END:VCALENDAR\r\n";
    }

    private function event(string $id, string $date, string $title = 'Public holiday'): string
    {
        return "UID:{$id}\r\nDTSTART;VALUE=DATE:{$date}\r\nSUMMARY:{$title}\r\nDESCRIPTION:Public holiday";
    }

    private function fake(string $body, int $status = 200): void
    {
        $this->responseBody = $body;
        $this->responseStatus = $status;
    }

    public function test_sync_is_idempotent_updates_cancellations_and_preserves_manual_and_historical_dates(): void
    {
        $manual = Holiday::create(['title' => 'Faculty break', 'holiday_date' => '2026-12-12', 'type' => 'faculty']);
        $matching = Holiday::create(['title' => 'Existing holiday', 'holiday_date' => '2026-12-13', 'type' => 'public']);
        DB::table('holidays')->insert(['title' => 'Historical holiday', 'holiday_date' => '2025-01-01', 'type' => 'public',
            'google_calendar_id' => config('holidays.calendar_id'), 'google_event_id' => 'historical']);
        $this->fake($this->feed([$this->event('one', '20261214'), $this->event('two', '20270101'),
            $this->event('duplicate', '20261213', 'existing holiday')]));
        $service = app(GoogleHolidaySync::class);
        $this->assertSame('synced', $service->sync()['status']);
        $this->assertSame('fresh', $service->sync()['status']);
        Http::assertSentCount(1);
        $this->assertSame('synced', $service->sync(true)['status']);
        $this->assertSame(5, Holiday::count());
        $id = DB::table('holidays')->where('google_event_id', 'one')->value('id');
        $this->fake($this->feed([$this->event('one', '20261215', 'Corrected holiday'),
            $this->event('two', '20270101')."\r\nSTATUS:CANCELLED"]));
        $service->sync(true);
        $this->assertDatabaseMissing('holidays', ['id' => $id]);
        $this->assertDatabaseHas('holidays', ['google_event_id' => 'one', 'title' => 'Corrected holiday', 'holiday_date' => '2026-12-15']);
        // A year with no active published dates is retained until Google supplies that year again.
        $this->assertDatabaseHas('holidays', ['google_event_id' => 'two']);
        $this->assertDatabaseHas('holidays', ['id' => $manual->id, 'title' => 'Faculty break']);
        $this->assertDatabaseHas('holidays', ['id' => $matching->id, 'google_calendar_id' => null]);
        $this->assertDatabaseHas('holidays', ['google_event_id' => 'historical']);
    }

    public function test_canceled_and_removed_events_are_reconciled_in_published_years(): void
    {
        $service = app(GoogleHolidaySync::class);
        $this->fake($this->feed([$this->event('keep', '20260101'), $this->event('remove', '20260201'), $this->event('cancel', '20260301')]));
        $service->sync();
        $this->fake($this->feed([$this->event('keep', '20260101', 'Updated title'), $this->event('cancel', '20260301')."\r\nSTATUS:CANCELLED"]));
        $service->sync(true);
        $this->assertSame(1, Holiday::count());
        $this->assertDatabaseHas('holidays', ['google_event_id' => 'keep', 'title' => 'Updated title']);
    }

    public function test_year_rollover_syncs_without_waiting_for_the_previous_day_refresh_to_expire(): void
    {
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-31 23:45', 'Asia/Colombo'));
        $this->fake($this->feed([$this->event('old', '20260101'), $this->event('new', '20270101'), $this->event('future', '20280101')]));
        $service = app(GoogleHolidaySync::class);
        $service->sync();
        $this->assertDatabaseMissing('holidays', ['google_event_id' => 'future']);
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2027-01-01 00:05', 'Asia/Colombo'));
        $this->assertSame('synced', $service->sync()['status']);
        $this->assertDatabaseHas('holidays', ['google_event_id' => 'future']);
        Http::assertSentCount(2);
    }

    public function test_invalid_feed_preserves_saved_dates_and_failure_retries_after_an_hour(): void
    {
        $service = app(GoogleHolidaySync::class);
        $this->fake($this->feed([$this->event('saved', '20260101')]));
        $service->sync();
        $this->fake('<html>Upstream error</html>');
        try {
            $service->sync(true);
            $this->fail('Invalid feed should fail');
        } catch (\RuntimeException $exception) {
            $this->assertStringContainsString('invalid', $exception->getMessage());
        }
        $this->assertDatabaseHas('holidays', ['google_event_id' => 'saved']);
        $this->assertTrue($service->status()['needs_retry']);
        $this->assertSame('retry_later', $service->sync()['status']);
        CarbonImmutable::setTestNow(CarbonImmutable::now()->addHour()->addSecond());
        $this->fake($this->feed([$this->event('saved', '20260101')]));
        $this->assertSame('synced', $service->sync()['status']);
        $this->assertFalse($service->status()['needs_retry']);
    }

    public function test_readonly_synced_holidays_and_status_are_exposed_without_fetching_google_on_page_load(): void
    {
        $this->fake($this->feed([$this->event('managed', '20260101')]));
        app(GoogleHolidaySync::class)->sync();
        $admin = User::create(['username' => 'holiday-'.Str::uuid(), 'name' => 'Admin', 'password' => 'password-test',
            'role_id' => Role::where('name', 'Super Admin')->firstOrFail()->id, 'is_active' => true]);
        $this->actingAs($admin, 'sanctum');
        $this->getJson('/api/holidays')->assertOk()->assertJsonPath('sync.available_years', [2026])
            ->assertJsonPath('sync.enabled', true)->assertJsonPath('sync.needs_retry', false)
            ->assertJsonPath('data.0.holiday_date', '2026-01-01');
        $holiday = Holiday::where('google_event_id', 'managed')->firstOrFail();
        $this->putJson('/api/holidays/'.$holiday->id, ['title' => 'Manual override'])->assertUnprocessable();
        $this->deleteJson('/api/holidays/'.$holiday->id)->assertUnprocessable();
        $this->assertDatabaseHas('holidays', ['id' => $holiday->id, 'title' => 'Public holiday']);
        Http::assertSentCount(1);
    }

    public function test_http_outage_preserves_saved_holidays_and_reports_retry_state(): void
    {
        $service = app(GoogleHolidaySync::class);
        $this->fake($this->feed([$this->event('saved', '20260101')]));
        $service->sync();
        $success = $service->status()['last_success_at'];
        $this->fake('Service unavailable', 503);
        $this->artisan('holidays:sync', ['--force' => true])->assertExitCode(1);
        $this->assertDatabaseHas('holidays', ['google_event_id' => 'saved']);
        $this->assertSame($success, $service->status()['last_success_at']);
        $this->assertTrue($service->status()['needs_retry']);
    }

    public function test_disabled_sync_does_not_contact_google(): void
    {
        config(['holidays.enabled' => false]);
        $this->assertSame('disabled', app(GoogleHolidaySync::class)->sync()['status']);
        Http::assertNothingSent();
    }

    public function test_sync_lock_prevents_a_second_fetch(): void
    {
        $lock = Cache::lock('google-holidays:'.hash('sha256', config('holidays.calendar_id')), 180);
        $lock->get();
        try {
            $this->assertSame('busy', app(GoogleHolidaySync::class)->sync()['status']);
            Http::assertNothingSent();
        } finally {
            $lock->release();
        }
    }

    public function test_command_reports_failure_when_current_year_is_not_published(): void
    {
        $this->fake($this->feed([$this->event('old', '20250101')]));
        $this->artisan('holidays:sync')->assertExitCode(1);
        $this->assertSame(0, Holiday::count());
        $this->assertTrue(app(GoogleHolidaySync::class)->status()['needs_retry']);
    }
}
