<?php
namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DegreeProgram extends Model
{
    protected $attributes = ['allocation_rule' => 'full_per_lecturer'];
    protected $fillable = ['code', 'name', 'description', 'is_active', 'is_mbbs', 'allocation_rule'];
    protected $casts = ['is_active' => 'boolean', 'is_mbbs' => 'boolean'];
    public function modules() { return $this->hasMany(ProgramModule::class); }
    public function batches() { return $this->hasMany(ProgramBatch::class); }
    public function assignments() { return $this->hasMany(ProgramUserAssignment::class); }
    public function sessions() { return $this->hasMany(ExternalTeachingSession::class); }
}
