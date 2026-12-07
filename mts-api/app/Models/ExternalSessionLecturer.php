<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ExternalSessionLecturer extends Model
{
    protected $fillable = ['staff_id', 'credited_minutes', 'verification_status', 'verified_by', 'verified_at'];
    protected $casts = ['credited_minutes' => 'integer', 'verified_at' => 'datetime'];
    public function session() { return $this->belongsTo(ExternalTeachingSession::class, 'external_teaching_session_id'); }
    public function staff() { return $this->belongsTo(Staff::class); }
    public function verifier() { return $this->belongsTo(User::class, 'verified_by'); }
}
