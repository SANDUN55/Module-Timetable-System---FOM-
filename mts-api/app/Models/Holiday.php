<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Holiday extends Model
{
    protected $fillable = [
    'title',
    'holiday_date',
    'type',
    'description',
];

protected $casts = [
    // A holiday is a calendar day, not an instant that should shift when serialized to UTC.
    'holiday_date' => 'date:Y-m-d',
];
}
