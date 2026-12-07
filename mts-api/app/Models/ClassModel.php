<?php

namespace App\Models;

use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class ClassModel extends Model
{
    use SoftDeletes;

    public const TIMETABLE_RELATIONS = ['batchModule.batch', 'batchModule.module', 'batchModule.chair.department', 'activityType', 'staff'];

    protected $table = 'classes';

    protected $fillable = [
        'batch_module_id',
        'activity_type_id',
        'topic',
        'group_name',
        'class_date',
        'start_time',
        'end_time',
        'laboratory_id',
        'venue',
        'status',
        'remarks',
        'created_by',
        'updated_by',
    ];

    protected $casts = [
        'class_date' => 'date',
    ];

    protected $hidden = ['lab_class_reference', 'lab_operation_id'];

    public function getConnectionName()
    {
        // Relationships originating in the external reservation database must
        // still resolve class records on the configured primary connection.
        return $this->connection ?? config('database.default');
    }

    public function batchModule()
    {
        return $this->belongsTo(BatchModule::class);
    }

    public function activityType()
    {
        return $this->belongsTo(ActivityType::class);
    }

    public function attendanceReports()
    {
        return $this->hasMany(ClassAttendanceReport::class, 'class_id');
    }

    public function attendanceEndsAt()
    {
        if (! $this->class_date || ! $this->end_time) {
            return null;
        }

        return Carbon::parse($this->class_date->format('Y-m-d').' '.$this->end_time, config('timetable.timezone'));
    }

    public function hasFinished(): bool
    {
        if ($this->status === 'conducted') {
            return true;
        }

        $now = now(config('timetable.timezone'));

        return $this->class_date && ($this->class_date->format('Y-m-d') < $now->toDateString()
            || $this->attendanceEndsAt()?->lte($now));
    }

    public function scopeFinished(Builder $query): Builder
    {
        $now = now(config('timetable.timezone'));

        return $query->where(fn ($classes) => $classes->where('classes.status', 'conducted')
            ->orWhereDate('classes.class_date', '<', $now->toDateString())
            ->orWhere(fn ($today) => $today->whereDate('classes.class_date', $now->toDateString())
                ->where('classes.end_time', '<=', $now->toTimeString())));
    }

    public function hasStarted(): bool
    {
        $now = now(config('timetable.timezone'));
        return $this->status === 'conducted' || ($this->class_date && (
            $this->class_date->format('Y-m-d') < $now->toDateString()
            || ($this->start_time && Carbon::parse($this->class_date->format('Y-m-d').' '.$this->start_time, config('timetable.timezone'))->lte($now))
        ));
    }

    public function scopeStarted(Builder $query): Builder
    {
        $now = now(config('timetable.timezone'));
        return $query->where(fn ($classes) => $classes->where('classes.status', 'conducted')
            ->orWhereDate('classes.class_date', '<', $now->toDateString())
            ->orWhere(fn ($today) => $today->whereDate('classes.class_date', $now->toDateString())
                ->where('classes.start_time', '<=', $now->toTimeString())));
    }

    public function laboratory()
    {
        return $this->belongsTo(Laboratory::class);
    }

    public function staff()
    {
        return $this->belongsToMany(Staff::class, 'class_staff', 'class_id', 'staff_id')
            ->withPivot('is_primary')
            ->withTimestamps();
    }

    public function histories()
    {
        return $this->hasMany(ClassHistory::class, 'class_id');
    }

    public function createdBy()
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
