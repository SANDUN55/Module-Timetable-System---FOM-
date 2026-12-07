<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class BatchRepresentative extends Model
{
    protected $fillable = [
        'batch_id',
        'user_id',
        'name',
        'email',
        'phone',
        'student_id',
        'is_active',
    ];

    protected $casts = [
        'is_active' => 'boolean',
    ];

    protected $appends = ['student_no', 'student_number'];

    public function getStudentNoAttribute()
    {
        return $this->student_id;
    }

    public function getStudentNumberAttribute()
    {
        return $this->student_id;
    }

    public function batch()
    {
        return $this->belongsTo(Batch::class);
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function batchModules()
    {
        return $this->belongsToMany(
            BatchModule::class,
            'batch_module_representative',
            'batch_representative_id',
            'batch_module_id'
        )->withTimestamps();
    }
}