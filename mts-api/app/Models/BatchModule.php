<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

class BatchModule extends Model
{
    protected $table = 'batch_module';

    protected $with = ['coChair', 'secondManager'];

    protected $appends = ['timetable_managers'];

    protected $fillable = [
        'batch_id',
        'module_id',
        'is_active',
        'start_date',
        'end_date',
        'chair_id',
        'deputy_chair_id',
        'co_chair_id',
        'second_manager_id',
        'status',
        'published_at',
        'confirmed_at',
    ];

    protected $casts = [
        'is_active' => 'boolean',
        'start_date' => 'date:Y-m-d',
        'end_date' => 'date:Y-m-d',
        'published_at' => 'datetime',
        'confirmed_at' => 'datetime',
    ];

    public function scopePubliclyVisible(Builder $query): Builder
    {
        return $query->where('is_active', true)
            ->whereHas('batch', fn ($batch) => $batch->where('is_active', true))
            ->whereHas('module', fn ($module) => $module->where('is_active', true));
    }

    public function batch()
    {
        return $this->belongsTo(Batch::class, 'batch_id');
    }

    public function module()
    {
        return $this->belongsTo(Module::class, 'module_id');
    }

    public function chair()
    {
        return $this->belongsTo(Staff::class, 'chair_id');
    }

    public function deputyChair()
    {
        return $this->belongsTo(Staff::class, 'deputy_chair_id');
    }

    public function hasChair($staffId): bool
    {
        return $staffId && in_array((int) $staffId, [(int) $this->chair_id, (int) $this->deputy_chair_id], true);
    }

    public function scopeAssignedChair(Builder $query, int $staffId): Builder
    {
        return $query->where(fn ($q) => $q->where('chair_id', $staffId)->orWhere('deputy_chair_id', $staffId));
    }

    public function coChair()
    {
        return $this->belongsTo(Staff::class, 'co_chair_id');
    }

    public function classes()
    {
        return $this->hasMany(ClassModel::class, 'batch_module_id');
    }

    public function secondManager()
    {
        return $this->belongsTo(Staff::class, 'second_manager_id');
    }

    public function getTimetableManagersAttribute()
    {
        return collect([$this->coChair, $this->secondManager])->filter()->unique('id')->values();
    }

    public function hasManager($staffId): bool
    {
        return $staffId && in_array((int) $staffId, [(int) $this->co_chair_id, (int) $this->second_manager_id], true);
    }

    public function scopeAssignedManager($query, $staffId)
    {
        return $query->where(function ($query) use ($staffId) {
            $query->where('co_chair_id', $staffId ?: 0)->orWhere('second_manager_id', $staffId ?: 0);
        });
    }

    public function representatives()
    {
        return $this->belongsToMany(
            BatchRepresentative::class,
            'batch_module_representative',
            'batch_module_id',
            'batch_representative_id'
        )->withTimestamps();
    }
}
