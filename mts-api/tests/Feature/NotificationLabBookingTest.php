<?php

namespace Tests\Feature;

use App\Notifications\Models\NotificationSetting;
use Database\Seeders\NotificationSeeder;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Schema;

/** Exercise the existing real-MySQL reservation suite with notification capture installed. */
class NotificationLabBookingTest extends LabBookingTest
{
    protected function setUp(): void
    {
        parent::setUp();
        if (! Schema::hasTable('notification_settings')) {
            (require database_path('migrations/2026_10_27_140000_create_email_notification_module.php'))->up();
        }
        $this->seed(NotificationSeeder::class);
        NotificationSetting::where('event_key', '__global__')->update(['is_enabled' => true]);
        Mail::fake();
        Queue::fake();
    }
}
