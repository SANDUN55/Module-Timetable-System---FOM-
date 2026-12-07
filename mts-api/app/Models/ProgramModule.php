<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ProgramModule extends Model
{
    protected $fillable = ['degree_program_id', 'module_code', 'module_name', 'description', 'is_active'];
    protected $casts = ['is_active' => 'boolean'];
    public function program() { return $this->belongsTo(DegreeProgram::class, 'degree_program_id'); }
    public function sessions() { return $this->hasMany(ExternalTeachingSession::class); }
}
