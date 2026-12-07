<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Laboratory extends Model
{
    protected $connection = 'labls';
    protected $primaryKey = 'lab_code';
    public $incrementing = false;
    public $timestamps = false;
    protected $guarded = ['*'];

    public function getTable()
    {
        return config('laboratories.table', 'lab');
    }

    public function reservations()
    {
        return $this->hasMany(LabReservation::class, 'laboratory_id', 'lab_code');
    }

    public function isNoVenue(): bool
    {
        return strtolower(trim(preg_replace('/\s+/', ' ', $this->lab_nm))) === 'no venue';
    }

    public function catalogue(): array
    {
        return ['id' => (int) $this->lab_code, 'name' => $this->lab_nm,
            'capacity' => (int) $this->lab_seat, 'is_active' => $this->lab_status === '1',
            'opens_at' => $this->lab_st_tm, 'closes_at' => $this->lab_en_tm];
    }
}
