<?php
namespace App\Services;

use App\Models\{DegreeProgram, ExternalTeachingSession, Staff, TeachingApprovalLog, User};
use App\Support\RolePolicy;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ExternalTeachingWorkflow
{
    public function __construct(private ProgramAccess $access, private ExternalTeachingHours $hours, private ExternalTeachingNotifications $notifications) {}

    public function save(User $user, array $data, ?int $id = null): ExternalTeachingSession
    {
        return DB::transaction(function () use ($user, $data, $id) {
            $session = $id ? $this->access->find($user, $id, true) : new ExternalTeachingSession();
            abort_unless($this->access->manages($user, (int) $data['degree_program_id']), 403);
            if ($id) {
                abort_unless($this->access->manages($user, (int) $session->degree_program_id), 403);
                $this->expectRevision($session, $data['revision'] ?? null);
                $this->expectStatus($session, ['draft', 'rejected']);
                if ((int) $session->degree_program_id !== (int) $data['degree_program_id']) throw ValidationException::withMessages(['degree_program_id' => 'A session cannot be moved to another programme.']);
            }
            $program = DegreeProgram::whereKey($data['degree_program_id'])->lockForUpdate()->firstOrFail();
            if (! $program->is_active || $program->is_mbbs || ! $program->modules()->whereKey($data['program_module_id'])->where('is_active', true)->exists()
                || ! $program->batches()->whereKey($data['program_batch_id'])->where('is_active', true)->exists()) {
                throw ValidationException::withMessages(['programme' => 'Choose an active non-MBBS programme and its own active module and batch.']);
            }
            $before = $id ? $this->snapshot($session) : null;
            $minutes = $this->hours->minutes($data['start_time'], $data['end_time'], $data['break_minutes'] ?? 0);
            $data['allocations'] = $this->hours->fullAllocations($data['allocations'], $minutes);
            $staffIds = array_column($data['allocations'], 'staff_id');
            Staff::whereIn('id', $staffIds)->orderBy('id')->lockForUpdate()->get();
            $existing = $id ? $session->allocations()->pluck('staff_id')->all() : [];
            app(StaffProvisioning::class)->lecturers(array_diff($staffIds, $existing), true);
            $key = hash('sha256', implode('|', [$program->id, $data['program_module_id'], $data['program_batch_id'], $data['teaching_date'], $data['start_time'], $data['end_time']]));
            if (ExternalTeachingSession::where('duplicate_key', $key)->when($id, fn ($q) => $q->where('id', '!=', $id))->lockForUpdate()->first()) {
                throw ValidationException::withMessages(['duplicate' => 'This programme, module, batch and teaching time already have a session. Edit the existing session.']);
            }
            $conflicts = $this->hours->conflicts($data, $id);
            if ($conflicts && (empty($data['acknowledge_conflicts']) || ! trim($data['conflict_reason'] ?? ''))) {
                throw ValidationException::withMessages(['conflicts' => [...$conflicts, 'Acknowledge the overlap and record a reason before saving.']]);
            }
            $session->fill(collect($data)->only(['degree_program_id', 'program_module_id', 'program_batch_id', 'activity_type_id', 'teaching_date', 'start_time', 'end_time', 'break_minutes', 'topic', 'venue', 'remarks'])->all());
            $session->forceFill(['break_minutes' => 0, 'duration_minutes' => $minutes, 'duplicate_key' => $key, 'allocation_rule' => 'full_per_lecturer',
                'created_by' => $session->created_by ?? $user->id, 'updated_by' => $user->id, 'status' => 'draft',
                'revision' => $id ? $session->revision + 1 : 1, 'conflict_reason' => $conflicts ? trim($data['conflict_reason']) : null,
                'submitted_at' => null, 'submitted_by' => null, 'approved_at' => null, 'approved_by' => null,
                'rejected_at' => null, 'rejected_by' => null, 'rejection_reason' => null])->save();
            $session->allocations()->delete();
            $session->allocations()->createMany(collect($data['allocations'])->map(fn ($a) => ['staff_id' => $a['staff_id'], 'credited_minutes' => $a['credited_minutes'], 'verification_status' => 'pending'])->all());
            $this->log($session, $user, $id ? 'updated' : 'created', $before, $session->conflict_reason);
            return $session->fresh();
        }, 3);
    }

    public function act(User $user, int $id, string $action, array $data): ExternalTeachingSession
    {
        return DB::transaction(function () use ($user, $id, $action, $data) {
            $session = $this->access->find($user, $id, true);
            $this->expectRevision($session, $data['revision'] ?? null);
            $before = $this->snapshot($session);
            $manager = $this->access->manages($user, (int) $session->degree_program_id);
            $coordinator = $this->access->coordinates($user, (int) $session->degree_program_id);
            $reason = trim($data['reason'] ?? '');
            switch ($action) {
                case 'submit':
                    abort_unless($manager, 403);
                    $this->expectStatus($session, ['draft']);
                    $session->load(['program', 'module', 'batch', 'allocations']);
                    if (! $session->program->is_active || $session->program->is_mbbs || ! $session->module->is_active || ! $session->batch->is_active) {
                        throw ValidationException::withMessages(['programme' => 'Programme, module and batch must be active before submission.']);
                    }
                    $this->hours->validateAllocations($session->allocations->toArray(), $session->duration_minutes, $session->allocation_rule);
                    $conflicts = $this->hours->conflicts([...$session->toArray(), 'teaching_date' => $session->teaching_date->format('Y-m-d'), 'start_time' => substr($session->start_time, 0, 5), 'end_time' => substr($session->end_time, 0, 5), 'allocations' => $session->allocations->toArray()], $session->id);
                    if ($conflicts && ! $session->conflict_reason) throw ValidationException::withMessages(['conflicts' => [...$conflicts, 'Edit the draft to acknowledge and explain the overlap before submission.']]);
                    $session->forceFill(['status' => 'submitted', 'submitted_by' => $user->id, 'submitted_at' => now()]);
                    break;
                case 'verify':
                    abort_unless(RolePolicy::allows($user, [6]) && RolePolicy::can($user, 'external-teaching.verify') && $user->staff_id, 403);
                    $this->expectStatus($session, ['submitted']);
                    if (CarbonImmutable::parse($session->teaching_date->format('Y-m-d').' '.$session->end_time, config('timetable.timezone'))->isFuture()) {
                        throw ValidationException::withMessages(['verification' => 'Verify participation only after the session has finished.']);
                    }
                    $allocation = $session->allocations()->where('staff_id', $user->staff_id)->lockForUpdate()->first();
                    abort_unless($allocation, 403);
                    if ($allocation->verification_status === 'verified') throw ValidationException::withMessages(['verification' => 'Your participation is already verified.']);
                    $allocation->update(['verification_status' => 'verified', 'verified_by' => $user->id, 'verified_at' => now()]);
                    if (! $session->allocations()->where('verification_status', '!=', 'verified')->exists()) $session->status = 'lecturer_verified';
                    break;
                case 'approve':
                    abort_unless($coordinator, 403);
                    $this->expectStatus($session, ['lecturer_verified']);
                    if (! $session->allocations()->exists() || $session->allocations()->where(fn ($q) => $q->where('verification_status', '!=', 'verified')->orWhereNull('verified_by')->orWhereNull('verified_at'))->exists()) {
                        throw ValidationException::withMessages(['verification' => 'Every credited lecturer must verify their participation.']);
                    }
                    $session->forceFill(['status' => 'approved', 'approved_by' => $user->id, 'approved_at' => now()]);
                    break;
                case 'reject':
                    abort_unless($coordinator, 403);
                    $this->expectStatus($session, ['submitted', 'lecturer_verified']);
                    $this->requireReason($reason);
                    $session->forceFill(['status' => 'rejected', 'rejected_by' => $user->id, 'rejected_at' => now(), 'rejection_reason' => $reason]);
                    break;
                case 'return-to-draft':
                case 'correct':
                    abort_unless($manager, 403);
                    $this->expectStatus($session, $action === 'correct' ? ['approved'] : ['submitted', 'lecturer_verified', 'rejected']);
                    $this->requireReason($reason);
                    $session->forceFill(['status' => 'draft', 'revision' => $session->revision + 1,
                        'approved_by' => null, 'approved_at' => null, 'submitted_by' => null, 'submitted_at' => null,
                        'rejected_by' => null, 'rejected_at' => null, 'rejection_reason' => null]);
                    $session->allocations()->update(['verification_status' => 'pending', 'verified_by' => null, 'verified_at' => null]);
                    break;
                case 'cancel':
                    abort_unless($session->status === 'approved' ? $coordinator : ($manager || $coordinator), 403);
                    $this->expectStatus($session, ['draft', 'submitted', 'lecturer_verified', 'approved', 'rejected']);
                    $this->requireReason($reason);
                    $session->forceFill(['status' => 'cancelled', 'duplicate_key' => null]);
                    break;
                case 'delete':
                    abort_unless($manager, 403);
                    $this->expectStatus($session, ['draft']);
                    if ($session->logs()->where('action', 'submit')->exists()) throw ValidationException::withMessages(['session' => 'Previously submitted sessions must be cancelled so their history remains visible.']);
                    $session->forceFill(['duplicate_key' => null])->save();
                    $this->log($session, $user, 'deleted', $before, $reason);
                    $session->delete();
                    return $session;
                default: abort(404);
            }
            $session->updated_by = $user->id;
            $session->save();
            $this->log($session, $user, $action, $before, $reason);
            $this->notifications->changed($session, $action, $reason);
            return $session->fresh();
        }, 3);
    }

    private function snapshot(ExternalTeachingSession $session): array
    {
        $session->load(['program', 'module', 'batch', 'activityType']);
        return [...$session->getAttributes(), 'programme_code' => $session->program->code, 'module_name' => $session->module->module_name,
            'batch_code' => $session->batch->batch_code, 'activity_name' => $session->activityType->name,
            'allocations' => $session->allocations()->with('staff')->get()->map(fn ($a) => [...$a->getAttributes(), 'lecturer_name' => $a->staff->full_name])->all()];
    }
    private function log(ExternalTeachingSession $session, User $user, string $action, ?array $before, ?string $reason): void
    {
        TeachingApprovalLog::create(['external_teaching_session_id' => $session->id, 'action' => $action,
            'previous_status' => $before['status'] ?? null, 'new_status' => $session->status, 'revision' => $session->revision,
            'performed_by' => $user->id, 'reason' => $reason, 'previous_values' => $before, 'updated_values' => $this->snapshot($session)]);
    }
    private function expectStatus(ExternalTeachingSession $session, array $statuses): void
    {
        if (! in_array($session->status, $statuses, true)) throw ValidationException::withMessages(['status' => 'This action is unavailable for the current session status. Refresh the record.']);
    }
    private function expectRevision(ExternalTeachingSession $session, mixed $revision): void
    {
        if ((int) $revision !== $session->revision) throw ValidationException::withMessages(['revision' => 'This record has changed. Refresh it before continuing.']);
    }
    private function requireReason(string $reason): void
    {
        if ($reason === '') throw ValidationException::withMessages(['reason' => 'Please provide a reason for this action.']);
    }
}
