<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class TeachingApprovalLog extends Model
{
    public const UPDATED_AT = null;
    protected $guarded = ['id'];
    protected $casts = ['previous_values' => 'array', 'updated_values' => 'array'];
    public function session() { return $this->belongsTo(ExternalTeachingSession::class, 'external_teaching_session_id'); }
    public function actor() { return $this->belongsTo(User::class, 'performed_by'); }
}
