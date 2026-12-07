<?php

namespace Tests\Feature;

use App\Models\{Holiday, Role, User};
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class HolidayDateSerializationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        DB::beginTransaction();
    }

    protected function tearDown(): void
    {
        DB::rollBack();
        parent::tearDown();
    }

    public function test_holiday_dates_stay_on_the_stored_day_in_every_api_and_timezone(): void
    {
        $dates = ['2026-01-01', '2026-02-04', '2027-01-01'];
        foreach ($dates as $index => $date) {
            DB::table('holidays')->insert(['title' => 'Holiday '.$date, 'holiday_date' => $date,
                'type' => $index === 1 ? 'faculty' : 'public',
                'google_calendar_id' => $index === 0 ? 'test-google-calendar' : null,
                'google_event_id' => $index === 0 ? 'new-year' : null]);
        }
        $admin = User::create(['username' => 'holiday-date-'.Str::uuid(), 'name' => 'Admin', 'password' => 'password-test',
            'role_id' => Role::where('name', 'Super Admin')->firstOrFail()->id, 'is_active' => true]);
        $this->actingAs($admin, 'sanctum');
        $previousTimezone = date_default_timezone_get();
        $previousConfig = config('app.timezone');
        try {
            foreach (['Asia/Colombo', 'UTC', 'America/Los_Angeles'] as $timezone) {
                config(['app.timezone' => $timezone]);
                date_default_timezone_set($timezone);
                $this->assertSame($dates, array_column(Holiday::orderBy('holiday_date')->get()->toArray(), 'holiday_date'));
                foreach (['/api/public/holidays', '/api/holidays'] as $endpoint) {
                    $response = $this->getJson($endpoint)->assertOk();
                    $this->assertSame($dates, array_column($response->json('data'), 'holiday_date'), $endpoint.' in '.$timezone);
                }
                $holiday = Holiday::whereDate('holiday_date', '2026-02-04')->firstOrFail();
                $this->getJson('/api/holidays/'.$holiday->id)->assertOk()->assertJsonPath('data.holiday_date', '2026-02-04');
            }
        } finally {
            config(['app.timezone' => $previousConfig]);
            date_default_timezone_set($previousTimezone);
        }
    }
}
