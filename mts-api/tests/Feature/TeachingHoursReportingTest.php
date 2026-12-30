<?php

namespace Tests\Feature;

use App\Models\{ActivityType, Batch, BatchModule, BatchRepresentative, ClassAttendanceReport, ClassModel, Department, ManualTeachingHour, Module, Phase, Role, Staff, Strand, User};
use App\Support\RolePolicy;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Str;
use Tests\TestCase;

class TeachingHoursReportingTest extends TestCase
{
    use DatabaseTransactions;

    private function account(string $role, ?Staff $staff = null): User
    {
        $role = Role::all()->first(fn ($r) => RolePolicy::idForName($r->name) === RolePolicy::idForName($role));
        return User::create(['username' => 'report-'.Str::uuid(), 'name' => 'Report User', 'password' => 'test-password',
            'role_id' => $role->id, 'staff_id' => $staff?->id, 'is_active' => true]);
    }

    private function fixture(): array
    {
        $this->travelTo(Carbon::parse('2026-11-04 18:00', 'Asia/Colombo'));
        $department = Department::create(['code' => Str::random(8), 'name' => 'Reporting Anatomy', 'is_active' => true]);
        $staff = Staff::create(['first_name' => 'Amina', 'last_name' => 'Report', 'department_id' => $department->id, 'staff_type' => 'permanent', 'is_active' => true]);
        $second = Staff::create(['first_name' => 'Bimal', 'last_name' => 'Report', 'department_id' => $department->id, 'staff_type' => 'permanent', 'is_active' => true]);
        $nonLecturer = Staff::create(['first_name' => 'Technical', 'last_name' => 'Administrator', 'department_id' => $department->id, 'staff_type' => 'permanent', 'is_active' => true]);
        $lecturer = $this->account('Lecturer', $staff);
        $this->account('Lecturer', $second);
        $admin = $this->account('Super Admin');
        $deanStaff = Staff::create(['first_name' => 'Dean', 'last_name' => 'Report', 'staff_type' => 'permanent', 'is_active' => true]);
        $dean = $this->account('Lecturer', $deanStaff);
        app(\App\Services\DeanAssignment::class)->change($admin, $dean->id, null, false);
        $dean->refresh()->syncAccountRoles(\App\Services\DeanAssignment::roleIds());
        $system = $this->account('System Admin');
        $phase = Phase::create(['code' => Str::random(8), 'name' => 'Phase reporting', 'order' => 1, 'is_active' => true]);
        $strand = Strand::create(['code' => Str::random(8), 'name' => 'Strand reporting', 'is_active' => true]);
        $module = Module::create(['code' => Str::random(8), 'name' => 'Reporting module', 'phase_id' => $phase->id, 'strand_id' => $strand->id, 'is_active' => true]);
        $batch = Batch::create(['code' => Str::random(8), 'batch_number' => 990, 'academic_year' => '2026/2027', 'current_year' => 1, 'is_active' => true]);
        $assignment = BatchModule::create(['module_id' => $module->id, 'batch_id' => $batch->id, 'status' => 'published', 'is_active' => true]);
        $activity = ActivityType::create(['code' => Str::random(8), 'name' => 'Reporting lecture', 'requires_lecturer' => true, 'is_active' => true]);
        $repUser = $this->account('Batch Representative');
        $rep = BatchRepresentative::create(['batch_id' => $batch->id, 'user_id' => $repUser->id, 'name' => 'Reporter', 'is_active' => true]);
        $otherRep = $this->assignTestRep($assignment);
        return compact('otherRep', 'staff', 'second', 'nonLecturer', 'lecturer', 'admin', 'dean', 'system', 'department', 'phase', 'strand', 'module', 'batch', 'assignment', 'activity', 'rep', 'repUser');
    }

    private function teachingSession(array $f, string $status = 'published', ?bool $held = true, string $start = '09:00', string $end = '10:30'): ClassModel
    {
        $class = ClassModel::create(['batch_module_id' => $f['assignment']->id, 'activity_type_id' => $f['activity']->id,
            'topic' => '=HYPERLINK("https://example.test","unsafe formula")', 'class_date' => '2026-11-03',
            'start_time' => $start, 'end_time' => $end, 'status' => $status]);
        $class->staff()->attach($f['staff']->id);
        if ($held !== null) {
            foreach ([$f['rep'], $f['otherRep']] as $reporter) {
                ClassAttendanceReport::create(['class_id' => $class->id, 'representative_id' => $reporter->id,
                    'reported_by' => $reporter->user_id, 'was_held' => $held, 'reported_at' => now()]);
            }
        }
        return $class;
    }

