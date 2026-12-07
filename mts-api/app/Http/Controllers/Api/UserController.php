<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\{BatchRepresentative, Role, Staff, User};
use App\Support\RolePolicy;
use Illuminate\Http\Request;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class UserController extends Controller
{
    private const RELATIONS = ['role', 'roles', 'staff.department', 'batchRepresentative.batch'];

    public function index(Request $request)
    {
        $request->validate(['role' => 'nullable|string|max:255', 'search' => 'nullable|string|max:255']);
        $query = User::with(self::RELATIONS);
        if ($request->filled('role')) {
            $query->where(fn ($query) => $query->whereHas('role', fn ($role) => $role->where('name', $request->input('role')))
                ->orWhereHas('roles', fn ($role) => $role->where('name', $request->input('role'))));
        }
        if ($request->filled('search')) {
            $term = '%' . $request->input('search') . '%';
            $query->where(fn ($query) => $query->where('username', 'like', $term)->orWhere('name', 'like', $term)->orWhere('email', 'like', $term));
        }
        return response()->json(['success' => true, 'data' => $query->orderBy('name')->get()->map(fn ($user) => $this->account($user))]);
    }

    public function roles()
    {
        return response()->json(['success' => true, 'data' => Role::where('guard_name', 'web')->orderBy('id')->get(['id', 'name'])
            ->filter(fn ($role) => RolePolicy::idForName($role->name) !== null)
            ->map(fn ($role) => ['id' => $role->id, 'name' => $role->name, 'canonical_id' => RolePolicy::idForName($role->name)])->values()]);
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'username' => 'required|string|max:255|regex:/^[a-zA-Z0-9_.-]+$/|unique:users,username',
            'name' => 'required|string|max:255', 'email' => 'required|email|max:255',
            'password' => 'required|string|min:8|max:255|confirmed', 'user_auth' => 'sometimes|in:m',
            ...$this->roleRules($request),
        ]);
        $roles = $this->validatedRoles($request);
        $identity = $this->validateIdentity($request, $roles, null, true);
        $user = DB::transaction(function () use ($request, $data, $roles, $identity) {
            \App\Services\DeanAssignment::lockRoles();
            if (empty($identity['staff_id']) && !empty(array_intersect([4, 5, 6], Role::whereIn('id', $roles)->pluck('name')->map(fn ($n) => RolePolicy::idForName($n))->all()))) {
                $profile = $request->validate([
                    'staff_profile.title' => 'nullable|string|max:20',
                    'staff_profile.first_name' => 'required|string|max:100',
                    'staff_profile.last_name' => 'required|string|max:100',
                    'staff_profile.staff_code' => 'nullable|string|max:30|unique:staff,staff_code',
                    'staff_profile.department_id' => 'nullable|integer|exists:departments,id',
                ])['staff_profile'];
                $identity['staff_id'] = Staff::create([...$profile, 'email' => $data['email'] ?? null, 'is_active' => true, 'staff_type' => 'temporary'])->id;
            }
            $this->lockStaff($identity['staff_id'] ?? null);
            $this->ensureStaffAvailable($identity['staff_id'] ?? null);
            $user = $this->createAccount([...$data, 'user_auth' => 'm', 'staff_id' => $identity['staff_id'] ?? null,
                'role_id' => array_values(array_diff($roles, \App\Services\DeanAssignment::roleIds()))[0] ?? null, 'is_active' => true]);
            $user = app(\App\Services\DeanAssignment::class)->syncRoles($request->user(), $user, $roles);
            if (in_array(7, Role::whereIn('id', $roles)->pluck('name')->map(fn ($n) => RolePolicy::idForName($n))->all(), true)) {
                $profile = $request->validate([
                    'representative_profile.batch_id' => 'required|integer|exists:batches,id',
                    'representative_profile.student_id' => 'required|string|max:50|unique:batch_representatives,student_id',
                ])['representative_profile'];
                BatchRepresentative::create([...$profile, 'user_id' => $user->id, 'name' => $user->name, 'email' => $user->email, 'is_active' => true]);
            }
            return $user;
        });
        return response()->json(['success' => true, 'message' => 'Local user created successfully.', 'data' => $this->account($user)], 201);
    }

    /** Select staff first; reuse a linked account or an unlinked account with the supplied username. */
    public function assignStaff(Request $request)
    {
        $request->validate(['staff_id' => ['required', 'integer', Rule::exists('staff', 'id')->where('is_active', true)],
            'username' => 'nullable|string|max:255|regex:/^[a-zA-Z0-9_.-]+$/']);
        $roles = $this->validatedRoles($request);
        $created = false;
        $user = DB::transaction(function () use ($request, $roles, &$created) {
            \App\Services\DeanAssignment::lockRoles();
            $staff = $this->lockStaff((int) $request->staff_id);
            $linked = User::where('staff_id', $staff->id)->lockForUpdate()->get();
            if ($linked->count() > 1) throw ValidationException::withMessages(['staff_id' => 'This staff record has multiple accounts. Resolve the existing links before assigning roles.']);
            $user = $linked->first();
            $byUsername = $request->filled('username') ? User::where('username', $request->username)->lockForUpdate()->first() : null;
            if (($user && $request->filled('username') && $user->username !== $request->username)
                || ($byUsername && $byUsername->staff_id && (int) $byUsername->staff_id !== (int) $staff->id)) {
                throw ValidationException::withMessages(['username' => 'The username and selected staff record belong to different accounts.']);
            }
            $user ??= $byUsername;
            $identity = $this->validateIdentity($request, $roles, $user);
            if (!$user) {
                $data = $request->validate([
                    'username' => 'required|string|max:255|regex:/^[a-zA-Z0-9_.-]+$/|unique:users,username',
                    'user_auth' => 'required|in:m,l', 'email' => 'nullable|email|max:255',
                    'password' => $request->input('user_auth') === 'm' ? 'required|string|min:8|max:255|confirmed' : 'prohibited',
                    'password_confirmation' => $request->input('user_auth') === 'm' ? 'required|string' : 'prohibited',
                ]);
                $data['email'] = $data['email'] ?? $staff->email;
                validator(['email' => $data['email']], ['email' => 'required|email|max:255'])->validate();
                $user = $this->createAccount([...$data, 'name' => $staff->full_name, 'staff_id' => $staff->id,
                    'role_id' => array_values(array_diff($roles, \App\Services\DeanAssignment::roleIds()))[0] ?? null,
                    'password' => $data['password'] ?? Str::random(64), 'is_active' => true]);
                $created = true;
            }
            $this->preventSelfDemotion($request, $user, $roles);
            $user->update(['staff_id' => $staff->id]);
            $this->updateDepartment($request, $staff);
            $user = app(\App\Services\DeanAssignment::class)->syncRoles($request->user(), $user, $roles);
            return $user;
        });
        return response()->json(['success' => true, 'message' => $created ? 'Staff account created and roles assigned.' : 'Existing staff account roles updated.',
            'data' => $this->account($user)], $created ? 201 : 200);
    }

    public function updateRoles(Request $request, User $user)
    {
        $roles = $this->validatedRoles($request);
        $this->preventSelfDemotion($request, $user, $roles);
        $identity = $this->validateIdentity($request, $roles, $user);
        DB::transaction(function () use ($request, $user, $roles, $identity) {
            \App\Services\DeanAssignment::lockRoles();
            $this->lockStaff($identity['staff_id'] ?? null);
            $locked = User::lockForUpdate()->findOrFail($user->id);
            $this->preventRepresentativeRoleChange($locked, Role::whereIn('id', $roles)->pluck('name')->map(fn ($name) => RolePolicy::idForName($name))->all());
            $this->ensureStaffAvailable($identity['staff_id'] ?? null, $locked);
            $locked->update(['staff_id' => $identity['staff_id'] ?? null]);
            if ($locked->staff_id) $this->updateDepartment($request, Staff::findOrFail($locked->staff_id));
            app(\App\Services\DeanAssignment::class)->syncRoles($request->user(), $locked, $roles);
        });
        return response()->json(['success' => true, 'message' => 'Roles updated. Select another role if the active role was removed.', 'data' => $this->account($user->fresh())]);
    }

    public function update(Request $request, User $user)
    {
        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255'],
        ]);
        DB::transaction(function () use ($user, $data) {
            User::lockForUpdate()->findOrFail($user->id)->update($data);
        });
        return response()->json(['success' => true, 'message' => 'User details updated successfully.', 'data' => $this->account($user->fresh())]);
    }

    private function validatedRoles(Request $request): array
    {
        $data = $request->validate($this->roleRules($request));
        $ids = array_map('intval', $data['role_ids'] ?? [$data['role_id']]);
        if (Role::whereIn('id', $ids)->get()->contains(fn ($role) => $role->guard_name !== 'web' || !RolePolicy::canonicalName($role->name))) {
            throw ValidationException::withMessages([$request->has('role_ids') ? 'role_ids' : 'role_id' => 'Select one or more configured roles.']);
        }
        return $ids;
    }

    private function updateDepartment(Request $request, Staff $staff): void
    {
        if (!$request->has('department_id')) return;
        $data = $request->validate(['department_id' => ['nullable', 'integer', 'exists:departments,id']]);
        $departmentId = $data['department_id'] ?? null;
        if ($staff->directory_source_id !== null && (int) $staff->department_id !== (int) $departmentId) {
            throw ValidationException::withMessages(['department_id' => 'Update this department in the Staff Med directory.']);
        }
        $staff->update(['department_id' => $departmentId]);
    }

    private function roleRules(Request $request): array
    {
        return [
            'role_id' => [$request->has('role_ids') ? 'nullable' : 'required', 'integer', 'exists:roles,id'],
            'role_ids' => ['sometimes', 'array', 'min:1', 'max:7'], 'role_ids.*' => ['required', 'integer', 'distinct', 'exists:roles,id'],
        ];
    }

    private function createAccount(array $data): User
    {
        try {
            return User::create($data);
        } catch (UniqueConstraintViolationException $exception) {
            // A simultaneous request may have passed the initial uniqueness validation.
            throw ValidationException::withMessages(['username' => 'An account with this username already exists.']);
        }
    }

    private function validateIdentity(Request $request, array $roleIds, ?User $user = null, bool $creating = false): array
    {
        $canonical = Role::whereIn('id', $roleIds)->pluck('name')->map(fn ($name) => RolePolicy::idForName($name))->all();
        if ($user) $this->preventRepresentativeRoleChange($user, $canonical);
        $request->validate(['representative_id' => ['missing']]);
        $data = [
            'staff_id' => $request->has('staff_id') ? $request->input('staff_id') : $user?->staff_id,
        ];
        if ($user && in_array(RolePolicy::MANAGER, RolePolicy::roleIds($user), true)
            && (int) $data['staff_id'] !== (int) $user->staff_id) {
            throw ValidationException::withMessages(['staff_id' => 'Remove or replace the Dean assignment before changing this staff identity.']);
        }
        $isRepresentative = in_array(7, $canonical, true);
        if ($isRepresentative && (count($canonical) !== 1 || $data['staff_id'] || $user?->staff_id)) {
            throw ValidationException::withMessages(['role_ids' => 'A Student Representative must have only the Student Representative role and cannot be linked to staff.']);
        }
        if ($isRepresentative && !$creating && (!$user || !$user->batchRepresentative()->exists())) {
            throw ValidationException::withMessages(['role_ids' => 'Register representative accounts locally with a student ID and batch.']);
        }
        return validator($data, [
            'staff_id' => [in_array(RolePolicy::MANAGER, $canonical, true) || (!$creating && count(array_intersect([4, 5, 6], $canonical))) ? 'required' : 'nullable', 'integer',
                Rule::exists('staff', 'id')->where('is_active', true), Rule::unique('users', 'staff_id')->ignore($user?->id)],
        ])->validate();
    }

    private function preventRepresentativeRoleChange(User $user, array $canonicalRoles): void
    {
        $representative = in_array(RolePolicy::BATCH_REPRESENTATIVE, RolePolicy::roleIds($user), true)
            || $user->batchRepresentative()->exists();
        if ($representative && (count($canonicalRoles) !== 1 || $canonicalRoles[0] !== RolePolicy::BATCH_REPRESENTATIVE)) {
            throw ValidationException::withMessages(['role_ids' => 'A representative account can only have the Batch Representative role. It cannot be changed to another position.']);
        }
    }

    private function lockStaff(?int $id): ?Staff
    {
        if (!$id) return null;
        $staff = Staff::lockForUpdate()->findOrFail($id);
        if (!$staff->is_active) throw ValidationException::withMessages(['staff_id' => 'Select an active staff record.']);
        return $staff;
    }

    private function ensureStaffAvailable(?int $id, ?User $user = null): void
    {
        if ($id && User::where('staff_id', $id)->when($user, fn ($query) => $query->where('id', '!=', $user->id))->exists()) {
            throw ValidationException::withMessages(['staff_id' => 'This staff member already has a user account. Use Assign staff roles to update it.']);
        }
    }

    private function preventSelfDemotion(Request $request, User $user, array $roles): void
    {
        $required = RolePolicy::isSuperAdmin($request->user()) ? [RolePolicy::SUPER_ADMIN] : [RolePolicy::SUPER_ADMIN, RolePolicy::SYSTEM_ADMIN];
        $hasAdmin = Role::whereIn('id', $roles)->get()->contains(fn ($role) => in_array(RolePolicy::idForName($role->name), $required, true));
        if ((int) $request->user()->id === (int) $user->id && !$hasAdmin) {
            throw ValidationException::withMessages(['role_ids' => 'You cannot remove your own administrator access.']);
        }
    }

    public function identity(Request $request, User $user)
    {
        $identity = $this->validateIdentity($request, $user->assignedRoles()->pluck('id')->all(), $user);
        DB::transaction(function () use ($user, $identity) {
            $this->lockStaff($identity['staff_id'] ?? null);
            $locked = User::lockForUpdate()->findOrFail($user->id);
            $this->ensureStaffAvailable($identity['staff_id'] ?? null, $locked);
            $locked->update(['staff_id' => $identity['staff_id'] ?? null]);
            $locked->tokens()->delete();
        });
        return response()->json(['success' => true, 'message' => 'Account record updated. The user must sign in again.', 'data' => $this->account($user->fresh())]);
    }

    public function status(Request $request, User $user)
    {
        $data = $request->validate(['is_active' => 'required|boolean']);
        if (!$data['is_active'] && $request->user()->id === $user->id) {
            throw ValidationException::withMessages(['is_active' => 'You cannot disable your own account.']);
        }
        DB::transaction(function () use ($user, $data) {
            $user->update($data);
            if (!$data['is_active']) $user->tokens()->delete();
        });
        return response()->json(['success' => true, 'message' => $data['is_active'] ? 'User enabled.' : 'User disabled.', 'data' => $this->account($user)]);
    }

    public function resetPassword(Request $request, User $user)
    {
        if ($user->user_auth !== 'm') throw ValidationException::withMessages(['password' => 'External passwords must be changed in the external authentication system.']);
        $data = $request->validate(['password' => 'required|string|min:8|max:255|confirmed']);
        DB::transaction(function () use ($user, $data) {
            $user->update(['password' => $data['password'], 'remember_token' => null]);
            $user->tokens()->delete();
        });
        return response()->json(['success' => true, 'message' => 'Password reset successfully. The user must sign in again.']);
    }

    private function account(User $user): array
    {
        $user->loadMissing(self::RELATIONS);
        $data = $user->toArray();
        $data['source'] = $user->staff?->directory_source_id !== null ? 'staffmed' : 'manual';
        $data['roles'] = $user->assignedRoles()->map(fn ($role) => ['id' => $role->id,
            'name' => RolePolicy::canonicalName($role->name) ?? $role->name, 'canonical_id' => RolePolicy::idForName($role->name)])->all();
        return $data;
    }
}
