<?php

namespace App\Services;

use App\Models\{Role, User};
use App\Support\RolePolicy;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class DeanAssignment
{
    public const SINGLE_DEAN = 'Only one Dean can be assigned at a time. Please remove or replace the current Dean before assigning another user.';
    private static bool $changing = false;

    public static function roleIds(): array
    {
        return Role::where('guard_name', 'web')->get()->filter(fn ($role) => RolePolicy::idForName($role->name) === RolePolicy::MANAGER)->pluck('id')->map(fn ($id) => (int) $id)->all();
    }

    public static function current()
    {
        $ids = self::roleIds();
        return User::where(fn ($q) => $q->whereIn('role_id', $ids)->orWhereHas('roles', fn ($q) => $q->whereIn('roles.id', $ids)));
    }

    public static function lockRoles(): void
    {
        Role::whereIn('id', self::roleIds())->orderBy('id')->lockForUpdate()->get();
    }

    /** User Management uses this same serialized assignment path for its Dean role. */
    public function syncRoles(User $actor, User $user, array $ids): User
    {
        abort_unless(RolePolicy::isSuperAdmin($actor), 403);
        return DB::transaction(function () use ($actor, $user, $ids) {
            self::lockRoles();
            $locked = User::whereKey($user->id)->lockForUpdate()->firstOrFail();
            $deanIds = self::roleIds();
            $before = array_intersect(self::lockedAccountRoles($locked), $deanIds);
            $after = array_intersect($ids, $deanIds);
            if (count($after) > 1) {
                throw ValidationException::withMessages(['role_ids' => 'Select the existing Dean role once.']);
            }
            if ($after && !$before) {
                $this->change($actor, $locked->id, null, false);
            } elseif (!$after && $before) {
                $this->change($actor, null, $locked->id, true);
            }
            $locked = $locked->fresh();
            $locked->syncAccountRoles($ids);
            return $locked->fresh();
        }, 3);
    }

    private static function lockedAccountRoles(User $user): array
    {
        $secondary = DB::table(config('permission.table_names.model_has_roles'))
            ->where('model_type', User::class)->where(config('permission.column_names.model_morph_key', 'model_id'), $user->id)
            ->lockForUpdate()->pluck('role_id')->map(fn ($id) => (int) $id)->all();
        return array_values(array_unique(array_filter([(int) $user->role_id, ...$secondary])));
    }

    public static function validateRoleChange(User $user, array $ids): void
    {
        if (self::$changing) return;
        $deanIds = self::roleIds();
        Role::whereIn('id', $deanIds)->orderBy('id')->lockForUpdate()->get();
        $before = $user->exists ? User::whereKey($user->id)->lockForUpdate()->value('role_id') : null;
        $secondary = $user->exists ? DB::table(config('permission.table_names.model_has_roles'))
            ->where('model_type', User::class)->where(config('permission.column_names.model_morph_key', 'model_id'), $user->id)
            ->whereIn('role_id', $deanIds)->lockForUpdate()->pluck('role_id')->all() : [];
        $before = array_values(array_unique(array_intersect(array_map('intval', [$before, ...$secondary]), $deanIds)));
        $after = array_values(array_intersect($ids, $deanIds));
        sort($before); sort($after);
        if ($before !== $after) {
            throw ValidationException::withMessages(['role_ids' => 'Use Dean management to assign, remove or replace the Dean.']);
        }
    }

    public static function validatePrimaryRole(User $user): void
    {
        if (self::$changing || !$user->isDirty('role_id')) return;
        $ids = self::roleIds();
        if (!$user->exists && in_array((int) $user->role_id, $ids, true)) {
            throw ValidationException::withMessages(['role_id' => 'Use Dean management to assign the Dean.']);
        }
        if ($user->exists && in_array((int) $user->getOriginal('role_id'), $ids, true)
            && !in_array((int) $user->role_id, $ids, true) && !$user->roles()->whereIn('roles.id', $ids)->exists()) {
            throw ValidationException::withMessages(['role_id' => 'Use Dean management to remove or replace the Dean.']);
        }
        if ($user->exists && in_array((int) $user->role_id, $ids, true)
            && !self::current()->whereKey($user->id)->exists()) {
            throw ValidationException::withMessages(['role_id' => 'Use Dean management to assign the Dean.']);
        }
    }

    public function change(User $actor, ?int $newUserId, ?int $expectedId, bool $replace): ?User
    {
        abort_unless(RolePolicy::isSuperAdmin($actor), 403);
        return DB::transaction(function () use ($newUserId, $expectedId, $replace) {
            // Every mutation locks the same existing role row, including when there is no Dean.
            $ids = self::roleIds();
            $roles = Role::whereIn('id', $ids)->orderBy('id')->lockForUpdate()->get();
            if ($roles->isEmpty()) throw ValidationException::withMessages(['user_id' => 'The Dean role has not been configured.']);
            // Locking reads are required here: an EXISTS subquery can use the transaction's
            // earlier repeatable-read snapshot and miss a just-committed secondary role.
            $primary = User::whereIn('role_id', $ids)->lockForUpdate()->pluck('id');
            $secondary = DB::table(config('permission.table_names.model_has_roles'))
                ->where('model_type', User::class)->whereIn('role_id', $ids)->lockForUpdate()
                ->pluck(config('permission.column_names.model_morph_key', 'model_id'));
            $existing = User::whereIn('id', $primary->merge($secondary)->unique())->lockForUpdate()->get();
            if (!$replace && $existing->isNotEmpty()) throw ValidationException::withMessages(['user_id' => self::SINGLE_DEAN]);
            if ($replace && ($existing->count() !== 1 || (int) $existing->first()->id !== $expectedId)) {
                throw ValidationException::withMessages(['current_user_id' => 'The Dean assignment has changed. Refresh and try again.']);
            }
            $next = $newUserId ? User::lockForUpdate()->findOrFail($newUserId) : null;
            if ($next) {
                if (!$next->is_active || !$next->staff_id || !$next->staff?->is_active || $next->batchRepresentative()->exists()) {
                    throw ValidationException::withMessages(['user_id' => 'Select an active user linked to an active staff member.']);
                }
            }
            self::$changing = true;
            try {
                foreach ($existing as $old) {
                    $remaining = array_values(array_diff(self::lockedAccountRoles($old), $ids));
                    if (!$remaining) {
                        // Preserve the account; an account without an assigned role cannot authenticate.
                        $old->roles()->detach($ids);
                        $old->update(['role_id' => null]);
                    } else $old->syncAccountRoles($remaining);
                }
                if ($next) {
                    $next = User::whereKey($next->id)->lockForUpdate()->firstOrFail();
                    $next->syncAccountRoles(array_values(array_unique([...self::lockedAccountRoles($next), (int) $roles->first()->id])));
                }
            } finally { self::$changing = false; }
            return $next?->fresh(['staff', 'role', 'roles']);
        }, 3);
    }
}
