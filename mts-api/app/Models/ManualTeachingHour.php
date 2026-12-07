<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class ManualTeachingHour extends Model
{
    use SoftDeletes;

    protected $fillable = ['staff_id', 'programme', 'topic', 'class_date', 'start_time', 'end_time', 'minutes',
        'module_id', 'batch_id', 'confirmed_by', 'created_by', 'updated_by'];

    protected $casts = ['class_date' => 'date:Y-m-d', 'minutes' => 'integer'];

    public function staff() { return $this->belongsTo(Staff::class); }
    public function module() { return $this->belongsTo(Module::class); }
    public function batch() { return $this->belongsTo(Batch::class); }
}
