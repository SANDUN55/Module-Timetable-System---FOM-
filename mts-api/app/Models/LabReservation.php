<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class LabReservation extends Model
{
    protected $connection = 'labls';
    protected $table = 'mts_lab_reservations';
    protected $guarded = [];

    public function classRecord()
    {
        return $this->belongsTo(ClassModel::class, 'class_id');
    }
}
