<?php
namespace App\Services;

use App\Models\{ExternalTeachingSession, ProgramUserAssignment, User};
use App\Support\{ActiveRole, RolePolicy};
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Schema;

/** Programme membership augments, and never replaces, the selected MTS role. */
class ProgramAccess
{
    public function assignmentIds(User $user, ?string $type = null): array
    {
        if (! $user->is_active || ! Schema::hasTable('program_user_assignments')) return [];
        $canonical = RolePolicy::roleId($user);
        $types = match ($canonical) { 2 => ['manager', 'coordinator'], 5 => ['manager'], 4 => ['coordinator'], default => [] };
        if (! $types) return [];
        if ($type && ! in_array($type, $types, true)) return [];
        $roleId = $user->activeRoleResolved ? ActiveRole::selected($user)?->id : $user->role_id;
        $request = app()->bound('request') ? request() : null;
        $cacheKey = 'programme_memberships:'.$user->id.':'.$roleId.':'.($type ?? 'all');
        if ($request?->attributes->has($cacheKey)) return $request->attributes->get($cacheKey);
        $ids = ProgramUserAssignment::where('user_id', $user->id)->where('role_id', $roleId)->where('is_active', true)
            ->whereIn('role_type', $type ? [$type] : $types)->pluck('degree_program_id')->unique()->map(fn ($id) => (int) $id)->all();
        $request?->attributes->set($cacheKey, $ids);
        return $ids;
    }
    public function manages(User $user, int $program): bool
    {
        return RolePolicy::can($user, 'external-teaching.manage') && (RolePolicy::isSuperAdmin($user) || in_array($program, $this->assignmentIds($user, 'manager'), true));
    }
    public function coordinates(User $user, int $program): bool
    {
        return RolePolicy::can($user, 'external-teaching.approve') && (RolePolicy::isSuperAdmin($user) || in_array($program, $this->assignmentIds($user, 'coordinator'), true));
    }
    public function catalogEdit(User $user, int $program): bool { return $this->manages($user, $program); }
    public function sessions(Builder $query, User $user): Builder
    {
        if (! RolePolicy::can($user, 'other-programmes.view')) return $query->whereRaw('1 = 0');
        if (RolePolicy::allows($user, [1, 3])) return $query;
        $ids = $this->assignmentIds($user);
        return $query->where(function ($q) use ($ids, $user) {
            $q->whereIn('degree_program_id', $ids);
            if (RolePolicy::allows($user, [6]) && $user->staff_id) {
                $q->orWhere(fn ($own) => $own->where('status', '!=', 'draft')->whereHas('allocations', fn ($a) => $a->where('staff_id', $user->staff_id)));
            }
        });
    }
    public function programs(Builder $query, User $user): Builder
    {
        if (! RolePolicy::can($user, 'other-programmes.view')) return $query->whereRaw('1 = 0');
        if (RolePolicy::allows($user, [1, 3])) return $query;
        return $query->where(function ($q) use ($user) {
            $q->whereIn('id', $this->assignmentIds($user));
            if (RolePolicy::allows($user, [2, 4, 6])) $q->orWhere('is_mbbs', true);
            if (RolePolicy::allows($user, [6]) && $user->staff_id) $q->orWhereHas('sessions', fn ($s) => $this->sessions($s, $user));
        });
    }
    public function find(User $user, int $id, bool $lock = false): ExternalTeachingSession
    {
        return $this->sessions(ExternalTeachingSession::query(), $user)->when($lock, fn ($q) => $q->lockForUpdate())->findOrFail($id);
    }
    public function capabilities(User $user): array
    {
        if (! Schema::hasTable('degree_programs') || ! RolePolicy::can($user, 'other-programmes.view')) return ['view' => false];
        $managers = $this->assignmentIds($user, 'manager');
        $coordinators = $this->assignmentIds($user, 'coordinator');
        $super = RolePolicy::isSuperAdmin($user);
        return ['view' => $super || RolePolicy::allows($user, [3, 6]) || count($managers) + count($coordinators) > 0,
            'catalog_manage' => $super, 'assign' => $super, 'create' => $super || count($managers) > 0,
            'approve' => $super || count($coordinators) > 0, 'verify' => RolePolicy::allows($user, [6]) && (bool) $user->staff_id,
            'manager_program_ids' => $managers, 'coordinator_program_ids' => $coordinators];
    }
}
