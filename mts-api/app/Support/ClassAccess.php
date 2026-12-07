<?php

namespace App\Support;

use App\Models\ClassModel;
use App\Models\User;

class ClassAccess
{
    public static function canEditClass(User $user, ClassModel $class): bool
    {
        if (RolePolicy::isAdmin($user)) {
            return true;
        }
        $class->loadMissing('batchModule');
        $assignment = $class->batchModule;
        if (! $user->staff_id || ! $assignment) {
            return false;
        }

        return ($user->hasRole('Module Chair') && (int) $assignment->chair_id === (int) $user->staff_id)
            || ($user->hasRole('Timetable Manager') && $assignment->hasManager($user->staff_id));
    }

    public static function canPublishClass(User $user, ClassModel $class): bool
    {
        return RolePolicy::isAdmin($user)
            || ($user->hasRole('Module Chair') && $user->staff_id
                && (int) $class->batchModule?->chair_id === (int) $user->staff_id);
    }

    public static function role(User $user): string
    {
        foreach ([1, 2, 5, 6, 7, 3, 4] as $id) {
            if (RolePolicy::allows($user, [$id])) {
                return RolePolicy::NAMES[$id];
            }
        }

        return '';
    }

    public static function modules($query, User $user)
    {
        if (RolePolicy::isAdmin($user) || (RolePolicy::allows($user, [RolePolicy::MANAGER]) && RolePolicy::can($user, 'lecturer-hours.view-all'))) {
            return $query;
        }

        return $query->where(function ($scope) use ($user) {
            $scope->whereRaw('1 = 0');
            if ($user->hasRole('Timetable Manager') && $user->staff_id) {
                $scope->orWhere(fn ($module) => $module->assignedManager($user->staff_id));
            }
            if ($user->hasRole('Module Chair') && $user->staff_id) {
                $scope->orWhere('chair_id', $user->staff_id);
            }
            if ($user->hasRole('Lecturer') && $user->staff_id) {
                $scope->orWhereHas('classes.staff', fn ($staff) => $staff->where('staff.id', $user->staff_id));
            }
            if ($user->hasRole('Batch Representative')) {
                $scope->orWhereHas('representatives', fn ($rep) => $rep->where('user_id', $user->id)->where('batch_representatives.is_active', true));
            }
        });
    }

    public static function classes($query, User $user)
    {
        if (RolePolicy::isAdmin($user) || (RolePolicy::allows($user, [RolePolicy::MANAGER]) && RolePolicy::can($user, 'lecturer-hours.view-all'))) {
            return $query;
        }

        return $query->where(function ($scope) use ($user) {
            $scope->whereRaw('1 = 0');
            if ($user->hasRole('Timetable Manager') && $user->staff_id) {
                $scope->orWhereHas('batchModule', fn ($module) => $module->assignedManager($user->staff_id));
            }
            if ($user->hasRole('Module Chair') && $user->staff_id) {
                $scope->orWhereHas('batchModule', fn ($module) => $module->where('chair_id', $user->staff_id));
            }
            if ($user->hasRole('Lecturer') && $user->staff_id) {
                $scope->orWhereHas('staff', fn ($staff) => $staff->where('staff.id', $user->staff_id));
            }
            if ($user->hasRole('Batch Representative')) {
                $scope->orWhere(fn ($classes) => $classes->whereIn('status', ['published', 'conducted'])
                    ->whereHas('batchModule.representatives', fn ($rep) => $rep->where('user_id', $user->id)->where('batch_representatives.is_active', true)));
            }
        });
    }
}
