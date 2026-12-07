<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Batch extends Model
{
    protected $table = 'batches';

    protected $fillable = [
        'code',
        'batch_number',
        'academic_year',
        'current_year',
        'is_active',
        'is_completed',
    ];

    protected $casts = [
        'batch_number' => 'integer',
        'current_year' => 'integer',
        'is_active' => 'boolean',
        'is_completed' => 'boolean',
    ];

    /*
    |--------------------------------------------------------------------------
    | Relationships
    |--------------------------------------------------------------------------
    */

    public function batchModules()
    {
        return $this->hasMany(
            BatchModule::class,
            'batch_id'
        );
    }

    public function modules()
    {
        return $this->belongsToMany(
            Module::class,
            'batch_module',
            'batch_id',
            'module_id'
        )
        ->withPivot([
            'start_date',
            'end_date',
            'chair_id',
            'co_chair_id',
            'status',
        ])
        ->withTimestamps();
    }
    public function representatives()
{
    return $this->hasMany(BatchRepresentative::class);
}
}