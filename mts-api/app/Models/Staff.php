<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Staff extends Model
{
    protected $fillable = [
        'directory_source_id',
        'designation',
        'photo_url',
        'staff_code',
        'title',
        'first_name',
        'last_name',
        'email',
        'department_id',
        'staff_type',
        'is_active',
    ];

    protected $hidden = ['directory_username', 'directory_category_id'];

    protected $casts = [
        'directory_category_id' => 'integer',
        'is_active' => 'boolean',
    ];

    public function department()
    {
        return $this->belongsTo(Department::class);
    }

    public function user()
    {
        return $this->hasOne(User::class);
    }

    public function classes()
    {
        return $this->belongsToMany(ClassModel::class, 'class_staff', 'staff_id', 'class_id')
                    ->withPivot('is_primary')
                    ->withTimestamps();
    }

    public function getFullNameAttribute()
    {
        return trim("{$this->title} {$this->first_name} {$this->last_name}");
    }
}
