<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ClassAttendanceReport extends Model
{
    protected $fillable = ['class_id', 'representative_id', 'reported_by', 'was_held', 'note', 'reported_at'];
    protected $casts = ['was_held' => 'boolean', 'reported_at' => 'datetime'];
}