    public function test_dean_report_filters_integer_minutes_and_distinct_completed_classes(): void
    {
        $f = $this->fixture();
        $class = $this->teachingSession($f);
        $class->staff()->attach($f['second']->id);
        $this->teachingSession($f, 'cancelled');
        $this->teachingSession($f, 'postponed');
        $this->teachingSession($f, 'published', null);
        $this->teachingSession($f, 'published', false);
        $this->actingAs($f['dean'], 'sanctum');
        $filters = ['view' => 'faculty', 'lecturer_id' => $f['staff']->id, 'department_id' => $f['department']->id,
            'batch_id' => $f['batch']->id, 'phase_id' => $f['phase']->id, 'strand_id' => $f['strand']->id,
            'module_id' => $f['module']->id, 'academic_year' => '2026/2027', 'from' => '2026-11-01', 'to' => '2026-11-04'];
        $this->getJson('/api/lecturer-hours?'.http_build_query($filters))->assertOk()
            ->assertJsonPath('data.summary.held_minutes', 90)->assertJsonPath('data.completed_classes', 1)
            ->assertJsonCount(1, 'data.sessions')->assertJsonPath('data.lecturers.0.department', 'Reporting Anatomy')
            ->assertJsonMissingPath('data.all_lecturers');
        $this->getJson('/api/lecturer-hours?view=faculty&batch_id='.$f['batch']->id)->assertOk()
            ->assertJsonPath('data.summary.held_minutes', 180)->assertJsonPath('data.completed_classes', 1);
        $this->getJson('/api/lecturer-hours?view=faculty&batch_id='.$f['batch']->id.'&academic_year=1990')->assertOk()
            ->assertJsonPath('data.summary.held_minutes', 0);
        $this->getJson('/api/lecturer-hours?from=2026-11-04&to=2026-11-01')->assertUnprocessable();
        $this->getJson('/api/lecturer-hours?to=2026-11-04')->assertOk()->assertJsonPath('data.to', '2026-11-04');
        $this->getJson('/api/lecturer-hours?per_page=1000')->assertUnprocessable();
    }

    public function test_rescheduling_updates_one_credit_and_requires_replacement_to_finish(): void
    {
        $f = $this->fixture();
        $class = $this->teachingSession($f);
        $class->histories()->create(['action' => 'rescheduled', 'old_values' => ['class_date' => '2026-11-01'],
            'new_values' => ['class_date' => '2026-11-03'], 'changed_by' => $f['admin']->id]);
        $this->actingAs($f['dean'], 'sanctum');
        $url = '/api/lecturer-hours?lecturer_id='.$f['staff']->id;
        $this->getJson($url)->assertOk()->assertJsonPath('data.summary.held_minutes', 90);
        $class->update(['class_date' => '2026-11-05']);
        $this->getJson($url)->assertOk()->assertJsonPath('data.summary.held_minutes', 0)->assertJsonPath('data.summary.upcoming_minutes', 90);
        $class->update(['status' => 'postponed']);
        $this->getJson($url)->assertOk()->assertJsonPath('data.summary.held_minutes', 0)->assertJsonPath('data.summary.upcoming_minutes', 0);
    }

    public function test_options_pagination_and_lecturer_scope_do_not_expose_unrelated_staff(): void
    {
        $f = $this->fixture();
        $this->teachingSession($f);
        $this->actingAs($f['dean'], 'sanctum');
        $response = $this->getJson('/api/lecturer-hours/options')->assertOk();
        $ids = array_column($response->json('data.lecturers'), 'id');
        $this->assertContains($f['staff']->id, $ids);
        $this->assertContains($f['second']->id, $ids);
        $this->assertNotContains($f['nonLecturer']->id, $ids);
        $this->getJson('/api/lecturer-hours?view=faculty&per_page=1&sort=name&direction=asc&search=Report')
            ->assertOk()->assertJsonCount(1, 'data.lecturers')->assertJsonPath('data.pagination.per_page', 1);
        $this->actingAs($f['lecturer'], 'sanctum');
        $this->getJson('/api/lecturer-hours/options')->assertOk()->assertJsonCount(1, 'data.lecturers');
        $this->getJson('/api/lecturer-hours?lecturer_id='.$f['second']->id)->assertOk()->assertJsonPath('data.summary.held_minutes', 0);
    }

