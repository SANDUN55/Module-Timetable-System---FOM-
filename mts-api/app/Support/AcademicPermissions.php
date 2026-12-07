<?php

namespace App\Support;

use App\Models\Role;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Permission;

/** Additive upgrade of the existing Spatie tables; role/account identities never move. */
final class AcademicPermissions
{
    public static function sync(): void
    {
        DB::transaction(function () {
            $names = ['users.view', 'users.create', 'users.update', 'users.delete', 'users.assign_roles', 'roles.manage', 'dean.manage',
                'staff.view', 'staff.manage', 'staff.select', 'email_settings.view', 'email_settings.manage',
                'notifications.view', 'notifications.send', 'notifications.manage',
                'batches.view', 'batches.manage', 'phases.view', 'phases.manage', 'strands.view', 'strands.manage',
                'modules.view', 'modules.manage', 'departments.view', 'departments.manage',
                'batch-modules.view', 'batch-modules.manage', 'batch-modules.assign-convenor',
                'activity-types.view', 'activity-types.manage', 'holidays.view', 'holidays.manage',
                'classes.view', 'classes.create', 'classes.update', 'classes.reschedule', 'classes.cancel', 'classes.delete', 'classes.attendance',
                'timetable.calendar.view', 'lecturer-hours.view-all', 'lecturer-hours.export', 'manual-teaching-hours.manage',
                'laboratories.view', 'laboratories.manage', 'lab-reservations.manage', 'batch-modules.publish', 'batch-modules.confirm'];
            foreach ($names as $name) Permission::firstOrCreate(['name' => $name, 'guard_name' => 'web']);
            $roles = Role::where('guard_name', 'web')->get();
            if (!$roles->contains(fn ($role) => RolePolicy::idForName($role->name) === RolePolicy::MANAGER)) {
                $roles->push(Role::create(['name' => 'Role Manager', 'guard_name' => 'web']));
            }
            $dean = ['batches.view', 'batches.manage', 'phases.view', 'phases.manage', 'strands.view', 'strands.manage',
                'batch-modules.view', 'batch-modules.manage', 'batch-modules.assign-convenor', 'staff.select',
                'modules.view', 'departments.view', 'classes.view', 'timetable.calendar.view', 'lecturer-hours.view-all', 'lecturer-hours.export'];
            $system = ['batches.view', 'batches.manage', 'phases.view', 'phases.manage', 'strands.view', 'strands.manage',
                'batch-modules.view', 'batch-modules.manage', 'batch-modules.assign-convenor', 'staff.select',
                'modules.view', 'modules.manage', 'departments.view', 'departments.manage', 'activity-types.view', 'activity-types.manage',
                'holidays.view', 'holidays.manage', 'classes.view', 'classes.create', 'classes.update', 'classes.reschedule',
                'classes.cancel', 'classes.delete', 'classes.attendance', 'laboratories.view', 'laboratories.manage',
                'lab-reservations.manage', 'batch-modules.publish', 'batch-modules.confirm',
                'lecturer-hours.view-all', 'lecturer-hours.export', 'timetable.calendar.view'];
            foreach ($roles as $role) {
                $canonical = RolePolicy::idForName($role->name);
                $grants = match ($canonical) {
                    RolePolicy::SUPER_ADMIN => Permission::where('guard_name', 'web')->pluck('name')->all(),
                    RolePolicy::SYSTEM_ADMIN => $system,
                    RolePolicy::MANAGER => $dean,
                    RolePolicy::MODULE_CHAIR, RolePolicy::TIMETABLE_MANAGER => ['staff.select'],
                    default => [],
                };
                if ($canonical === RolePolicy::MANAGER) {
                    $role->permissions()->sync(Permission::where('guard_name', 'web')->whereIn('name', $grants)->pluck('id'));
                } else {
                    $role->permissions()->syncWithoutDetaching(Permission::where('guard_name', 'web')->whereIn('name', $grants)->pluck('id'));
                }
                if ($canonical === RolePolicy::SYSTEM_ADMIN) {
                    $role->permissions()->detach(Permission::where('guard_name', 'web')->whereIn('name', RolePolicy::sensitivePermissions())->pluck('id'));
                }
            }
        });
        app(\Spatie\Permission\PermissionRegistrar::class)->forgetCachedPermissions();
        if (\Illuminate\Support\Facades\Schema::hasTable('degree_programs')) OtherProgrammePermissions::sync();
    }
}
