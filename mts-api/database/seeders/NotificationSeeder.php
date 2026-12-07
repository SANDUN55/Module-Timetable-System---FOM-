<?php

namespace Database\Seeders;

use App\Models\Role;
use App\Notifications\Models\NotificationSetting;
use App\Notifications\Models\NotificationTemplate;
use App\Notifications\Services\EmailTemplateService;
use App\Notifications\Support\NotificationEventTypes as Types;
use App\Support\RolePolicy;
use Illuminate\Database\Seeder;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\PermissionRegistrar;

class NotificationSeeder extends Seeder
{
    public function run(): void
    {
        // Install safely; an administrator explicitly enables automated delivery.
        NotificationSetting::firstOrCreate(['event_key' => Types::GLOBAL], ['is_enabled' => false, 'recipient_rules' => []]);
        foreach (Types::all() as $key => $type) {
            NotificationSetting::firstOrCreate(['event_key' => $key], ['is_enabled' => true, 'recipient_rules' => Types::rules($key)]);
            NotificationTemplate::firstOrCreate(['event_key' => $key], app(EmailTemplateService::class)->defaults($key));
        }
        $permission = Permission::firstOrCreate(['name' => 'notifications.manage', 'guard_name' => 'web']);
        foreach (Role::all() as $role) {
            if (in_array(RolePolicy::idForName($role->name), [1, 2], true)) {
                $role->permissions()->syncWithoutDetaching([$permission->id]);
            }
        }
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }
}
