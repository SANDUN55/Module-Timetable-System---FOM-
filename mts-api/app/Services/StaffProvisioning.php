<?php

namespace App\Services;

use App\Models\{BatchModule, Role, Staff, User};
use App\Support\RolePolicy;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class StaffProvisioning
{
    public const TEACHING_CATEGORIES = [1, 2, 4, 7, 8];
    public const AUTOMATIC_CATEGORIES = [1, 2];

    /** Called inside the directory or assignment transaction, with the staff row locked. */
    public function grant(Staff $staff, int $role, string $field): void
    {
        if ($staff->directory_source_id === null) return; // Local assignments require an existing role.
        if (!$staff->is_active || !in_array($staff->directory_category_id, self::TEACHING_CATEGORIES, true)) {
            throw ValidationException::withMessages([$field => 'Select an active, eligible StaffMed member.']);
        }

        $user = User::where('staff_id', $staff->id)->lockForUpdate()->first();
        $assigned = $user ? RolePolicy::roleIds($user) : [];
        if ($user && (!$user->is_active || in_array(RolePolicy::BATCH_REPRESENTATIVE, $assigned, true))) {
            throw ValidationException::withMessages([$field => 'The linked account cannot receive staff roles. Contact an administrator.']);
        }
        if ((!$user || $user->user_auth === 'l') && (!$staff->directory_username
            || ($user && strcasecmp($user->username, $staff->directory_username) !== 0))) {
            throw ValidationException::withMessages([$field => 'StaffMed needs a unique, matching external username before this role can be assigned.']);
        }
        if (in_array($role, $assigned, true)) return;

        $target = Role::where('guard_name', 'web')->get()->first(fn ($r) => RolePolicy::idForName($r->name) === $role);
        if (!$target) throw ValidationException::withMessages([$field => 'The required account role is unavailable.']);

        if (!$user) {
            try {
                $user = User::create([
                    'staff_id' => $staff->id, 'username' => $staff->directory_username,
                    'name' => Str::limit($staff->full_name, 255, ''), 'email' => $staff->email,
                    'user_auth' => 'l', 'password' => Str::random(64),
                    'is_active' => true, 'role_id' => $target->id,
                ]);
            } catch (UniqueConstraintViolationException) {
                throw ValidationException::withMessages([$field => 'This login or staff identity is already linked. Ask an administrator to review it.']);
            }
        }
        // Preserve the legacy primary role and every existing pivot, even for multi-role users.
        $user->roles()->syncWithoutDetaching(array_filter([$user->role_id, $target->id]));
    }

    /** A stale picker must not grant access to an inactive or reassigned identity. */
    private function verifyAssignment(Staff $staff, string $field): void
    {
        if ($staff->directory_source_id === null) return;
        try {
            $source = DB::connection('staffmed')->table('staff')
                ->where('st_id', $staff->directory_source_id)->where('st_sts', 1)
                ->whereIn('st_cat', self::TEACHING_CATEGORIES)->first(['username']);
        } catch (\PDOException) {
            throw ValidationException::withMessages([$field => 'StaffMed is unavailable. Try the assignment again later.']);
        }
        if (!$source || ($staff->directory_username && strcasecmp(trim((string) $source->username), $staff->directory_username) !== 0)) {
            throw ValidationException::withMessages([$field => 'This StaffMed record changed. Refresh the list and try again.']);
        }
    }

    public function lecturers(array $ids, bool $requiresLogin = false): void
    {
        if (!$ids) return;
        $people = Staff::whereKey($ids)->whereNotNull('directory_source_id')->orderBy('id')->lockForUpdate()->get();
        foreach ($people as $staff) {
            $this->verifyAssignment($staff, 'staff_ids');
            // Visiting teachers without an institutional login may still appear on a timetable.
            if (!$requiresLogin && !$staff->directory_username && !$staff->user()->exists()) continue;
            $this->grant($staff, RolePolicy::LECTURER, 'staff_ids');
        }
    }

    public function assign(array $attributes, ?BatchModule $previous = null): void
    {
        $chair = $attributes['chair_id'] ?? $previous?->chair_id;
        $deputy = array_key_exists('deputy_chair_id', $attributes) ? $attributes['deputy_chair_id'] : $previous?->deputy_chair_id;
        if ($chair && (int) $chair === (int) $deputy) {
            throw ValidationException::withMessages(['deputy_chair_id' => 'Choose a different person as co-chair.']);
        }
        $roles = ['chair_id' => RolePolicy::MODULE_CHAIR, 'deputy_chair_id' => RolePolicy::MODULE_CHAIR,
            'co_chair_id' => RolePolicy::TIMETABLE_MANAGER, 'second_manager_id' => RolePolicy::TIMETABLE_MANAGER];
        $changes = array_filter(array_intersect_key($attributes, $roles),
            fn ($id, $field) => $id && (int) $id !== (int) $previous?->$field, ARRAY_FILTER_USE_BOTH);
        asort($changes, SORT_NUMERIC);
        foreach ($changes as $field => $id) {
            $staff = Staff::lockForUpdate()->findOrFail($id);
            $this->verifyAssignment($staff, $field);
            $this->grant($staff, $roles[$field], $field);
        }
    }
}
