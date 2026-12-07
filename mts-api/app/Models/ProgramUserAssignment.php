<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ProgramUserAssignment extends Model
{
    protected $fillable = ['degree_program_id', 'user_id', 'role_id', 'role_type', 'assigned_by', 'is_active'];
    protected $casts = ['is_active' => 'boolean'];
    public function program() { return $this->belongsTo(DegreeProgram::class, 'degree_program_id'); }
    public function user() { return $this->belongsTo(User::class); }
    public function role() { return $this->belongsTo(Role::class); }
}
