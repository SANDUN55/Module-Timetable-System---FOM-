<?php

namespace App\Notifications\Services;

use App\Models\BatchModule;
use App\Models\ClassModel;
use App\Models\Role;
use App\Models\Staff;
use App\Models\User;
use App\Notifications\Support\NotificationEventTypes;
use App\Support\RolePolicy;

class RecipientResolver
{
    public function contact(?User $user, string $name, ?string $email, int $role, bool $identityActive = true): array
    {
        return ['user_id' => $user?->id, 'name' => $user?->name ?: $name,
            'email' => trim((string) ($user?->email ?? $email)), 'required_role' => $role,
            'identity_active' => $identityActive];
    }

    public function staffContact(int $id, int $role): ?array
    {
        $staff = Staff::with(['user.role', 'user.roles'])->find($id);

        return $staff ? $this->contact($staff->user, $staff->full_name, $staff->email, $role, $staff->is_active) : null;
    }

    public function module(BatchModule $module): array
    {
        $module->loadMissing(['representatives.user.role', 'representatives.user.roles']);
        $roles = Role::all()->filter(fn ($role) => in_array(RolePolicy::idForName($role->name), [1, 2], true))->pluck('id');
        $admins = User::with(['role', 'roles'])->where(function ($q) use ($roles) {
            $q->whereIn('role_id', $roles)->orWhereHas('roles', fn ($r) => $r->whereIn('roles.id', $roles));
        })->get();

        return [
            'module_chair' => collect([$module->chair_id, $module->deputy_chair_id])->filter()->unique()
                ->map(fn ($id) => $this->staffContact((int) $id, 4))->filter()->values()->all(),
            'timetable_managers' => collect([$module->co_chair_id, $module->second_manager_id])->filter()->unique()
                ->map(fn ($id) => $this->staffContact((int) $id, 5))->filter()->values()->all(),
            'representatives' => $module->representatives->map(fn ($rep) => $this->contact($rep->user, $rep->name, $rep->email, 7, $rep->is_active && (int) $rep->batch_id === (int) $module->batch_id))->all(),
            'system_admins' => $admins->map(fn ($user) => $this->contact($user, $user->name, $user->email, in_array(1, RolePolicy::roleIds($user), true) ? 1 : 2))->all(),
            'lecturers' => [],
        ];
    }

    public function classRecipients(ClassModel $class): array
    {
        $recipients = $class->batchModule ? $this->module($class->batchModule) : array_fill_keys(array_keys(NotificationEventTypes::CATEGORIES), []);
        $class->loadMissing(['staff.user.role', 'staff.user.roles']);
        $recipients['lecturers'] = $class->staff->map(fn ($staff) => $this->contact($staff->user, $staff->full_name, $staff->email, 6, $staff->is_active))->all();

        return $recipients;
    }

    public function currentProblem(array $contact): ?string
    {
        if (! $contact['user_id']) {
            return 'No registered MTS account is linked to this assignment.';
        }
        $user = User::with(['role', 'roles'])->find($contact['user_id']);
        if (! $user || ! $user->is_active || ! ($contact['identity_active'] ?? true)) {
            return 'The assigned account or profile is inactive or deleted.';
        }
        if (! in_array((int) $contact['required_role'], RolePolicy::roleIds($user), true)) {
            return 'The assigned account no longer holds the required role.';
        }
        if (! filter_var($user->email, FILTER_VALIDATE_EMAIL)) {
            return 'The assigned account has no valid email address.';
        }

        return null;
    }
}
