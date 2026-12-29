<?php

namespace App\Support;

use App\Services\StaffProvisioning;
use App\Models\{Staff, User, BatchRepresentative, Role};
use Illuminate\Database\Eloquent\Builder;

/** One policy for operational selectors and direct API assignment validation. */
final class UserEligibility
{
    public static function accounts(Builder $query, int $role): Builder
    {
        $names = Role::where('guard_name', 'web')->pluck('name', 'id');
        $wanted = $names->filter(fn ($name) => RolePolicy::idForName($name) === $role)->keys()->all();
        $excluded = $names->filter(fn ($name) => $role === 7
            ? RolePolicy::idForName($name) !== 7 : RolePolicy::idForName($name) === 7)->keys()->all();
        return $query->where('is_active', true)
            ->where(fn ($q) => $q->whereIn('role_id', $wanted)->orWhereHas('roles', fn ($r) => $r->whereIn('roles.id', $wanted)))
            ->where(fn ($q) => $q->whereNull('role_id')->orWhereNotIn('role_id', $excluded))
            ->whereDoesntHave('roles', fn ($r) => $r->whereIn('roles.id', $excluded))
            ->when($role === 7, fn ($q) => $q->whereNull('staff_id'));
    }

    public static function staff(Builder $query, ?int $role): Builder
    {
        return $query->where('is_active', true)->where(function ($scope) use ($role) {
            $scope->where(fn ($directory) => $directory->whereNotNull('directory_source_id')
                ->whereIn('directory_category_id', StaffProvisioning::TEACHING_CATEGORIES))
                ->orWhere(fn ($local) => $local->whereNull('directory_source_id')
                    ->whereHas('user', function ($user) use ($role) {
                        if ($role) self::accounts($user, $role);
                        else $user->where(fn ($q) => self::accounts($q, RolePolicy::MODULE_CHAIR))
                            ->orWhere(fn ($q) => self::accounts($q, RolePolicy::TIMETABLE_MANAGER));
                    }));
        });
    }

    public static function representatives(Builder $query): Builder
    {
        return $query->where('is_active', true)->whereHas('user', fn ($q) => self::accounts($q, 7));
    }

    public static function staffRule(int $role, array $retained = []): \Closure
    {
        return function ($attribute, $value, $fail) use ($role, $retained) {
            if (in_array((int) $value, array_map('intval', $retained), true)) return;
            if (!self::staff(Staff::query(), $role)->whereKey($value)->exists()) {
                $fail('Select an eligible StaffMed member or an active local user with the '.RolePolicy::NAMES[$role].' role.');
            }
        };
    }

    public static function representativeRule(?int $batchId = null): \Closure
    {
        return function ($attribute, $value, $fail) use ($batchId) {
            if (!self::representatives(BatchRepresentative::query())->when($batchId, fn ($q) => $q->where('batch_id', $batchId))->whereKey($value)->exists()) {
                $fail('Select an active registered student representative from this batch.');
            }
        };
    }
}
