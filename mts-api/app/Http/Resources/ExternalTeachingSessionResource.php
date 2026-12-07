<?php
namespace App\Http\Resources;

use App\Services\ProgramAccess;
use App\Support\RolePolicy;
use Illuminate\Http\Resources\Json\JsonResource;

class ExternalTeachingSessionResource extends JsonResource
{
    public function toArray($request): array
    {
        $access = app(ProgramAccess::class);
        $manager = $access->manages($request->user(), (int) $this->degree_program_id);
        $coordinator = $access->coordinates($request->user(), (int) $this->degree_program_id);
        $own = $this->allocations->firstWhere('staff_id', $request->user()->staff_id);
        return [
            'id' => $this->id, 'degree_program_id' => $this->degree_program_id, 'program_module_id' => $this->program_module_id,
            'program_batch_id' => $this->program_batch_id, 'activity_type_id' => $this->activity_type_id,
            'program' => $this->program, 'module' => $this->module, 'batch' => $this->batch, 'activity_type' => $this->activityType,
            'teaching_date' => $this->teaching_date->format('Y-m-d'), 'start_time' => substr($this->start_time, 0, 5), 'end_time' => substr($this->end_time, 0, 5),
            'break_minutes' => $this->break_minutes, 'duration_minutes' => $this->duration_minutes,
            'topic' => $this->topic, 'venue' => $this->venue, 'remarks' => $this->remarks, 'status' => $this->status,
            'allocation_rule' => $this->allocation_rule, 'conflict_reason' => $this->conflict_reason, 'revision' => $this->revision,
            'allocations' => $this->allocations->map(fn ($a) => ['id' => $a->id, 'staff_id' => $a->staff_id,
                'staff' => $a->staff->only(['id', 'title', 'first_name', 'last_name', 'staff_code', 'designation', 'department_id']),
                'lecturer_name' => $a->staff->full_name, 'department' => $a->staff->department?->name,
                'credited_minutes' => $a->credited_minutes, 'verification_status' => $a->verification_status,
                'verified_by' => $a->verified_by, 'verified_at' => $a->verified_at]),
            'submitted_by' => $this->submitted_by, 'submitted_at' => $this->submitted_at,
            'approved_by' => $this->approved_by, 'approved_at' => $this->approved_at,
            'rejected_by' => $this->rejected_by, 'rejected_at' => $this->rejected_at, 'rejection_reason' => $this->rejection_reason,
            'created_at' => $this->created_at, 'updated_at' => $this->updated_at,
            'actions' => ['edit' => $manager && in_array($this->status, ['draft', 'rejected'], true),
                'submit' => $manager && $this->status === 'draft', 'correct' => $manager && $this->status === 'approved',
                'return_to_draft' => $manager && in_array($this->status, ['submitted', 'lecturer_verified', 'rejected'], true),
                'cancel' => $this->status !== 'cancelled' && ($this->status === 'approved' ? $coordinator : ($manager || $coordinator)),
                'delete' => $manager && $this->status === 'draft' && (int) $this->submission_count === 0,
                'verify' => RolePolicy::allows($request->user(), [6]) && $this->status === 'submitted' && $own && $own->verification_status === 'pending',
                'approve' => $coordinator && $this->status === 'lecturer_verified',
                'reject' => $coordinator && in_array($this->status, ['submitted', 'lecturer_verified'], true)],
        ];
    }
}
