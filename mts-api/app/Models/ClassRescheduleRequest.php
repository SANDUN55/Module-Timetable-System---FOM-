<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ClassRescheduleRequest extends Model
{
    protected $guarded = ['id'];
    protected $casts = ['original' => 'array', 'proposed' => 'array', 'reviewed_at' => 'datetime'];

    public function classRecord() { return $this->belongsTo(ClassModel::class, 'class_id'); }
    public function requester() { return $this->belongsTo(User::class, 'requested_by')->select(['id', 'name']); }
}
