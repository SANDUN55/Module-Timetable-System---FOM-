<?php

namespace App\Support;

use App\Models\User;

/** Role IDs are resolved from names so existing installations remain safe during migration. */
final class RolePolicy
{
    public const SUPER_ADMIN = 1;
    public const SYSTEM_ADMIN = 2;
    public const MANAGER = 3;
    public const MODULE_CHAIR = 4;
    public const TIMETABLE_MANAGER = 5;
    public const LECTURER = 6;
    public const BATCH_REPRESENTATIVE = 7;

    public const NAMES = [
        1 => 'Super Admin',
        2 => 'System Admin',
        3 => 'Dean',
        4 => 'Module Chair',
        5 => 'Timetable Manager',
        6 => 'Lecturer',
        7 => 'Batch Representative',
    ];

    public static function idForName(?string $name): ?int
    {
        $name = mb_strtolower(trim($name ?? ''));

        return match ($name) {
            'super admin' => self::SUPER_ADMIN,
            'system admin', 'systemn' => self::SYSTEM_ADMIN,
            'manager', 'role manager', 'dean' => self::MANAGER,
            'module chair', 'module conveyor', 'module convener', 'module convenor' => self::MODULE_CHAIR,
            'timetable manager' => self::TIMETABLE_MANAGER,
            'lecturer', 'lecture' => self::LECTURER,
            'batch representative', 'batch reps', 'student representative' => self::BATCH_REPRESENTATIVE,
            default => null,
        };
    }

    public static function roleId(User $user): ?int
    {
        if ($user->activeRoleResolved) return self::idForName(ActiveRole::selected($user)?->name);
        $user->loadMissing('role');

        return self::idForName($user->role?->name);
    }

    public static function canonicalName(?string $name): ?string
    {
        $id = self::idForName($name);

        return $id === null ? null : self::NAMES[$id];
    }

    public static function isAdmin(User $user): bool
    {
        return self::allows($user, [self::SUPER_ADMIN, self::SYSTEM_ADMIN]);
    }

    public static function isSuperAdmin(User $user): bool
    {
        return self::allows($user, [self::SUPER_ADMIN]);
    }

    /** Sensitive administration is never inherited from a stale permission grant. */
    public static function can(User $user, string $permission): bool
    {
        if (self::isSuperAdmin($user)) return true;
        if (in_array($permission, self::sensitivePermissions(), true)) return false;
        return $user->is_active && in_array($permission, $user->permissionNames(), true);
    }

    public static function sensitivePermissions(): array
    {
        return ['users.view', 'users.create', 'users.update', 'users.delete', 'users.assign_roles',
            'roles.manage', 'dean.manage', 'staff.view', 'staff.manage', 'email_settings.view',
            'email_settings.manage', 'notifications.view', 'notifications.send', 'notifications.manage'];
    }

    public static function roleIds(User $user): array
    {
        return $user->assignedRoles()->map(fn ($role) => self::idForName($role->name))
            ->filter(fn ($id) => $id !== null)->unique()->values()->all();
    }

    public static function allows(User $user, array $roles): bool
    {
        $allowed = array_map(fn ($role) => is_numeric($role) ? (int) $role : self::idForName($role), $roles);
        $ids = self::roleIds($user);
        if (in_array(7, $ids, true) && ($user->assignedRoles()->count() !== 1 || $user->staff_id)) return false;
        if ($user->activeRoleResolved) {
            $role = ActiveRole::selected($user);
            $ids = $role ? [self::idForName($role->name)] : [];
        }
        return $user->is_active && count(array_intersect($ids, array_filter($allowed))) > 0;
    }

    public static function acceptsPortal(User $user, string $portal): bool
    {
        return match ($portal) {
            'staff' => self::allows($user, [self::LECTURER]),
            'student' => self::allows($user, [self::BATCH_REPRESENTATIVE]),
            'convener', 'conveyor' => self::allows($user, [1, 2, 3, 4, 5]),
            default => false,
        };
    }
}
