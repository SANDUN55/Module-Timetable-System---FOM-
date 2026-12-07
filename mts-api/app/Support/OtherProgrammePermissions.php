<?php
namespace App\Support;

use App\Models\Role;
use Spatie\Permission\Models\Permission;

final class OtherProgrammePermissions
{
    public static function sync(): void
    {
        $grants = [
            1 => ['other-programmes.view', 'other-programmes.manage', 'other-programmes.assign', 'external-teaching.manage', 'external-teaching.approve', 'external-teaching.verify', 'external-teaching.report'],
            2 => ['other-programmes.view', 'external-teaching.manage', 'external-teaching.approve', 'external-teaching.report'],
            3 => ['other-programmes.view', 'external-teaching.report'],
            4 => ['other-programmes.view', 'external-teaching.approve', 'external-teaching.report'],
            5 => ['other-programmes.view', 'external-teaching.manage', 'external-teaching.report'],
            6 => ['other-programmes.view', 'external-teaching.verify', 'external-teaching.report'],
        ];
        foreach (array_unique(array_merge(...array_values($grants))) as $name) Permission::firstOrCreate(['name' => $name, 'guard_name' => 'web']);
        foreach (Role::where('guard_name', 'web')->get() as $role) {
            $role->permissions()->syncWithoutDetaching(Permission::where('guard_name', 'web')->whereIn('name', $grants[RolePolicy::idForName($role->name)] ?? [])->pluck('id'));
        }
        app(\Spatie\Permission\PermissionRegistrar::class)->forgetCachedPermissions();
    }
}
