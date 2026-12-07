<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ProgramBatch extends Model
{
    protected $fillable = ['degree_program_id', 'batch_code', 'academic_year', 'is_active'];
    protected $casts = ['is_active' => 'boolean'];
    public function program() { return $this->belongsTo(DegreeProgram::class, 'degree_program_id'); }
    public function sessions() { return $this->hasMany(ExternalTeachingSession::class); }
}