    public function test_exports_are_real_pdf_and_xlsx_and_share_dashboard_totals_without_formula_injection(): void
    {
        $f = $this->fixture();
        $this->teachingSession($f);
        $this->actingAs($f['dean'], 'sanctum');
        $base = '/api/lecturer-hours/export?report=individual&lecturer_id='.$f['staff']->id.'&format=';
        $response = $this->get($base.'xlsx')->assertOk()->assertHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        $path = $response->baseResponse->getFile()->getPathname();
        try {
            $zip = new \ZipArchive();
            $this->assertTrue($zip->open($path));
            $summary = $zip->getFromName('xl/worksheets/sheet1.xml');
            $details = $zip->getFromName('xl/worksheets/sheet2.xml');
            $this->assertStringContainsString('1.50', $summary);
            $this->assertStringContainsString('Reporting Anatomy', $summary);
            $this->assertStringContainsString('HYPERLINK', $details);
            $this->assertStringNotContainsString('<f>', $details);
            $zip->close();
        } finally { @unlink($path); }
        $response = $this->get($base.'pdf')->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $path = $response->baseResponse->getFile()->getPathname();
        try { $this->assertStringStartsWith('%PDF-', file_get_contents($path)); }
        finally { @unlink($path); }
        $this->getJson('/api/lecturer-hours/export?report=individual&format=xlsx')->assertUnprocessable();
        $this->actingAs($f['lecturer'], 'sanctum');
        $this->getJson($base.'xlsx')->assertForbidden();
    }

    public function test_manual_hours_are_confirmed_completed_super_only_and_read_only_for_dean(): void
    {
        $f = $this->fixture();
        $payload = ['staff_id' => $f['staff']->id, 'programme' => 'DDES', 'topic' => 'DDES practical',
            'class_date' => '2026-11-02', 'start_time' => '10:00', 'end_time' => '11:15', 'confirmed' => true];
        $this->actingAs($f['admin'], 'sanctum');
        $response = $this->postJson('/api/manual-teaching-hours', $payload)->assertCreated()->assertJsonPath('data.minutes', 75);
        $id = $response->json('data.id');
        $this->postJson('/api/manual-teaching-hours', $payload)->assertUnprocessable();
        $this->postJson('/api/manual-teaching-hours', [...$payload, 'class_date' => '2026-11-06'])->assertUnprocessable();
        $this->postJson('/api/manual-teaching-hours', [...$payload, 'class_date' => '2026-11-01', 'confirmed' => false])->assertUnprocessable();
        $this->actingAs($f['dean'], 'sanctum');
        $this->getJson('/api/manual-teaching-hours')->assertOk();
        $this->getJson('/api/lecturer-hours?programme=DDES&lecturer_id='.$f['staff']->id)->assertOk()->assertJsonPath('data.summary.held_minutes', 75);
        $this->postJson('/api/manual-teaching-hours', $payload)->assertForbidden();
        $this->patchJson('/api/manual-teaching-hours/'.$id, ['topic' => 'Denied', 'confirmed' => true])->assertForbidden();
        $this->deleteJson('/api/manual-teaching-hours/'.$id)->assertForbidden();
        $this->actingAs($f['system'], 'sanctum');
        $this->postJson('/api/manual-teaching-hours', $payload)->assertForbidden();
        $this->actingAs($f['admin'], 'sanctum');
        $this->patchJson('/api/manual-teaching-hours/'.$id, ['end_time' => '11:30', 'confirmed' => true])->assertOk()->assertJsonPath('data.minutes', 90);
        $this->deleteJson('/api/manual-teaching-hours/'.$id)->assertOk();
        $this->assertSoftDeleted('manual_teaching_hours', ['id' => $id]);
        $this->postJson('/api/manual-teaching-hours', $payload)->assertCreated();
        $this->teachingSession($f);
        $this->postJson('/api/manual-teaching-hours', [...$payload, 'class_date' => '2026-11-03', 'start_time' => '09:30'])->assertUnprocessable();
    }

    public function test_xlsx_export_includes_sessions_beyond_the_dashboard_window(): void
    {
        $report = ['faculty_name' => 'Faculty of Medicine', 'title' => 'Faculty Teaching Hours Summary',
            'generated_at' => '2026-11-04T18:00:00+05:30', 'from' => '2026-11-01', 'to' => '2026-11-04',
            'timezone' => 'Asia/Colombo', 'applied_filters' => [], 'all_lecturers' => [['name' => 'Report lecturer',
                'department' => 'Anatomy', 'held_classes' => 105, 'held_minutes' => 6300]],
            'completed_classes' => 105, 'summary' => ['held_minutes' => 6300]];
        $sessions = (function () {
            for ($i = 1; $i <= 105; $i++) yield ['state' => 'held', 'lecturer' => 'Report lecturer', 'department' => 'Anatomy',
                'programme' => 'MBBS', 'module' => 'Anatomy module', 'batch' => 35, 'topic' => 'Session '.$i,
                'date' => '2026-11-03', 'start_time' => '09:00', 'end_time' => '10:00', 'minutes' => 60, 'source' => 'timetable'];
        })();
        $path = app(\App\Services\TeachingHoursExport::class)->write($report, $sessions, 'xlsx');
        try {
            $zip = new \ZipArchive();
            $this->assertTrue($zip->open($path));
            $details = $zip->getFromName('xl/worksheets/sheet2.xml');
            $this->assertSame(106, substr_count($details, '<row '));
            $this->assertStringContainsString('Session 105', $details);
            $zip->close();
        } finally { @unlink($path); }
    }
}
