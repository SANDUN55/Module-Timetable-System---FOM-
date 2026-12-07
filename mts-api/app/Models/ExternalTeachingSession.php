<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class ExternalTeachingSession extends Model
{
    use SoftDeletes;
    public const STATUSES = ['draft', 'submitted', 'lecturer_verified', 'approved', 'rejected', 'cancelled'];
    protected $guarded = ['id'];
    protected $hidden = ['duplicate_key'];
    protected $casts = ['teaching_date' => 'date:Y-m-d', 'submitted_at' => 'datetime', 'approved_at' => 'datetime', 'rejected_at' => 'datetime', 'duration_minutes' => 'integer', 'break_minutes' => 'integer', 'revision' => 'integer'];
    public function program() { return $this->belongsTo(DegreeProgram::class, 'degree_program_id'); }
    public function module() { return $this->belongsTo(ProgramModule::class, 'program_module_id'); }
    public function batch() { return $this->belongsTo(ProgramBatch::class, 'program_batch_id'); }
    public function activityType() { return $this->belongsTo(ActivityType::class); }
    public function allocations() { return $this->hasMany(ExternalSessionLecturer::class); }
    public function logs() { return $this->hasMany(TeachingApprovalLog::class)->orderByDesc('id'); }
}
