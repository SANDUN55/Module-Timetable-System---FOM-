<?php
namespace Tests\Feature;

use App\Models\{ActivityType, Batch, BatchModule, BatchRepresentative, ClassAttendanceReport, ClassModel, DegreeProgram, Department, ExternalTeachingSession, Module, Phase, ProgramBatch, ProgramModule, ProgramUserAssignment, Role, Staff, Strand, User};
use App\Services\{DeanAssignment, ExternalTeachingHours};
use App\Support\RolePolicy;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Str;
use Tests\TestCase;

class OtherProgrammeTeachingTest extends TestCase
{
    use DatabaseTransactions;
    private function account(int $canonical, ?Staff $staff = null): User
    {
        $role = Role::all()->first(fn ($r) => RolePolicy::idForName($r->name) === $canonical);
        return User::create(['username' => 'external-'.Str::uuid(), 'name' => 'External teaching user', 'password' => 'test-password', 'role_id' => $role->id, 'staff_id' => $staff?->id, 'is_active' => true]);
    }
    private function fixture(): array
    {
        $this->travelTo(Carbon::parse('2026-11-09 15:00', 'Asia/Colombo'));
        $this->seed(\Database\Seeders\OtherProgrammesSeeder::class);
        $super = $this->account(1); $manager = $this->account(5); $otherManager = $this->account(5); $coordinator = $this->account(4); $system = $this->account(2);
        $department = Department::create(['code' => 'EXT', 'name' => 'External teaching department', 'is_active' => true]);
        $staff = Staff::create(['first_name' => 'Amina', 'last_name' => 'External', 'staff_type' => 'permanent', 'is_active' => true, 'department_id' => $department->id]);
        $second = Staff::create(['first_name' => 'Bimal', 'last_name' => 'External', 'staff_type' => 'permanent', 'is_active' => true, 'department_id' => $department->id]);
        $lecturer = $this->account(6, $staff); $secondLecturer = $this->account(6, $second); $outsider = $this->account(6);
        $program = DegreeProgram::create(['code' => 'TEST_A', 'name' => 'Test degree A', 'is_active' => true, 'allocation_rule' => 'shared']);
        $otherProgram = DegreeProgram::create(['code' => 'TEST_B', 'name' => 'Test degree B', 'is_active' => true]);
        $module = ProgramModule::create(['degree_program_id' => $program->id, 'module_code' => 'A1', 'module_name' => 'Test programme module', 'is_active' => true]);
        $batch = ProgramBatch::create(['degree_program_id' => $program->id, 'batch_code' => 'B1', 'academic_year' => '2026/2027', 'is_active' => true]);
        $otherModule = ProgramModule::create(['degree_program_id' => $otherProgram->id, 'module_code' => 'B1', 'module_name' => 'Other module', 'is_active' => true]);
        $otherBatch = ProgramBatch::create(['degree_program_id' => $otherProgram->id, 'batch_code' => 'B1', 'academic_year' => '2026/2027', 'is_active' => true]);
        foreach ([[$manager, $program, 'manager'], [$otherManager, $otherProgram, 'manager'], [$coordinator, $program, 'coordinator']] as [$account, $degree, $type]) {
            ProgramUserAssignment::create(['degree_program_id' => $degree->id, 'user_id' => $account->id, 'role_id' => $account->role_id, 'role_type' => $type, 'assigned_by' => $super->id, 'is_active' => true]);
        }
        $activity = ActivityType::create(['code' => 'EXT_LEC', 'name' => 'External lecture', 'requires_lecturer' => true, 'is_active' => true]);
        return compact('super', 'manager', 'otherManager', 'coordinator', 'system', 'department', 'staff', 'second', 'lecturer', 'secondLecturer', 'outsider', 'program', 'otherProgram', 'module', 'batch', 'otherModule', 'otherBatch', 'activity');
    }
    private function payload(array $f): array
    {
        return ['degree_program_id' => $f['program']->id, 'program_module_id' => $f['module']->id, 'program_batch_id' => $f['batch']->id,
            'activity_type_id' => $f['activity']->id, 'teaching_date' => '2026-11-02', 'start_time' => '09:00', 'end_time' => '11:30',
            'topic' => '=External topic', 'allocations' => [['staff_id' => $f['staff']->id], ['staff_id' => $f['second']->id]]];
    }
    private function create(array $f): int
    {
        return $this->actingAs($f['manager'], 'sanctum')->postJson('/api/external-teaching-sessions', $this->payload($f))->assertCreated()->assertJsonPath('data.duration_minutes', 150)->assertJsonPath('data.break_minutes', 0)->assertJsonPath('data.allocations.0.credited_minutes', 150)->assertJsonPath('data.allocations.1.credited_minutes', 150)->json('data.id');
    }
    private function action(User $user, int $id, string $action, int $revision = 1, ?string $reason = null)
    {
        return $this->actingAs($user, 'sanctum')->postJson("/api/external-teaching-sessions/{$id}/{$action}", ['revision' => $revision, 'reason' => $reason]);
    }
    private function approved(array $f): int
    {
        $id = $this->create($f);
        $this->action($f['manager'], $id, 'submit')->assertOk();
        $this->action($f['lecturer'], $id, 'verify')->assertOk()->assertJsonPath('data.status', 'submitted');
        $this->action($f['secondLecturer'], $id, 'verify')->assertOk()->assertJsonPath('data.status', 'lecturer_verified');
        $this->action($f['coordinator'], $id, 'approve')->assertOk()->assertJsonPath('data.status', 'approved');
        return $id;
    }
    public function test_overview_loads_empty_and_populated_counts_scoped_to_the_current_role(): void
    {
        $f = $this->fixture();
        $url = '/api/other-programmes/overview';
        $this->actingAs($f['manager'], 'sanctum')->getJson($url)->assertOk()
            ->assertJsonPath('data.total_programmes', 1)->assertJsonPath('data.total_sessions', 0)
            ->assertJsonPath('data.approved_minutes', 0)->assertJsonCount(0, 'data.recent_activity');
        $id = $this->create($f);
        $this->getJson($url)->assertOk()->assertJsonPath('data.total_sessions', 1)
            ->assertJsonPath('data.status_counts.draft', 1)->assertJsonPath('data.approved_minutes', 0);
        $this->action($f['manager'], $id, 'submit')->assertOk();
        $this->actingAs($f['lecturer'], 'sanctum')->getJson($url)->assertOk()
            ->assertJsonPath('data.total_sessions', 1)->assertJsonPath('data.status_counts.submitted', 1)->assertJsonPath('data.approved_minutes', 0);
        $this->action($f['lecturer'], $id, 'verify')->assertOk();
        $this->action($f['secondLecturer'], $id, 'verify')->assertOk();
        $this->action($f['coordinator'], $id, 'approve')->assertOk();
        foreach (['super', 'manager', 'coordinator'] as $role) {
            $this->actingAs($f[$role], 'sanctum')->getJson($url)->assertOk()
                ->assertJsonPath('data.total_sessions', 1)->assertJsonPath('data.status_counts.approved', 1)->assertJsonPath('data.approved_minutes', 300);
        }
        foreach (['lecturer', 'secondLecturer'] as $role) {
            $this->actingAs($f[$role], 'sanctum')->getJson($url)->assertOk()
                ->assertJsonPath('data.total_sessions', 1)->assertJsonPath('data.approved_minutes', 150);
        }
        $this->actingAs($f['otherManager'], 'sanctum')->getJson($url)->assertOk()
            ->assertJsonPath('data.total_sessions', 0)->assertJsonPath('data.approved_minutes', 0)->assertJsonCount(0, 'data.recent_activity');
    }
    public function test_catalog_creation_uniqueness_history_and_scoped_assignments(): void
    {
        $f = $this->fixture();
        $this->actingAs($f['super'], 'sanctum');
        $program = $this->postJson('/api/degree-programs', ['code' => 'FUTURE', 'name' => 'Future degree', 'is_active' => true, 'allocation_rule' => 'shared'])->assertCreated()->json('data.id');
        $module = ['degree_program_id' => $program, 'module_code' => 'F1', 'module_name' => 'Future module', 'is_active' => true];
        $moduleId = $this->postJson('/api/program-modules', $module)->assertCreated()->json('data.id');
        $this->postJson('/api/program-modules', $module)->assertUnprocessable();
        $this->postJson('/api/program-batches', ['degree_program_id' => $program, 'batch_code' => '2026', 'academic_year' => '2026/2027', 'is_active' => true])->assertCreated();
        $this->putJson('/api/program-modules/'.$moduleId, [...$module, 'is_active' => false])->assertOk();
        $this->assertDatabaseHas('program_modules', ['id' => $moduleId, 'is_active' => false]);
        $this->postJson('/api/program-assignments', ['degree_program_id' => $program, 'user_id' => $f['manager']->id, 'role_id' => $f['manager']->role_id, 'role_type' => 'manager', 'is_active' => true])->assertOk();
        $this->actingAs($f['manager'], 'sanctum')->getJson('/api/degree-programs')->assertOk()->assertJsonCount(2, 'data');
        $this->putJson('/api/program-modules/'.$f['otherModule']->id, ['degree_program_id' => $f['otherProgram']->id, 'module_code' => 'B1', 'module_name' => 'Denied', 'is_active' => true])->assertForbidden();
        $this->actingAs($f['system'], 'sanctum')->postJson('/api/program-assignments', [])->assertForbidden();
        $this->getJson('/api/users')->assertForbidden(); $this->getJson('/api/staff')->assertForbidden(); $this->getJson('/api/notification-settings')->assertForbidden();
        $f['manager']->update(['is_active' => false]);
        $this->actingAs($f['super'], 'sanctum')->postJson('/api/program-assignments', ['degree_program_id' => $program, 'user_id' => $f['manager']->id,
            'role_id' => $f['manager']->role_id, 'role_type' => 'manager', 'is_active' => false])->assertOk()->assertJsonPath('data.is_active', false);
    }
    public function test_full_duration_no_breaks_lecturer_validation_and_duplicate_protection(): void
    {
        $f = $this->fixture(); $payload = $this->payload($f);
        $this->actingAs($f['manager'], 'sanctum');
        foreach ([['end_time' => '08:00'], ['end_time' => '09:00'], ['break_minutes' => 1], ['break_minutes' => 150], ['break_minutes' => -1], ['teaching_date' => 'invalid'], ['program_module_id' => $f['otherModule']->id], ['program_batch_id' => $f['otherBatch']->id], ['allocations' => []], ['allocations' => [['staff_id' => $f['staff']->id], ['staff_id' => $f['staff']->id]]]] as $invalid) {
            $this->postJson('/api/external-teaching-sessions', [...$payload, ...$invalid])->assertUnprocessable();
        }
        $id = $this->create($f);
        $this->postJson('/api/external-teaching-sessions', $payload)->assertUnprocessable()->assertJsonValidationErrors('duplicate');
        $this->assertDatabaseCount('external_session_lecturers', 2);
        $this->assertDatabaseHas('external_teaching_sessions', ['id' => $id, 'duration_minutes' => 150, 'break_minutes' => 0, 'allocation_rule' => 'full_per_lecturer', 'status' => 'draft']);
        $this->assertSame(120, app(ExternalTeachingHours::class)->minutes('09:00', '11:00', 0));
    }
    public function test_topic_is_required_when_creating_or_editing_programme_teaching(): void
    {
        $f = $this->fixture(); $payload = $this->payload($f);
        $this->actingAs($f['manager'], 'sanctum');
        $missingTopic = $payload;
        unset($missingTopic['topic']);
        $this->postJson('/api/external-teaching-sessions', $missingTopic)->assertUnprocessable()->assertJsonValidationErrors('topic');
        foreach ([null, '', '   ', str_repeat('a', 256)] as $topic) {
            $this->postJson('/api/external-teaching-sessions', [...$payload, 'topic' => $topic])->assertUnprocessable()->assertJsonValidationErrors('topic');
        }
        $id = $this->create($f);
        $this->putJson('/api/external-teaching-sessions/'.$id, [...$missingTopic, 'revision' => 1])->assertUnprocessable()->assertJsonValidationErrors('topic');
        foreach ([null, '', '   '] as $topic) {
            $this->putJson('/api/external-teaching-sessions/'.$id, [...$payload, 'revision' => 1, 'topic' => $topic])->assertUnprocessable()->assertJsonValidationErrors('topic');
        }
        $this->putJson('/api/external-teaching-sessions/'.$id, [...$payload, 'revision' => 1, 'topic' => 'Revised teaching topic'])->assertOk()->assertJsonPath('data.topic', 'Revised teaching topic');
    }
    public function test_scoped_managers_cannot_read_edit_submit_or_approve_other_programmes(): void
    {
        $f = $this->fixture(); $id = $this->create($f);
        $this->actingAs($f['otherManager'], 'sanctum')->getJson('/api/external-teaching-sessions/'.$id)->assertNotFound();
        $this->putJson('/api/external-teaching-sessions/'.$id, [...$this->payload($f), 'revision' => 1])->assertNotFound();
        $this->action($f['otherManager'], $id, 'submit')->assertNotFound();
        $this->action($f['manager'], $id, 'approve')->assertForbidden();
        $this->actingAs($f['otherManager'], 'sanctum')->postJson('/api/external-teaching-sessions', $this->payload($f))->assertForbidden();
        $this->getJson('/api/external-teaching-sessions')->assertOk()->assertJsonCount(0, 'data');
    }
    public function test_changing_session_times_recalculates_all_lecturers_and_single_lecturer_uses_full_duration(): void
    {
        $f = $this->fixture(); $id = $this->create($f);
        $payload = [...$this->payload($f), 'end_time' => '11:00', 'revision' => 1, 'break_minutes' => 0];
        $this->postJson('/api/external-teaching-sessions/check', $payload)->assertOk()->assertJsonPath('data.duration_minutes', 120);
        $this->putJson('/api/external-teaching-sessions/'.$id, $payload)->assertOk()
            ->assertJsonPath('data.duration_minutes', 120)->assertJsonPath('data.allocations.0.credited_minutes', 120)->assertJsonPath('data.allocations.1.credited_minutes', 120);
        $this->putJson('/api/external-teaching-sessions/'.$id, [...$payload, 'revision' => 2, 'break_minutes' => 10])->assertUnprocessable()->assertJsonValidationErrors('break_minutes');
        $single = [...$this->payload($f), 'teaching_date' => '2026-11-03', 'allocations' => [['staff_id' => $f['staff']->id]]];
        $this->postJson('/api/external-teaching-sessions', $single)->assertCreated()->assertJsonCount(1, 'data.allocations')->assertJsonPath('data.allocations.0.credited_minutes', 150);
    }
    public function test_historical_approved_credits_are_retained_until_corrected_and_saved(): void
    {
        $f = $this->fixture(); $id = $this->approved($f);
        $session = ExternalTeachingSession::findOrFail($id);
        $session->update(['duration_minutes' => 120, 'break_minutes' => 30, 'allocation_rule' => 'shared']);
        $session->allocations()->update(['credited_minutes' => 60]);
        $url = '/api/teaching-hours/combined?from=2026-11-01&to=2026-11-09';
        $this->actingAs($f['super'], 'sanctum')->getJson($url)->assertOk()->assertJsonPath('data.summary.held_minutes', 120);
        $this->getJson('/api/external-teaching-sessions/'.$id)->assertOk()->assertJsonPath('data.break_minutes', 30)->assertJsonPath('data.allocations.0.credited_minutes', 60);
        $this->action($f['manager'], $id, 'correct', 1, 'Apply full-duration teaching credit')->assertOk();
        $this->actingAs($f['manager'], 'sanctum')->putJson('/api/external-teaching-sessions/'.$id, [...$this->payload($f), 'revision' => 2])->assertOk()
            ->assertJsonPath('data.break_minutes', 0)->assertJsonPath('data.duration_minutes', 150)->assertJsonPath('data.allocations.0.credited_minutes', 150)->assertJsonPath('data.allocations.1.credited_minutes', 150);
        $log = $session->logs()->where('action', 'updated')->latest('id')->firstOrFail();
        $this->assertSame(30, $log->previous_values['break_minutes']);
        $this->assertSame(60, $log->previous_values['allocations'][0]['credited_minutes']);
        $this->actingAs($f['super'], 'sanctum')->getJson($url)->assertOk()->assertJsonPath('data.summary.held_minutes', 0);
        $this->action($f['manager'], $id, 'submit', 3)->assertOk();
        $this->action($f['lecturer'], $id, 'verify', 3)->assertOk();
        $this->action($f['secondLecturer'], $id, 'verify', 3)->assertOk();
        $this->action($f['coordinator'], $id, 'approve', 3)->assertOk();
        $this->actingAs($f['super'], 'sanctum')->getJson($url)->assertOk()->assertJsonPath('data.summary.held_minutes', 300);
    }
    public function test_individual_verification_and_approval_cannot_be_bypassed(): void
    {
        $f = $this->fixture(); $id = $this->create($f);
        $this->action($f['lecturer'], $id, 'verify')->assertNotFound();
        $this->action($f['manager'], $id, 'submit')->assertOk();
        $this->action($f['outsider'], $id, 'verify')->assertNotFound();
        $this->action($f['coordinator'], $id, 'approve')->assertUnprocessable();
        $this->actingAs($f['lecturer'], 'sanctum')->postJson("/api/external-teaching-sessions/{$id}/verify", ['revision' => 1, 'staff_id' => $f['second']->id])->assertOk();
        $this->assertDatabaseHas('external_session_lecturers', ['external_teaching_session_id' => $id, 'staff_id' => $f['staff']->id, 'verified_by' => $f['lecturer']->id]);
        $this->assertDatabaseHas('external_session_lecturers', ['external_teaching_session_id' => $id, 'staff_id' => $f['second']->id, 'verified_by' => null]);
        $this->action($f['lecturer'], $id, 'verify')->assertUnprocessable();
        $this->action($f['coordinator'], $id, 'approve')->assertUnprocessable();
        $this->action($f['secondLecturer'], $id, 'verify')->assertOk();
        $this->action($f['coordinator'], $id, 'approve')->assertOk();
        $this->action($f['coordinator'], $id, 'approve')->assertUnprocessable();
        $this->actingAs($f['manager'], 'sanctum')->putJson('/api/external-teaching-sessions/'.$id, [...$this->payload($f), 'revision' => 1])->assertUnprocessable();
    }
    public function test_future_sessions_cannot_be_verified_and_legacy_shared_programmes_receive_full_credit(): void
    {
        $f = $this->fixture(); $payload = $this->payload($f);
        $payload['allocations'][0]['credited_minutes'] = 1; $payload['allocations'][1]['credited_minutes'] = 99999;
        $id = $this->actingAs($f['manager'], 'sanctum')->postJson('/api/external-teaching-sessions', [...$payload, 'teaching_date' => '2026-11-10'])->assertCreated()->assertJsonPath('data.allocation_rule', 'full_per_lecturer')->assertJsonPath('data.allocations.0.credited_minutes', 150)->assertJsonPath('data.allocations.1.credited_minutes', 150)->json('data.id');
        $this->action($f['manager'], $id, 'submit')->assertOk();
        $this->action($f['lecturer'], $id, 'verify')->assertUnprocessable();
    }
    public function test_rejection_resubmission_stale_revisions_and_correction_audit(): void
    {
        $f = $this->fixture(); $id = $this->create($f);
        $this->action($f['manager'], $id, 'submit')->assertOk();
        $this->action($f['coordinator'], $id, 'reject')->assertUnprocessable();
        $this->action($f['coordinator'], $id, 'reject', 1, 'Incorrect lecturer allocation')->assertOk();
        $this->actingAs($f['manager'], 'sanctum')->putJson('/api/external-teaching-sessions/'.$id, [...$this->payload($f), 'revision' => 1])->assertOk()->assertJsonPath('data.revision', 2);
        $this->action($f['manager'], $id, 'submit', 1)->assertUnprocessable();
        $this->action($f['manager'], $id, 'submit', 2)->assertOk();
        $this->action($f['lecturer'], $id, 'verify', 2)->assertOk(); $this->action($f['secondLecturer'], $id, 'verify', 2)->assertOk();
        $this->action($f['coordinator'], $id, 'approve', 2)->assertOk();
        $this->action($f['manager'], $id, 'correct', 2, 'Correct the teaching topic')->assertOk()->assertJsonPath('data.revision', 3)->assertJsonPath('data.status', 'draft');
        $session = ExternalTeachingSession::findOrFail($id);
        $this->assertSame(0, $session->allocations()->whereNotNull('verified_at')->count());
        $log = $session->logs()->where('action', 'correct')->firstOrFail();
        $this->assertSame('approved', $log->previous_values['status']);
        $this->assertNotNull($log->previous_values['approved_by']);
        $this->assertSame('verified', $log->previous_values['allocations'][0]['verification_status']);
        $this->assertSame($f['manager']->id, $log->performed_by);
        $this->action($f['coordinator'], $id, 'approve', 3)->assertUnprocessable();
    }
    private function mbbs(array $f): ClassModel
    {
        $phase = Phase::create(['code' => 'EXT_P', 'name' => 'Phase', 'order' => 1, 'is_active' => true]);
        $strand = Strand::create(['code' => 'EXT_S', 'name' => 'Strand', 'is_active' => true]);
        $module = Module::create(['code' => 'EXT_M', 'name' => 'MBBS module', 'phase_id' => $phase->id, 'strand_id' => $strand->id, 'is_active' => true]);
        $batch = Batch::create(['code' => 'EXT_B', 'batch_number' => 991, 'academic_year' => '2026/2027', 'current_year' => 1, 'is_active' => true]);
        $assignment = BatchModule::create(['module_id' => $module->id, 'batch_id' => $batch->id, 'status' => 'published', 'is_active' => true]);
        $class = ClassModel::create(['batch_module_id' => $assignment->id, 'activity_type_id' => $f['activity']->id, 'class_date' => '2026-11-02', 'start_time' => '12:00', 'end_time' => '13:30', 'status' => 'published']);
        $class->staff()->attach($f['staff']->id);
        $repUser = $this->account(7);
        $rep = BatchRepresentative::create(['batch_id' => $batch->id, 'user_id' => $repUser->id, 'name' => 'Reporter', 'is_active' => true]);
        $other = $this->assignTestRep($assignment);
        ClassAttendanceReport::create(['class_id' => $class->id, 'representative_id' => $other->id, 'reported_by' => $other->user_id, 'was_held' => true, 'reported_at' => now()]);
        ClassAttendanceReport::create(['class_id' => $class->id, 'representative_id' => $rep->id, 'reported_by' => $repUser->id, 'was_held' => true, 'reported_at' => now()]);
        return $class;
    }
    public function test_official_reports_combine_mbbs_and_approved_allocations_without_double_counting(): void
    {
        $f = $this->fixture(); $this->mbbs($f);
        $id = $this->create($f);
        $url = '/api/teaching-hours/combined?from=2026-11-01&to=2026-11-09';
        $this->actingAs($f['super'], 'sanctum')->getJson($url)->assertOk()->assertJsonPath('data.summary.held_minutes', 90);
        $this->action($f['manager'], $id, 'submit')->assertOk();
        $this->action($f['lecturer'], $id, 'verify')->assertOk(); $this->action($f['secondLecturer'], $id, 'verify')->assertOk();
        $this->actingAs($f['super'], 'sanctum')->getJson($url)->assertOk()->assertJsonPath('data.summary.held_minutes', 90);
        $this->action($f['coordinator'], $id, 'approve')->assertOk();
        $this->actingAs($f['super'], 'sanctum')->getJson($url)->assertOk()->assertJsonPath('data.summary.held_minutes', 390)->assertJsonPath('data.programme_totals.TEST_A', 300)->assertJsonPath('data.programme_totals.MBBS', 90)->assertJsonPath('data.completed_classes', 2);
        $this->getJson('/api/lecturer-hours?from=2026-11-01&to=2026-11-09')->assertOk()->assertJsonPath('data.summary.held_minutes', 390);
        $this->actingAs($f['lecturer'], 'sanctum')->getJson($url)->assertOk()->assertJsonPath('data.summary.held_minutes', 240);
        $this->getJson($url.'&lecturer_id='.$f['second']->id)->assertForbidden();
        $this->actingAs($f['otherManager'], 'sanctum')->getJson($url)->assertOk()->assertJsonPath('data.summary.held_minutes', 0);
        $this->action($f['manager'], $id, 'correct', 1, 'Revise the topic')->assertOk();
        $this->actingAs($f['super'], 'sanctum')->getJson($url)->assertOk()->assertJsonPath('data.summary.held_minutes', 90);
        $this->action($f['manager'], $id, 'submit', 2)->assertOk(); $this->action($f['lecturer'], $id, 'verify', 2)->assertOk(); $this->action($f['secondLecturer'], $id, 'verify', 2)->assertOk(); $this->action($f['coordinator'], $id, 'approve', 2)->assertOk();
        $this->actingAs($f['super'], 'sanctum')->getJson($url)->assertOk()->assertJsonPath('data.summary.held_minutes', 390)->assertJsonPath('data.completed_classes', 2);
        $this->action($f['coordinator'], $id, 'cancel', 2, 'Session was credited in error')->assertOk();
        $this->actingAs($f['super'], 'sanctum')->getJson($url)->assertOk()->assertJsonPath('data.summary.held_minutes', 90);
    }
    public function test_report_filters_and_exports_share_exact_programme_totals(): void
    {
        $f = $this->fixture(); $this->approved($f);
        $this->actingAs($f['super'], 'sanctum');
        $filters = 'from=2026-11-01&to=2026-11-09&degree_program_id='.$f['program']->id.'&department_id='.$f['department']->id.'&academic_year=2026%2F2027&activity_type_id='.$f['activity']->id;
        $this->getJson('/api/teaching-hours/combined?'.$filters)->assertOk()->assertJsonPath('data.summary.held_minutes', 300);
        $this->getJson('/api/teaching-hours/combined?'.$filters.'&approval_status=submitted')->assertOk()->assertJsonPath('data.summary.held_minutes', 0);
        $this->getJson('/api/teaching-hours/combined?'.$filters.'&lecturer_id='.$f['staff']->id)->assertOk()->assertJsonPath('data.summary.held_minutes', 150);
        $xlsx = $this->get('/api/teaching-hours/export?'.$filters.'&format=xlsx')->assertOk();
        $file = $xlsx->baseResponse->getFile()->getPathname();
        try {
            $zip = new \ZipArchive(); $this->assertTrue($zip->open($file));
            $breakdown = $zip->getFromName('xl/worksheets/sheet2.xml');
            $this->assertStringContainsString('TEST_A hours', $breakdown); $this->assertStringContainsString('5.00', $breakdown);
            $this->assertStringNotContainsString('<f>', $zip->getFromName('xl/worksheets/sheet3.xml')); $zip->close();
        } finally { @unlink($file); }
        $pdf = $this->get('/api/teaching-hours/export?'.$filters.'&format=pdf')->assertOk();
        $file = $pdf->baseResponse->getFile()->getPathname();
        try { $this->assertStringStartsWith('%PDF-', file_get_contents($file)); } finally { @unlink($file); }
    }
    public function test_dean_is_read_only_and_inactive_programmes_reject_new_entries(): void
    {
        $f = $this->fixture();
        $deanStaff = Staff::create(['first_name' => 'Dean', 'last_name' => 'External', 'staff_type' => 'permanent', 'is_active' => true]);
        $dean = $this->account(6, $deanStaff);
        app(DeanAssignment::class)->change($f['super'], $dean->id, null, false);
        $dean->refresh()->syncAccountRoles(DeanAssignment::roleIds());
        $this->actingAs($dean, 'sanctum')->getJson('/api/degree-programs')->assertOk();
        $this->getJson('/api/teaching-hours/combined')->assertOk();
        $this->postJson('/api/external-teaching-sessions', $this->payload($f))->assertForbidden();
        $this->postJson('/api/degree-programs', [])->assertForbidden();
        $f['program']->update(['is_active' => false]);
        $this->actingAs($f['manager'], 'sanctum')->postJson('/api/external-teaching-sessions', $this->payload($f))->assertUnprocessable();
        $this->postJson('/api/external-teaching-sessions', [...$this->payload($f), 'degree_program_id' => DegreeProgram::where('is_mbbs', true)->value('id')])->assertUnprocessable();
    }
    public function test_overlap_warnings_require_documented_acknowledgement_and_mbbs_duplicates_are_blocked(): void
    {
        $f = $this->fixture(); $this->create($f);
        $payload = [...$this->payload($f), 'start_time' => '10:00', 'end_time' => '12:30'];
        $this->postJson('/api/external-teaching-sessions', $payload)->assertUnprocessable()->assertJsonValidationErrors('conflicts');
        $this->postJson('/api/external-teaching-sessions', [...$payload, 'acknowledge_conflicts' => true, 'conflict_reason' => 'Corrected retrospective overlapping entry under review'])->assertCreated();
        $this->mbbs($f);
        $this->postJson('/api/external-teaching-sessions', [...$this->payload($f), 'start_time' => '12:00', 'end_time' => '13:30', 'break_minutes' => 0, 'allocations' => [['staff_id' => $f['staff']->id, 'credited_minutes' => 90]]])->assertUnprocessable()->assertJsonValidationErrors('duplicate');
    }
    public function test_draft_delete_retains_audit_and_submitted_history_requires_cancellation(): void
    {
        $f = $this->fixture(); $id = $this->create($f);
        $this->deleteJson('/api/external-teaching-sessions/'.$id, ['revision' => 1])->assertOk();
        $this->assertSoftDeleted('external_teaching_sessions', ['id' => $id]);
        $this->assertDatabaseHas('teaching_approval_logs', ['external_teaching_session_id' => $id, 'action' => 'deleted']);
        $id = $this->create($f); $this->action($f['manager'], $id, 'submit')->assertOk();
        $this->action($f['manager'], $id, 'return-to-draft', 1, 'Need to change topic')->assertOk();
        $this->deleteJson('/api/external-teaching-sessions/'.$id, ['revision' => 2])->assertUnprocessable();
    }
    public function test_programme_assignment_is_bound_to_selected_role_and_revocation_is_immediate(): void
    {
        $f = $this->fixture();
        $managerStaff = Staff::create(['first_name' => 'Programme', 'last_name' => 'Manager', 'staff_type' => 'permanent', 'is_active' => true]);
        $f['manager']->update(['staff_id' => $managerStaff->id]);
        $lecturerRole = Role::all()->first(fn ($role) => RolePolicy::idForName($role->name) === 6);
        $f['manager']->syncAccountRoles([$f['manager']->role_id, $lecturerRole->id]);
        $token = $f['manager']->createToken('programme-role-test', ['active-role:'.$lecturerRole->id])->plainTextToken;
        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', 'Bearer '.$token)->getJson('/api/auth/me')->assertOk()->assertJsonPath('data.other_programmes.create', false);
        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', 'Bearer '.$token)->postJson('/api/external-teaching-sessions', $this->payload($f))->assertForbidden();
        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', 'Bearer '.$token)->postJson('/api/auth/active-role', ['role_id' => $f['manager']->role_id])->assertOk()->assertJsonPath('data.other_programmes.create', true);
        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', 'Bearer '.$token)->postJson('/api/external-teaching-sessions', $this->payload($f))->assertCreated();
        ProgramUserAssignment::where('user_id', $f['manager']->id)->update(['is_active' => false]);
        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', 'Bearer '.$token)->getJson('/api/external-teaching-sessions')->assertOk()->assertJsonCount(0, 'data');
        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', 'Bearer '.$token)->postJson('/api/external-teaching-sessions', [...$this->payload($f), 'teaching_date' => '2026-11-03'])->assertForbidden();
    }
    public function test_notifications_reuse_existing_preferences_and_capture_failure_preserves_submission(): void
    {
        $f = $this->fixture(); $id = $this->create($f);
        $this->action($f['manager'], $id, 'submit')->assertOk();
        $this->assertDatabaseHas('notification_events', ['event_key' => 'external_teaching_submitted', 'related_id' => $id]);
        $this->assertDatabaseHas('notification_events', ['event_key' => 'external_teaching_verification_requested', 'related_id' => $id]);
        $settings = app(\App\Notifications\Services\NotificationSettingsService::class);
        \App\Notifications\Models\NotificationSetting::updateOrCreate(['event_key' => '__global__'], ['is_enabled' => true]);
        \App\Notifications\Models\UserNotificationPreference::create(['user_id' => $f['lecturer']->id, 'event_key' => 'other_programmes', 'is_enabled' => false]);
        $this->assertNotNull($settings->problem('external_teaching_verification_requested', $f['lecturer']->id, ['lecturers']));
        $this->action($f['manager'], $id, 'return-to-draft', 1, 'Check mail failure handling')->assertOk();
        $this->mock(\App\Notifications\Services\NotificationService::class, fn ($mock) => $mock->shouldReceive('record')->andThrow(new \RuntimeException('Simulated outbox failure')));
        $this->action($f['manager'], $id, 'submit', 2)->assertOk()->assertJsonPath('data.status', 'submitted');
        $this->assertDatabaseHas('external_teaching_sessions', ['id' => $id, 'status' => 'submitted']);
    }
}
