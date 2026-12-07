<?php

namespace App\Support;

use App\Models\User;
use Illuminate\Support\Collection;
use Laravel\Sanctum\PersonalAccessToken;

final class ActiveRole
{
    public static function available(User $user): Collection
    {
        $roles = $user->assignedRoles()->filter(fn ($role) => $role->guard_name === 'web' && RolePolicy::idForName($role->name) !== null)->values();
        if (!$user->is_active) return collect();
        if ($roles->contains(fn ($role) => RolePolicy::idForName($role->name) === 7)
            && ($user->assignedRoles()->count() !== 1 || $user->staff_id)) return collect();
        return $roles;
    }

    public static function choices(User $user): Collection
    {
        $token = $user->currentAccessToken();
        $staffPortal = $token instanceof PersonalAccessToken && in_array('portal:staff', $token->abilities ?? [], true);
        return self::available($user)->when($staffPortal, fn ($roles) => $roles->filter(fn ($role) => RolePolicy::idForName($role->name) === 6))->values();
    }

    public static function resolve(User $user): void
    {
        $user->activeRoleResolved = true;
        $user->activeRoleId = null;
        $roles = self::choices($user);
        $token = $user->currentAccessToken();
        $abilities = $token instanceof PersonalAccessToken ? ($token->abilities ?? []) : [];
        $selection = collect($abilities)->first(fn ($ability) => str_starts_with($ability, 'active-role:'));
        if ($selection !== null) {
            $id = substr($selection, strlen('active-role:'));
            if (ctype_digit($id) && $roles->contains('id', (int) $id)) $user->activeRoleId = (int) $id;
        } elseif (!in_array('role-selection', $abilities, true) && $roles->count() === 1) {
            // Existing single-role tokens continue working; multi-role tokens must select.
            $user->activeRoleId = (int) $roles->first()->id;
        }
    }

    public static function selected(User $user)
    {
        return self::choices($user)->firstWhere('id', $user->activeRoleId);
    }
}
