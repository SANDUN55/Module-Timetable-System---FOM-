<?php
namespace Database\Seeders;

use App\Models\DegreeProgram;
use App\Support\OtherProgrammePermissions;
use Illuminate\Database\Seeder;

class OtherProgrammesSeeder extends Seeder
{
    public function run(): void
    {
        DegreeProgram::firstOrCreate(['code' => 'MBBS'], ['name' => 'MBBS', 'is_mbbs' => true, 'is_active' => true]);
        DegreeProgram::firstOrCreate(['code' => 'DDES'], ['name' => 'DDES', 'is_active' => true]);
        OtherProgrammePermissions::sync();
        foreach (\App\Notifications\Support\NotificationEventTypes::all() as $key => $type) {
            if ($type['group'] !== 'other_programmes') continue;
            \App\Notifications\Models\NotificationSetting::firstOrCreate(['event_key' => $key], ['is_enabled' => true,
                'recipient_rules' => \App\Notifications\Support\NotificationEventTypes::rules($key)]);
            \App\Notifications\Models\NotificationTemplate::firstOrCreate(['event_key' => $key], app(\App\Notifications\Services\EmailTemplateService::class)->defaults($key));
        }
    }
}
