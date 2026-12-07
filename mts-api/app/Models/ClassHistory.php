<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ClassHistory extends Model
{
    protected $fillable = [
        'class_id',
        'action',
        'old_values',
        'new_values',
        'changed_by',
        'reason',
    ];

    protected $casts = [
        'old_values' => 'array',
        'new_values' => 'array',
    ];
}
