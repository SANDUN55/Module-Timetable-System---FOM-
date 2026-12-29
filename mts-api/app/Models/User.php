<?php

namespace App\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;
use App\Models\Role;
use App\Support\RolePolicy;

class User extends Authenticatable
{
    use HasApiTokens, Notifiable;

    // Request context only. Never mass assigned or persisted on the user account.
    public bool $activeRoleResolved = false;
    public ?int $activeRoleId = null;

    protected $attributes = ['user_auth' => 'm'];

    protected $fillable = [
        'username',
        'name',
        'email',
        'password',
        'staff_id',
        'role_id',
        'is_active',
        'user_auth',
    ];

    protected $hidden = [
        'password',
        'remember_token',
    ];

    protected $casts = [
        'password' => 'hashed',
        'is_active' => 'boolean',
    ];

    protected static function booted(): void
    {
        static::saving(fn (User $user) => \App\Services\DeanAssignment::validatePrimaryRole($user));
    }

    public function canAuthenticate(): bool
    {
        if (!$this->is_active) return false;
        if ($this->user_auth !== 'l' || !$this->staff?->directory_source_id) return true;

        return $this->staff->is_active && ($this->staff->directory_category_id === null
            || strcasecmp($this->username, (string) $this->staff->directory_username) === 0);
    }

    public function staff()
    {
        return $this->belongsTo(Staff::class);
    }

    public function role()
    {
        return $this->belongsTo(Role::class);
    }

    public function roles()
    {
        return $this->morphToMany(Role::class, 'model', config('permission.table_names.model_has_roles'),
            config('permission.column_names.model_morph_key', 'model_id'), 'role_id');
    }

    /** Include the legacy primary role for accounts not yet managed through the multi-role UI. */
    public function assignedRoles()
    {
        if ($this->exists) $this->loadMissing(['role', 'roles']);
        return collect([$this->role])->merge($this->relationLoaded('roles') ? $this->roles : [])
            ->filter()->unique('id')->values();
    }

    public function syncAccountRoles(array $ids): void
    {
        $ids = array_values(array_unique(array_map('intval', $ids)));
        \Illuminate\Support\Facades\DB::transaction(function () use ($ids) {
            \App\Services\DeanAssignment::validateRoleChange($this, $ids);
            $this->roles()->sync($ids);
            $this->update(['role_id' => in_array((int) $this->role_id, $ids, true) ? $this->role_id : $ids[0]]);
            $this->unsetRelation('role')->unsetRelation('roles');
        });
    }

    public function permissionNames(): array
    {
        $roles = $this->activeRoleResolved
            ? collect([\App\Support\ActiveRole::selected($this)])->filter()
            : $this->assignedRoles();
        $roles->each(fn ($role) => $role->loadMissing('permissions'));
        $direct = $this->morphToMany(\Spatie\Permission\Models\Permission::class, 'model',
            config('permission.table_names.model_has_permissions'), 'model_id', 'permission_id')->get();
        return $roles->flatMap(fn ($role) => $role->permissions)->merge($this->activeRoleResolved ? [] : $direct)
            ->where('guard_name', 'web')->pluck('name')->unique()->sort()->values()->all();
    }

    public function batchRepresentative()
    {
        return $this->hasOne(BatchRepresentative::class);
    }

    public function preferences()
    {
        return $this->hasMany(UserPreference::class);
    }

    public function notificationPreferences() { return $this->hasMany(\App\Notifications\Models\UserNotificationPreference::class); }

    public function notificationLogs() { return $this->hasMany(\App\Notifications\Models\NotificationLog::class, 'recipient_user_id'); }

    public function hasRole(string $role): bool
    {
        return RolePolicy::allows($this, [$role]);
    }

    public function hasAnyRole(array $roles): bool
    {
        return RolePolicy::allows($this, $roles);
    }
}
