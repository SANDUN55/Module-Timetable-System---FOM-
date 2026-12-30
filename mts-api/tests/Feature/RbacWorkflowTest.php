<?php

namespace Tests\Feature;

use App\Models\{ActivityType, Batch, BatchModule, BatchRepresentative, ClassModel, Module, Role, Staff, User};
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class RbacWorkflowTest extends TestCase
{
    public function test_public_upcoming_lectures_include_live_and_future_published_sessions_only(): void
    {
        $f = $this->fixture();
        $this->travelTo(Carbon::parse('2026-10-12 10:00:00', 'Asia/Colombo'));
        $f['classes'][1]->update(['class_date' => '2026-10-13']);
        $f['classes'][2]->update(['class_date' => '2026-10-13']);
        $f['classes'][3]->update(['class_date' => '2027-01-01']);
        $f['classes'][4]->update(['class_date' => '2026-10-13', 'status' => 'conducted']);
        $fixtureIds = $f['classes']->pluck('id');
        $r = $this->getJson('/api/public/upcoming-classes')->assertOk()->assertJsonPath('timezone', 'Asia/Colombo');
        $actual = collect($r->json('data'))->whereIn('id', $fixtureIds)->pluck('id')->sort()->values()->all();
        $this->assertSame([$f['classes'][0]->id, $f['classes'][1]->id], $actual);
        foreach ($r->json('data') as $class) {
            $this->assertSame('published', $class['status']);
            foreach (['remarks', 'created_by', 'updated_by', 'attendance_reports'] as $key) $this->assertArrayNotHasKey($key, $class);
            foreach ($class['staff'] as $staff) $this->assertArrayNotHasKey('email', $staff);
        }
        $today = collect($this->getJson('/api/public/upcoming-classes?days=1')->assertOk()->json('data'))->pluck('id');
        $this->assertContains($f['classes'][0]->id, $today);
        $this->assertNotContains($f['classes'][1]->id, $today);
        $this->travelTo(Carbon::parse('2026-10-12 11:00:00', 'Asia/Colombo'));
        $this->assertNotContains($f['classes'][0]->id, array_column($this->getJson('/api/public/upcoming-classes')->assertOk()->json('data'), 'id'));
        $f['assigned']->update(['is_active' => false]);
        $this->assertNotContains($f['classes'][1]->id, array_column($this->getJson('/api/public/upcoming-classes')->assertOk()->json('data'), 'id'));
        $this->getJson('/api/public/upcoming-classes?days=0')->assertUnprocessable();
        $this->getJson('/api/public/upcoming-classes?days=91')->assertUnprocessable();
    }

    public function test_lecturer_hours_count_confirmed_duration_once_and_separate_missing_and_conflicting_reports(): void
    {
        $f = $this->fixture();
        $this->travelTo(Carbon::parse('2026-10-12 18:00:00', 'Asia/Colombo'));
        $first = $f['classes'][0];
        $first->update(['end_time' => '10:30']);
        $first->staff()->attach($f['staff'][3]->id);
        $secondRepUser = $this->user('Batch Representative');
        $secondRep = BatchRepresentative::create(['batch_id' => $f['batch']->id, 'user_id' => $secondRepUser->id, 'name' => 'Second reporter', 'is_active' => true]);
        $report = function ($class, bool $held, bool $second = false) use ($f, $secondRep, $secondRepUser) {
            return \App\Models\ClassAttendanceReport::create(['class_id' => $class->id,
                'representative_id' => $second ? $secondRep->id : $f['rep']->id,
                'reported_by' => $second ? $secondRepUser->id : $f['repUser']->id, 'was_held' => $held, 'reported_at' => now()]);
        };
        $report($first, true);
        $report($first, true, true);
        $make = function ($start, $end, $date = '2026-10-12', $status = 'published') use ($f) {
            $class = ClassModel::create(['batch_module_id' => $f['assigned']->id, 'activity_type_id' => $f['activity']->id,
                'topic' => 'Hours test', 'class_date' => $date, 'start_time' => $start, 'end_time' => $end, 'status' => $status]);
            $class->staff()->attach($f['staff'][2]->id);
            return $class;
        };
        $notHeld = $make('11:00', '12:00'); $report($notHeld, false); $report($notHeld, false, true);
        $make('12:00', '13:00');
        $disputed = $make('13:00', '14:00'); $report($disputed, true); $report($disputed, false, true);
        $future = $make('09:00', '10:00', '2026-10-13'); $report($future, true);
        $cancelled = $make('15:00', '16:00', '2026-10-12', 'cancelled'); $report($cancelled, true);
        $this->actingAs($f['lecturer'], 'sanctum');
        $url = '/api/lecturer-hours?period=month';
        $r = $this->getJson($url)->assertOk()->assertJsonPath('data.summary.held_minutes', 90)
            ->assertJsonPath('data.summary.held_classes', 1)->assertJsonPath('data.summary.not_held_minutes', 60)
            ->assertJsonPath('data.summary.pending_minutes', 60)->assertJsonPath('data.summary.disputed_minutes', 60)
            ->assertJsonPath('data.summary.upcoming_minutes', 60)->assertJsonCount(1, 'data.lecturers')->assertJsonCount(5, 'data.sessions');
        $this->assertSame($f['lecturer']->staff_id, $r->json('data.lecturers.0.id'));
        $this->getJson('/api/lecturer-hours?period=quarter&view=overview')->assertOk()
            ->assertJsonPath('data.summary.held_minutes', 90)->assertJsonCount(3, 'data.months')
            ->assertJsonMissingPath('data.sessions')->assertJsonMissingPath('data.lecturers');
        $this->getJson($url.'&lecturer_id='.$f['staff'][3]->id)->assertOk()->assertJsonPath('data.summary.held_minutes', 0)->assertJsonCount(0, 'data.sessions');
        \App\Models\ClassAttendanceReport::where('class_id', $disputed->id)->where('representative_id', $secondRep->id)->update(['was_held' => true]);
        $this->getJson($url)->assertOk()->assertJsonPath('data.summary.held_minutes', 150)->assertJsonPath('data.summary.disputed_minutes', 0);
    }

    public function test_two_distinct_held_confirmations_credit_hours_once(): void
    {
        $f = $this->fixture();
        $this->travelTo(Carbon::parse('2026-10-12 11:00:00', 'Asia/Colombo'));
        $url = '/api/classes/'.$f['classes'][0]->id.'/attendance';
        $this->actingAs($f['repUser'], 'sanctum');
        $this->postJson($url, ['was_held' => true])->assertOk();
        $this->postJson($url, ['was_held' => false])->assertConflict();
        $this->actingAs($f['lecturer'], 'sanctum');
        $this->getJson('/api/lecturer-hours')->assertOk()->assertJsonPath('data.summary.held_minutes', 0)
            ->assertJsonPath('data.summary.pending_minutes', 120);
        foreach ([true, false, false] as $held) {
            $this->actingAs($this->assignTestRep($f['assigned'])->user, 'sanctum');
            $this->postJson($url, ['was_held' => $held])->assertOk();
            $this->actingAs($f['lecturer'], 'sanctum');
            $this->getJson('/api/lecturer-hours')->assertOk()->assertJsonPath('data.summary.held_minutes', 120);
        }
    }

    public function test_hours_summary_is_scoped_to_chair_modules_and_restricted_to_authorized_roles(): void
    {
        $f = $this->fixture();
        $this->travelTo(Carbon::parse('2026-10-12 18:00:00', 'Asia/Colombo'));
        $other = $this->assignTestRep($f['assigned']);
        foreach ([$f['classes'][0], $f['classes'][3]] as $class) {
            \App\Models\ClassAttendanceReport::create(['class_id' => $class->id, 'representative_id' => $other->id,
                'reported_by' => $other->user_id, 'was_held' => true, 'reported_at' => now()]);
            \App\Models\ClassAttendanceReport::create(['class_id' => $class->id, 'representative_id' => $f['rep']->id,
                'reported_by' => $f['repUser']->id, 'was_held' => true, 'reported_at' => now()]);
        }
        $chair = $this->user('Module Chair', $f['staff'][1]);
        $f['assigned']->update(['chair_id' => $f['staff'][1]->id]);
        $this->actingAs($chair, 'sanctum');
        $this->getJson('/api/lecturer-hours')->assertOk()->assertJsonPath('data.summary.held_minutes', 120)
            ->assertJsonCount(1, 'data.modules')->assertJsonPath('data.modules.0.id', $f['assigned']->id);
        $this->actingAs($f['admin'], 'sanctum');
        $r = $this->getJson('/api/lecturer-hours')->assertOk();
        $this->assertGreaterThanOrEqual(240, $r->json('data.summary.held_minutes'));
        $this->getJson('/api/lecturer-hours?period=quarter')->assertOk()->assertJsonCount(3, 'data.months');
        $this->getJson('/api/lecturer-hours?period=invalid')->assertUnprocessable();
        foreach (['manager', 'repUser'] as $role) {
            $this->actingAs($f[$role], 'sanctum');
            $this->getJson('/api/lecturer-hours')->assertForbidden();
        }
    }

    public function test_bulk_publication_rejects_lecturers_and_publishes_all_or_none(): void
    {
        $f = $this->fixture();
        $first = $f['classes'][0];
        $second = $f['classes'][1];
        $third = $f['classes'][2];
        $first->update(['status' => 'draft']);
        $second->update(['status' => 'conducted']);
        $third->update(['status' => 'postponed']);
        $payload = ['class_ids' => [$first->id, $second->id, $third->id]];
        $this->actingAs($f['lecturer'], 'sanctum');
        $this->postJson('/api/classes/bulk-publish', $payload)->assertForbidden();
        $this->actingAs($f['admin'], 'sanctum');
        $this->postJson('/api/classes/bulk-publish', $payload)->assertUnprocessable();
        $this->assertSame('draft', $first->fresh()->status);
        $this->assertSame('postponed', $third->fresh()->status);
        $this->assertSame(0, $first->histories()->count());
        $this->postJson('/api/classes/bulk-publish', ['class_ids' => []])->assertUnprocessable();
        $this->postJson('/api/classes/bulk-publish', ['class_ids' => [$first->id, $first->id]])->assertUnprocessable();
        $second->update(['status' => 'scheduled']);
        $this->postJson('/api/classes/bulk-publish', $payload)->assertOk()->assertJsonCount(3, 'data.published_ids');
        foreach ([$first, $second, $third] as $class) {
            $this->assertSame('published', $class->fresh()->status);
            $this->assertSame($f['admin']->id, $class->fresh()->updated_by);
            $this->assertSame(1, $class->histories()->where('action', 'published')->count());
        }
        $this->postJson('/api/classes/bulk-publish', $payload)->assertUnprocessable();
    }

    public function test_module_chair_can_publish_assigned_tentative_classes(): void
    {
        $f = $this->fixture();
        $chair = $this->user('Module Chair', $f['staff'][1]);
        $f['assigned']->update(['chair_id' => $chair->staff_id]);
        $this->actingAs($chair, 'sanctum');

        foreach (['draft', 'scheduled', 'postponed'] as $index => $status) {
            $class = $f['classes'][$index];
            $class->update(['status' => $status]);
            $this->postJson('/api/classes/'.$class->id.'/publish')->assertOk()
                ->assertJsonPath('data.status', 'published')->assertJsonPath('data.updated_by', $chair->id);
            $this->assertSame('published', $class->fresh()->status);
        }

        $class = $f['classes'][0];
        $this->patchJson('/api/classes/'.$class->id, ['topic' => 'Chair update'])->assertOk()->assertJsonPath('data.topic', 'Chair update');
        $this->deleteJson('/api/classes/'.$class->id)->assertOk();
        $this->assertSoftDeleted('classes', ['id' => $class->id]);
    }

    public function test_module_chair_cannot_publish_outside_their_assignment_or_a_completed_module(): void
    {
        $f = $this->fixture();
        $chair = $this->user('Module Chair', $f['staff'][1]);
        $f['assigned']->update(['chair_id' => $chair->staff_id]);
        $this->actingAs($chair, 'sanctum');

        foreach ([$f['classes'][3], $f['classes'][4]] as $class) {
            $class->update(['status' => 'draft']);
            $this->postJson('/api/classes/'.$class->id.'/publish')->assertForbidden();
            $this->assertSame('draft', $class->fresh()->status);
        }

        $class = $f['classes'][2];
        $f['assigned']->update(['status' => 'completed']);
        $this->postJson('/api/classes/'.$class->id.'/publish')->assertUnprocessable();
        $this->assertSame('draft', $class->fresh()->status);
        $f['assigned']->update(['status' => 'draft']);
        foreach (['published', 'conducted', 'cancelled'] as $status) {
            $class->update(['status' => $status]);
            $this->postJson('/api/classes/'.$class->id.'/publish')->assertUnprocessable();
            $this->assertSame($status, $class->fresh()->status);
        }

        $this->actingAs($this->user('Module Chair'), 'sanctum');
        $this->postJson('/api/classes/'.$class->id.'/publish')->assertForbidden();
    }

    public function test_module_chair_bulk_publication_checks_every_assignment_before_writing(): void
    {
        $f = $this->fixture();
        $chair = $this->user('Module Chair', $f['staff'][1]);
        $f['assigned']->update(['chair_id' => $chair->staff_id]);
        [$first, $second, $third, $other] = $f['classes']->take(4)->all();
        $first->update(['status' => 'draft']);
        $second->update(['status' => 'scheduled']);
        $third->update(['status' => 'postponed']);
        $other->update(['status' => 'draft']);
        $this->actingAs($chair, 'sanctum');
        $mixed = ['class_ids' => [$first->id, $other->id]];

        $this->postJson('/api/classes/bulk-publish', $mixed)->assertForbidden();
        $this->assertSame('draft', $first->fresh()->status);
        $this->assertSame(0, $first->histories()->count());
        $f['unassigned']->update(['chair_id' => $chair->staff_id, 'status' => 'completed']);
        $this->postJson('/api/classes/bulk-publish', $mixed)->assertUnprocessable();
        $this->assertSame('draft', $first->fresh()->status);
        $this->assertSame(0, $first->histories()->count());
        $f['unassigned']->update(['status' => 'draft']);
        $other->update(['status' => 'conducted']);
        $this->postJson('/api/classes/bulk-publish', $mixed)->assertUnprocessable();
        $this->assertSame('draft', $first->fresh()->status);
        $this->assertSame(0, $first->histories()->count());

        $this->postJson('/api/classes/bulk-publish', ['class_ids' => [$first->id, $second->id, $third->id]])
            ->assertOk()->assertJsonCount(3, 'data.published_ids');
        foreach ([$first, $second, $third] as $class) {
            $this->assertSame('published', $class->fresh()->status);
            $this->assertSame($chair->id, $class->fresh()->updated_by);
            $this->assertSame(1, $class->histories()->where('action', 'published')->where('changed_by', $chair->id)->count());
        }
    }

    public function test_module_chair_publication_requires_the_chair_role_to_be_active(): void
    {
        $f = $this->fixture();
        $chair = $this->user('Module Chair', $f['staff'][1]);
        $roles = Role::whereIn('name', ['Module Chair', 'Lecturer', 'Timetable Manager'])->pluck('id', 'name');
        $chair->syncAccountRoles($roles->values()->all());
        $f['assigned']->update(['chair_id' => $chair->staff_id]);
        $class = $f['classes'][2];
        foreach (['Lecturer', 'Timetable Manager'] as $role) {
            $actor = $chair->fresh()->withAccessToken(new \Laravel\Sanctum\PersonalAccessToken(['abilities' => ['active-role:'.$roles[$role]]]));
            $this->actingAs($actor, 'sanctum');
            $this->postJson('/api/classes/'.$class->id.'/publish')->assertForbidden();
            $this->postJson('/api/classes/bulk-publish', ['class_ids' => [$class->id]])->assertForbidden();
            $this->assertSame('draft', $class->fresh()->status);
        }

        $actor = $chair->fresh()->withAccessToken(new \Laravel\Sanctum\PersonalAccessToken(['abilities' => ['active-role:'.$roles['Module Chair']]]));
        $this->actingAs($actor, 'sanctum');
        $this->postJson('/api/classes/'.$class->id.'/publish')->assertOk()->assertJsonPath('data.status', 'published');
    }

    public function test_lecturer_notifications_show_only_their_results_and_late_decisions_are_unread(): void
    {
        $f = $this->fixture();
        $make = fn ($status, $user) => \App\Models\ClassRescheduleRequest::create([
            'class_id' => $f['classes'][0]->id, 'requested_by' => $user->id,
            'original' => [], 'proposed' => [], 'reason' => 'Results test', 'status' => $status]);
        $late = $make('pending', $f['lecturer']);
        $approved = $make('approved', $f['lecturer']);
        $rejected = $make('rejected', $f['lecturer']);
        $expired = $make('expired', $f['lecturer']);
        $private = $make('approved', $f['admin']);
        $this->actingAs($f['lecturer'], 'sanctum');
        $url = '/api/reschedule-request-notifications';
        $result = $this->getJson($url)->assertOk()->assertJsonPath('data.unread_count', 3)->assertJsonPath('data.count', 3);
        $ids = array_column($result->json('data.requests'), 'id');
        $this->assertNotContains($private->id, $ids);
        $this->assertNotContains($late->id, $ids);
        $this->postJson($url.'/read', ['request_ids' => [$approved->id, $rejected->id, $expired->id, $private->id, $late->id]])->assertOk();
        $this->getJson($url)->assertOk()->assertJsonPath('data.unread_count', 0)->assertJsonPath('data.count', 3);
        $this->assertDatabaseMissing('user_preferences', ['user_id' => $f['lecturer']->id, 'key' => 'reschedule_result_read:'.$private->id]);
        $late->update(['status' => 'approved']);
        $this->getJson($url)->assertOk()->assertJsonPath('data.unread_count', 1);
        $this->actingAs($f['manager'], 'sanctum');
        $this->getJson($url)->assertForbidden();
    }

    public function test_passed_requests_expire_at_the_exact_timetable_time_and_leave_notification_counts(): void
    {
        $f = $this->fixture();
        config(['timetable.timezone' => 'Asia/Colombo']);
        $this->travelTo(Carbon::parse('2027-06-10 08:59:59', 'Asia/Colombo'));
        $make = function ($original, $proposed, $status = 'pending') use ($f) {
            return \App\Models\ClassRescheduleRequest::create(['class_id' => $f['classes'][0]->id,
                'requested_by' => $f['lecturer']->id,
                'original' => ['class_date' => '2027-06-10', 'start_time' => $original],
                'proposed' => ['class_date' => '2027-06-10', 'start_time' => $proposed],
                'reason' => 'Expiry test', 'status' => $status]);
        };
        $boundary = $make('09:00', '10:00');
        $passedProposal = $make('12:00', '08:30');
        $future = $make('12:00', '13:00');
        $approved = $make('08:00', '08:30', 'approved');
        $chair = $this->user('Module Chair', $f['staff'][1]);
        $f['assigned']->update(['chair_id' => $chair->staff_id]);
        $this->actingAs($chair, 'sanctum');
        $this->getJson('/api/reschedule-request-notifications')->assertOk();
        $this->assertSame('expired', $passedProposal->fresh()->status);
        $this->assertSame('pending', $boundary->fresh()->status);
        $this->travelTo(Carbon::parse('2027-06-10 09:00:00', 'Asia/Colombo'));
        $this->getJson('/api/reschedule-requests')->assertOk();
        $this->assertSame('expired', $boundary->fresh()->status);
        $this->assertSame('pending', $future->fresh()->status);
        $this->assertSame('approved', $approved->fresh()->status);
        $ids = array_column($this->getJson('/api/reschedule-request-notifications')->assertOk()->json('data.requests'), 'id');
        $this->assertNotContains($boundary->id, $ids);
        $this->assertNotContains($passedProposal->id, $ids);
        $this->postJson('/api/reschedule-requests/'.$boundary->id.'/review', ['decision' => 'approved'])->assertUnprocessable();
        $this->assertDatabaseHas('class_reschedule_requests', ['id' => $boundary->id, 'status' => 'expired']);
        $this->artisan('requests:expire')->expectsOutput('Expired 0 reschedule requests.')->assertSuccessful();
    }

    public function test_viewing_notifications_marks_them_read_per_chair_without_reviewing_requests(): void
    {
        $f = $this->fixture();
        $chair = $this->user('Module Chair', $f['staff'][1]);
        $f['assigned']->update(['chair_id' => $chair->staff_id]);
        $this->actingAs($chair, 'sanctum');
        $record = \App\Models\ClassRescheduleRequest::create(['class_id' => $f['classes'][0]->id,
            'requested_by' => $f['lecturer']->id, 'original' => [], 'proposed' => [], 'reason' => 'Notification test']);
        $url = '/api/reschedule-request-notifications';
        $initial = $this->getJson($url)->assertOk();
        $count = $initial->json('data.count');
        $this->assertGreaterThan(0, $initial->json('data.unread_count'));
        $this->postJson($url.'/read', ['through_id' => $initial->json('data.latest_id')])->assertOk();
        $this->getJson($url)->assertOk()->assertJsonPath('data.unread_count', 0)->assertJsonPath('data.count', $count);
        $this->assertSame('pending', $record->fresh()->status);
        $other = $this->user('Module Chair', $f['staff'][3]);
        $f['assigned']->update(['chair_id' => $other->staff_id]);
        $this->actingAs($other, 'sanctum');
        $this->assertGreaterThan(0, $this->getJson($url)->assertOk()->json('data.unread_count'));
        $f['assigned']->update(['chair_id' => $chair->staff_id]);
        $this->actingAs($chair, 'sanctum');
        $next = $record->replicate();
        $next->save();
        $this->getJson($url)->assertOk()->assertJsonPath('data.unread_count', 1);
        $this->postJson($url.'/read', ['through_id' => 0])->assertOk();
        $this->getJson($url)->assertOk()->assertJsonPath('data.unread_count', 1);
        $this->actingAs($f['lecturer'], 'sanctum');
        $this->postJson($url.'/read', ['through_id' => $next->id])->assertUnprocessable();
    }

    public function test_only_current_module_chair_gets_requests_and_can_review(): void
    {
        $f = $this->fixture();
        $chair = $this->user('Module Chair', $f['staff'][1]);
        $other = $this->user('Module Chair', $f['staff'][3]);
        $f['assigned']->update(['chair_id' => $chair->staff_id]);
        $class = $f['classes'][0];
        $class->update(['class_date' => '2098-06-10']);
        $payload = ['class_date' => '2098-06-11', 'start_time' => '14:00', 'end_time' => '15:00',
            'venue' => 'Request room', 'reason' => 'Scheduling conflict'];
        $url = '/api/reschedule-requests';
        $bell = '/api/reschedule-request-notifications';
        $this->actingAs($f['lecturer'], 'sanctum');
        $id = $this->postJson('/api/classes/'.$class->id.'/reschedule-requests', $payload)->assertCreated()->json('data.id');
        $review = $url.'/'.$id.'/review';

        $this->actingAs($chair, 'sanctum');
        $this->getJson($url)->assertOk()->assertJsonPath('data.0.id', $id);
        $this->getJson($bell)->assertOk()->assertJsonPath('data.unread_count', 1)->assertJsonPath('data.requests.0.id', $id);
        $this->postJson($bell.'/read', ['through_id' => $id])->assertOk();
        $this->getJson($bell)->assertJsonPath('data.unread_count', 0);

        $this->actingAs($other, 'sanctum');
        $this->getJson($url)->assertOk()->assertJsonCount(0, 'data');
        $this->getJson($bell)->assertOk()->assertJsonPath('data.count', 0);
        $this->postJson($review, ['decision' => 'approved'])->assertForbidden();
        $this->postJson($review, ['decision' => 'rejected', 'review_note' => 'Wrong module'])->assertForbidden();

        foreach ([$f['admin'], $this->user('Super Admin')] as $admin) {
            $this->actingAs($admin, 'sanctum');
            $this->getJson($url)->assertForbidden();
            $this->getJson($bell)->assertForbidden();
            $this->postJson($bell.'/read', ['through_id' => $id])->assertForbidden();
            $this->postJson($review, ['decision' => 'approved'])->assertForbidden();
            $this->postJson($review, ['decision' => 'rejected', 'review_note' => 'Override'])->assertForbidden();
        }
        $this->assertDatabaseHas('class_reschedule_requests', ['id' => $id, 'status' => 'pending']);
        $f['assigned']->update(['chair_id' => $other->staff_id]);
        $this->actingAs($chair, 'sanctum');
        $this->postJson($review, ['decision' => 'approved'])->assertForbidden();
        $this->actingAs($other, 'sanctum');
        $this->getJson($bell)->assertJsonPath('data.unread_count', 1);
        $this->postJson($review, ['decision' => 'approved'])->assertOk();
        $this->assertDatabaseHas('class_reschedule_requests', ['id' => $id, 'reviewed_by' => $other->id, 'status' => 'approved']);

        $this->actingAs($f['lecturer'], 'sanctum');
        $this->getJson($bell)->assertJsonPath('data.requests.0.status', 'approved');
        $payload['class_date'] = '2098-06-12';
        $id = $this->postJson('/api/classes/'.$class->id.'/reschedule-requests', $payload)->assertCreated()->json('data.id');
        $this->actingAs($other, 'sanctum');
        $this->postJson($url.'/'.$id.'/review', ['decision' => 'rejected', 'review_note' => 'Scheduling conflict'])->assertOk();
        $this->assertDatabaseHas('class_reschedule_requests', ['id' => $id, 'reviewed_by' => $other->id]);
    }

    public function test_chair_cannot_review_their_own_lecturer_request(): void
    {
        $f = $this->fixture();
        $user = $f['lecturer'];
        $chair = Role::firstOrCreate(['name' => 'Module Chair']);
        $user->syncAccountRoles([$user->role_id, $chair->id]);
        $f['assigned']->update(['chair_id' => $user->staff_id]);
        $record = \App\Models\ClassRescheduleRequest::create(['class_id' => $f['classes'][0]->id,
            'requested_by' => $user->id, 'original' => [], 'proposed' => [], 'reason' => 'Conflict']);
        $actor = $user->fresh()->withAccessToken(new \Laravel\Sanctum\PersonalAccessToken(['abilities' => ['active-role:'.$chair->id]]));
        $this->actingAs($actor, 'sanctum');
        $this->getJson('/api/reschedule-requests')->assertOk()->assertJsonCount(0, 'data');
        $this->postJson('/api/reschedule-requests/'.$record->id.'/review', ['decision' => 'approved'])->assertForbidden();
    }

    public function test_lecturer_rescheduling_requires_chair_approval_and_preserves_the_published_timetable(): void
    {
        $f = $this->fixture();
        $class = $f['classes'][0];
        $class->update(['class_date' => '2098-06-10']);
        $payload = ['class_date' => '2098-06-11', 'start_time' => '14:00', 'end_time' => '15:00', 'venue' => 'Request room', 'reason' => 'Unavailable at the original time'];
        $this->actingAs($f['lecturer'], 'sanctum');
        $this->postJson('/api/classes/'.$f['classes'][1]->id.'/reschedule-requests', $payload)->assertForbidden();
        $url = '/api/classes/'.$class->id.'/reschedule-requests';
        $record = $this->postJson($url, $payload)->assertCreated()->json('data.id');
        $this->getJson('/api/reschedule-request-notifications')->assertOk()->assertJsonPath('data.count', 0);
        $this->assertSame('2098-06-10', $class->fresh()->class_date->format('Y-m-d'));
        $this->postJson($url, $payload)->assertUnprocessable();
        $review = '/api/reschedule-requests/'.$record.'/review';
        $this->postJson($review, ['decision' => 'approved'])->assertForbidden();
        $chair = $this->user('Module Chair', $f['staff'][1]);
        $f['assigned']->update(['chair_id' => $chair->staff_id]);
        $this->actingAs($chair, 'sanctum');
        $notifications = $this->getJson('/api/reschedule-request-notifications')->assertOk();
        $pendingCount = $notifications->json('data.count');
        $this->assertContains($record, array_column($notifications->json('data.requests'), 'id'));
        $this->assertLessThanOrEqual(5, count($notifications->json('data.requests')));
        $this->postJson($review, ['decision' => 'rejected'])->assertUnprocessable();
        $f['classes'][1]->update(['class_date' => '2098-06-11', 'start_time' => '14:30', 'end_time' => '16:00']);
        $this->postJson($review, ['decision' => 'approved'])->assertUnprocessable();
        $f['classes'][1]->update(['class_date' => '2098-06-12']);
        $this->postJson($review, ['decision' => 'approved'])->assertOk();
        $this->getJson('/api/reschedule-request-notifications')->assertOk()->assertJsonPath('data.count', $pendingCount - 1);
        $this->assertSame('2098-06-11', $class->fresh()->class_date->format('Y-m-d'));
        $this->assertSame('published', $class->fresh()->status);
        $this->assertSame(1, $class->histories()->count());
        $this->postJson($review, ['decision' => 'approved'])->assertUnprocessable();
    }

    public function test_calendar_moves_require_empty_slots_and_keep_publication_status(): void
    {
        $f = $this->fixture();
        $this->actingAs($f['admin'], 'sanctum');
        $class = $f['classes'][0];
        $f['classes'][1]->update(['class_date' => '2098-06-10', 'start_time' => '10:00', 'end_time' => '12:00']);
        $payload = ['class_date' => '2098-06-10', 'start_time' => '11:00', 'end_time' => '13:00',
            'calendar_move' => true, 'calendar_scope_id' => $f['assigned']->id];
        $url = '/api/classes/' . $class->id . '/reschedule';
        $this->postJson($url, $payload)->assertUnprocessable();
        $this->assertSame('2026-10-12', $class->fresh()->class_date->format('Y-m-d'));
        $this->assertSame(0, $class->histories()->count());
        $payload['start_time'] = '12:00';
        $payload['end_time'] = '14:00';
        $this->postJson($url, $payload)->assertOk()->assertJsonPath('data.status', 'published');
        $this->assertSame('2098-06-10', $class->fresh()->class_date->format('Y-m-d'));
        $this->assertSame(1, $class->histories()->count());
        $this->postJson($url, $payload)->assertOk();
        $payload['calendar_scope_id'] = $f['unassigned']->id;
        $this->postJson($url, $payload)->assertUnprocessable();
        $payload['calendar_scope_id'] = $f['assigned']->id;
        foreach (['manager', 'lecturer', 'repUser'] as $role) {
            $this->actingAs($f[$role], 'sanctum');
            $this->postJson($url, $payload)->assertForbidden();
        }
        $this->actingAs($f['admin'], 'sanctum');
        $class->update(['status' => 'conducted']);
        $this->postJson($url, $payload)->assertUnprocessable();
    }

    public function test_lecturer_can_request_an_assigned_draft_and_approval_preserves_its_draft_status(): void
    {
        $f = $this->fixture();
        $class = $f['classes'][2];
        $class->update(['class_date' => '2098-06-10']);
        $unassigned = $f['classes'][1];
        $unassigned->update(['class_date' => '2098-06-10', 'status' => 'draft']);
        $payload = ['class_date' => '2098-06-11', 'start_time' => '14:00', 'end_time' => '15:00',
            'venue' => '', 'reason' => 'Please move my draft class.'];
        $url = '/api/classes/'.$class->id.'/reschedule-requests';

        $this->actingAs($f['lecturer'], 'sanctum');
        $this->getJson('/api/classes?status=draft')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $class->id);
        $this->getJson('/api/classes/'.$class->id)->assertOk();
        $this->getJson('/api/classes/'.$unassigned->id)->assertForbidden();
        $this->postJson('/api/classes/'.$unassigned->id.'/reschedule-requests', $payload)->assertForbidden();
        $requestId = $this->postJson($url, $payload)->assertCreated()->assertJsonPath('data.status', 'pending')->json('data.id');
        $this->postJson($url, $payload)->assertUnprocessable();
        $this->assertSame('2098-06-10', $class->fresh()->class_date->format('Y-m-d'));
        $this->assertSame('draft', $class->fresh()->status);
        $this->assertSame(0, $class->histories()->count());
        $review = '/api/reschedule-requests/'.$requestId.'/review';
        $this->postJson($review, ['decision' => 'approved'])->assertForbidden();
        $this->patchJson('/api/classes/'.$class->id, ['topic' => 'Unauthorized edit'])->assertForbidden();
        $this->deleteJson('/api/classes/'.$class->id)->assertForbidden();
        $this->postJson('/api/classes/'.$class->id.'/publish')->assertForbidden();

        $this->actingAs($f['repUser'], 'sanctum');
        $this->getJson('/api/classes?status=draft')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/classes/'.$class->id)->assertForbidden();
        $publicIds = array_column($this->getJson('/api/public/classes?batch_module_id='.$f['assigned']->id)->assertOk()->json('data'), 'id');
        $this->assertNotContains($class->id, $publicIds);
        $this->assertNotContains($unassigned->id, $publicIds);

        $chair = $this->user('Module Chair', $f['staff'][1]);
        $f['assigned']->update(['chair_id' => $chair->staff_id]);
        $this->actingAs($chair, 'sanctum');
        $this->postJson($review, ['decision' => 'approved'])->assertOk();
        $this->assertSame('2098-06-11', $class->fresh()->class_date->format('Y-m-d'));
        $this->assertSame('draft', $class->fresh()->status);
        $this->assertSame(1, $class->histories()->count());
        $this->assertDatabaseHas('class_reschedule_requests', ['id' => $requestId, 'status' => 'approved', 'reviewed_by' => $chair->id]);
        $publicIds = array_column($this->getJson('/api/public/classes?batch_module_id='.$f['assigned']->id)->assertOk()->json('data'), 'id');
        $this->assertNotContains($class->id, $publicIds);
    }

    public function test_draft_requests_keep_time_module_and_assignment_restrictions(): void
    {
        $f = $this->fixture();
        $class = $f['classes'][2];
        $class->update(['class_date' => '2098-06-10']);
        $payload = ['class_date' => '2098-06-11', 'start_time' => '14:00', 'end_time' => '15:00', 'venue' => '', 'reason' => 'Draft request eligibility'];
        $url = '/api/classes/'.$class->id.'/reschedule-requests';
        $this->actingAs($f['lecturer'], 'sanctum');
        foreach (['conducted', 'cancelled', 'postponed'] as $status) {
            $class->update(['status' => $status]);
            $this->postJson($url, $payload)->assertUnprocessable();
        }
        $class->update(['status' => 'draft', 'class_date' => '2000-01-01']);
        $this->postJson($url, $payload)->assertUnprocessable();
        $class->update(['class_date' => '2098-06-10']);
        $f['assigned']->update(['status' => 'completed']);
        $this->postJson($url, $payload)->assertUnprocessable();
        $this->assertDatabaseMissing('class_reschedule_requests', ['class_id' => $class->id]);

        $f['assigned']->update(['status' => 'draft']);
        $requestId = $this->postJson($url, $payload)->assertCreated()->json('data.id');
        $class->staff()->sync([$f['staff'][3]->id]);
        $chair = $this->user('Module Chair', $f['staff'][1]);
        $f['assigned']->update(['chair_id' => $chair->staff_id]);
        $this->actingAs($chair, 'sanctum');
        $this->postJson('/api/reschedule-requests/'.$requestId.'/review', ['decision' => 'approved'])->assertUnprocessable();
        $this->assertDatabaseHas('class_reschedule_requests', ['id' => $requestId, 'status' => 'pending']);
        $this->assertSame('draft', $class->fresh()->status);
        $this->assertSame('2098-06-10', $class->fresh()->class_date->format('Y-m-d'));
    }

    protected function setUp(): void
    {
        parent::setUp();
        DB::beginTransaction();
        $this->travelTo(Carbon::parse('2026-10-11 12:00:00', 'Asia/Colombo'));
    }

    protected function tearDown(): void
    {
        $this->travelBack();
        DB::rollBack();
        parent::tearDown();
    }

    private function user(string $role, ?Staff $staff = null): User
    {
        return User::create([
            'username' => 'workflow-' . Str::uuid(), 'name' => 'Workflow Test',
            'password' => 'test-password', 'role_id' => Role::firstOrCreate(['name' => $role])->id,
            'staff_id' => $staff?->id, 'is_active' => true,
        ]);
    }

    private function fixture(): array
    {
        $staff = collect(range(1, 4))->map(fn ($index) => Staff::create([
            'first_name' => 'Workflow', 'last_name' => "Staff{$index}", 'staff_type' => 'permanent',
            'email' => 'private-' . Str::uuid() . '@example.test', 'is_active' => true,
        ]));
        $admin = $this->user('System Admin');
        $manager = $this->user('Timetable Manager', $staff[0]);
        $lecturer = $this->user('Lecturer', $staff[2]);
        $repUser = $this->user('Batch Representative');
        $batch = Batch::create(['code' => 'WB' . Str::random(8), 'batch_number' => 290, 'academic_year' => '2026', 'current_year' => 1, 'is_active' => true]);
        $otherBatch = Batch::create(['code' => 'WB' . Str::random(8), 'batch_number' => 291, 'academic_year' => '2026', 'current_year' => 1, 'is_active' => true]);
        $modules = collect(range(1, 3))->map(fn ($index) => Module::create(['code' => 'WM' . Str::random(8), 'name' => "Workflow Module{$index}", 'is_active' => true]));
        $assigned = BatchModule::create(['batch_id' => $batch->id, 'module_id' => $modules[0]->id, 'co_chair_id' => $staff[0]->id, 'status' => 'draft', 'is_active' => true]);
        $unassigned = BatchModule::create(['batch_id' => $batch->id, 'module_id' => $modules[1]->id, 'co_chair_id' => $staff[1]->id, 'status' => 'draft', 'is_active' => true]);
        $otherBatchModule = BatchModule::create(['batch_id' => $otherBatch->id, 'module_id' => $modules[2]->id, 'co_chair_id' => $staff[1]->id, 'status' => 'draft', 'is_active' => true]);
        $rep = BatchRepresentative::create(['batch_id' => $batch->id, 'user_id' => $repUser->id, 'name' => 'Workflow Representative', 'student_id' => 'WS-' . Str::random(8), 'email' => 'private-rep@example.test', 'is_active' => true]);
        $assigned->representatives()->attach($rep->id);
        $activity = ActivityType::create(['code' => 'WA' . Str::random(8), 'name' => 'Workflow Lecture', 'requires_lecturer' => true, 'is_active' => true]);
        $classes = collect([
            [$assigned, $staff[2], 'published'],
            [$assigned, $staff[3], 'published'],
            [$assigned, $staff[2], 'draft'],
            [$unassigned, $staff[3], 'published'],
            [$otherBatchModule, $staff[3], 'published'],
        ])->map(function ($values, $index) use ($activity, $admin) {
            [$module, $person, $status] = $values;
            $class = ClassModel::create([
                'batch_module_id' => $module->id, 'activity_type_id' => $activity->id,
                'topic' => "Workflow Class{$index}", 'class_date' => '2026-10-12',
                'start_time' => '09:00', 'end_time' => '11:00', 'status' => $status,
                'remarks' => 'Private scheduling note', 'created_by' => $admin->id,
            ]);
            $class->staff()->attach($person->id);
            return $class;
        });

        return compact('admin', 'manager', 'lecturer', 'repUser', 'batch', 'otherBatch', 'modules', 'assigned', 'unassigned', 'otherBatchModule', 'rep', 'staff', 'activity', 'classes');
    }

    public function test_class_and_module_access_is_scoped_at_list_show_and_filter_endpoints(): void
    {
        $f = $this->fixture();
        foreach ([[$f['manager'], [0, 1, 2]], [$f['lecturer'], [0, 2]], [$f['repUser'], [0, 1]]] as [$user, $allowed]) {
            $this->actingAs($user, 'sanctum');
            $expected = collect($allowed)->map(fn ($index) => $f['classes'][$index]->id)->sort()->values()->all();
            $actual = collect($this->getJson('/api/classes')->assertOk()->json('data'))->pluck('id')->sort()->values()->all();
            $this->assertSame($expected, $actual);
            foreach ($f['classes'] as $index => $class) {
                $response = $this->getJson('/api/classes/' . $class->id);
                in_array($index, $allowed, true) ? $response->assertOk() : $response->assertForbidden();
            }
            $this->getJson('/api/classes?batch_module_id=' . $f['unassigned']->id)->assertOk()->assertJsonCount(0, 'data');
            $this->getJson('/api/batch-modules')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $f['assigned']->id);
            $this->getJson('/api/batch-modules/' . $f['unassigned']->id)->assertForbidden();
            $this->getJson('/api/batches')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $f['batch']->id);
            $this->getJson('/api/batches/' . $f['otherBatch']->id)->assertForbidden();
            $this->getJson('/api/batches/' . $f['batch']->id)->assertOk()->assertJsonCount(1, 'data.modules')->assertJsonPath('data.modules.0.id', $f['modules'][0]->id);
            $this->getJson('/api/modules')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $f['modules'][0]->id);
        }
        $this->actingAs($f['admin'], 'sanctum');
        $adminIds = collect($this->getJson('/api/classes')->assertOk()->json('data'))->pluck('id')->all();
        foreach ($f['classes'] as $class) $this->assertContains($class->id, $adminIds);
    }

    public function test_active_manager_role_does_not_include_lecturer_assignments(): void
    {
        $f = $this->fixture();
        $user = $f['lecturer'];
        $f['unassigned']->update(['co_chair_id' => $user->staff_id]);
        $user->syncAccountRoles([Role::where('name', 'Lecturer')->value('id'), Role::where('name', 'Timetable Manager')->value('id')]);
        $actor = $user->fresh()->withAccessToken(new \Laravel\Sanctum\PersonalAccessToken(['abilities' => ['active-role:'.Role::where('name', 'Timetable Manager')->value('id')]]));
        $this->actingAs($actor, 'sanctum');
        $ids = collect($this->getJson('/api/classes')->assertOk()->json('data'))->pluck('id')->sort()->values()->all();
        $this->assertSame(collect([3])->map(fn ($index) => $f['classes'][$index]->id)->sort()->values()->all(), $ids);
        $this->getJson('/api/classes/' . $f['classes'][4]->id)->assertForbidden();
        $this->getJson('/api/batch-modules')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/classes?batch_module_id=' . $f['otherBatchModule']->id)->assertOk()->assertJsonCount(0, 'data');
        $this->assignTestReps($f['unassigned']);
        $this->postJson('/api/classes', ['batch_module_id' => $f['unassigned']->id, 'activity_type_id' => $f['activity']->id,
            'topic' => 'Managed class', 'class_date' => '2026-10-20', 'start_time' => '09:00', 'end_time' => '10:00'])->assertCreated();
        $this->postJson('/api/classes', ['batch_module_id' => $f['assigned']->id, 'activity_type_id' => $f['activity']->id, 'topic' => 'Unassigned class'])->assertForbidden();
    }

    public function test_manager_can_manage_assigned_classes_but_cannot_publish_or_perform_other_admin_actions(): void
    {
        $f = $this->fixture();
        $this->actingAs($f['manager'], 'sanctum');
        $payload = [
            'batch_module_id' => $f['assigned']->id, 'activity_type_id' => $f['activity']->id,
            'topic' => 'Manager teaching session',
            'class_date' => '2026-10-13', 'start_time' => '09:00', 'end_time' => '10:00',
            'staff_ids' => [$f['staff'][2]->id], 'status' => 'published',
        ];
        $this->postJson('/api/classes', $payload)->assertUnprocessable();
        $this->assignTestRep($f['assigned']);
        $this->postJson('/api/classes', $payload)->assertCreated()->assertJsonPath('data.status', 'draft')->assertJsonPath('data.created_by', $f['manager']->id);
        $this->postJson('/api/classes', [...$payload, 'batch_module_id' => $f['unassigned']->id])->assertForbidden();
        $url = '/api/classes/' . $f['classes'][0]->id;
        $this->patchJson($url, ['topic' => 'Manager update'])->assertOk()->assertJsonPath('data.topic', 'Manager update');
        foreach (['publish', 'reschedule', 'confirm'] as $action) {
            $this->postJson($url . '/' . $action, [])->assertForbidden();
        }
        $this->postJson($url . '/cancel', [])->assertForbidden();
        $this->postJson($url . '/postpone')->assertOk()->assertJsonPath('data.status', 'postponed');
        $this->deleteJson($url)->assertOk();
        $this->assertSoftDeleted('classes', ['id' => $f['classes'][0]->id]);
    }

    public function test_chair_and_both_timetable_managers_can_edit_their_batch_module_classes(): void
    {
        $f = $this->fixture();
        $chair = $this->user('Module Chair', $f['staff'][1]);
        $secondManager = $this->user('Timetable Manager', $f['staff'][3]);
        $f['assigned']->update(['chair_id' => $chair->staff_id, 'second_manager_id' => $secondManager->staff_id]);
        $class = $f['classes'][2];

        foreach ([$chair, $f['manager'], $secondManager] as $actor) {
            $this->actingAs($actor, 'sanctum');
            $this->getJson('/api/activity-types')->assertOk();
            $this->getJson('/api/activity-types/'.$f['activity']->id)->assertOk();
            $this->getJson('/api/staff-options?lecturers_only=1')->assertOk();
            foreach (['draft', 'scheduled', 'published', 'postponed'] as $status) {
                $class->update(['status' => $status]);
                $this->putJson('/api/classes/'.$class->id, [
                    'topic' => 'Updated by '.$actor->id, 'group_name' => 'Group A',
                    'activity_type_id' => $f['activity']->id, 'class_date' => '2098-06-10',
                    'start_time' => '09:00', 'end_time' => '10:00', 'staff_ids' => [$f['staff'][2]->id],
                    'batch_module_id' => $f['unassigned']->id, 'status' => 'conducted',
                ])->assertOk()->assertJsonPath('data.topic', 'Updated by '.$actor->id)
                    ->assertJsonPath('data.status', $status)->assertJsonPath('data.batch_module_id', $f['assigned']->id)
                    ->assertJsonPath('data.updated_by', $actor->id)->assertJsonCount(1, 'data.staff');
            }
            $this->postJson('/api/classes/'.$class->id.'/cancel')->assertForbidden();
        }
    }

    public function test_class_editing_rejects_other_modules_and_read_only_roles(): void
    {
        $f = $this->fixture();
        $chair = $this->user('Module Chair', $f['staff'][1]);
        $f['assigned']->update(['chair_id' => $chair->staff_id]);
        foreach ([$chair, $f['manager']] as $actor) {
            $this->actingAs($actor, 'sanctum');
            foreach ([$f['classes'][3], $f['classes'][4]] as $class) {
                $this->putJson('/api/classes/'.$class->id, ['topic' => 'Denied'])->assertForbidden();
                $this->patchJson('/api/classes/'.$class->id, ['topic' => 'Denied'])->assertForbidden();
                $this->assertNotSame('Denied', $class->fresh()->topic);
            }
        }
        foreach ([$f['lecturer'], $f['repUser'], $this->user('Module Chair'), $this->user('Timetable Manager')] as $actor) {
            $this->actingAs($actor, 'sanctum');
            $this->patchJson('/api/classes/'.$f['classes'][2]->id, ['topic' => 'Denied'])->assertForbidden();
        }
    }

    public function test_class_editing_keeps_finished_classes_and_completed_modules_locked(): void
    {
        $f = $this->fixture();
        $chair = $this->user('Module Chair', $f['staff'][1]);
        $f['assigned']->update(['chair_id' => $chair->staff_id]);
        $class = $f['classes'][2];
        foreach ([$chair, $f['manager']] as $actor) {
            $this->actingAs($actor, 'sanctum');
            foreach (['conducted', 'cancelled'] as $status) {
                $class->update(['status' => $status]);
                $this->patchJson('/api/classes/'.$class->id, ['topic' => 'Denied'])->assertUnprocessable();
                $this->assertNotSame('Denied', $class->fresh()->topic);
            }
            $class->update(['status' => 'draft']);
            $f['assigned']->update(['status' => 'completed']);
            $this->patchJson('/api/classes/'.$class->id, ['topic' => 'Denied'])->assertUnprocessable();
            $this->assertNotSame('Denied', $class->fresh()->topic);
            $f['assigned']->update(['status' => 'draft']);
        }
    }

    public function test_class_editing_uses_only_the_active_roles_assignment_scope(): void
    {
        $f = $this->fixture();
        $user = $f['lecturer'];
        $roles = Role::whereIn('name', ['Module Chair', 'Lecturer', 'Timetable Manager'])->pluck('id', 'name');
        $user->syncAccountRoles($roles->values()->all());
        $f['assigned']->update(['chair_id' => $user->staff_id]);
        $f['unassigned']->update(['second_manager_id' => $user->staff_id]);
        foreach (['Module Chair', 'Timetable Manager', 'Lecturer'] as $name) {
            $actor = $user->fresh()->withAccessToken(new \Laravel\Sanctum\PersonalAccessToken(['abilities' => ['active-role:'.$roles[$name]]]));
            $this->actingAs($actor, 'sanctum');
            foreach ([[$f['classes'][2], 'Module Chair'], [$f['classes'][3], 'Timetable Manager']] as [$class, $ownerRole]) {
                $response = $this->patchJson('/api/classes/'.$class->id, ['topic' => 'Edited as '.$name]);
                if ($name === $ownerRole) $response->assertOk()->assertJsonPath('data.updated_by', $user->id);
                else $response->assertForbidden();
            }
        }
    }

    public function test_chair_and_both_managers_can_postpone_and_delete_assigned_classes(): void
    {
        $f = $this->fixture();
        $chair = $this->user('Module Chair', $f['staff'][1]);
        $secondManager = $this->user('Timetable Manager', $f['staff'][3]);
        $f['assigned']->update(['chair_id' => $chair->staff_id, 'second_manager_id' => $secondManager->staff_id]);
        foreach ([$chair, $f['manager'], $secondManager] as $actor) {
            $class = $f['classes'][0]->replicate();
            $class->save();
            $this->actingAs($actor, 'sanctum');
            $this->postJson('/api/classes/'.$class->id.'/postpone')->assertOk()
                ->assertJsonPath('data.status', 'postponed')->assertJsonPath('data.updated_by', $actor->id);
            $this->assertSame('postponed', $class->fresh()->status);
            $this->deleteJson('/api/classes/'.$class->id)->assertOk();
            $this->assertSoftDeleted('classes', ['id' => $class->id]);
        }
    }

    public function test_delete_and_postpone_reject_other_modules_and_read_only_roles(): void
    {
        $f = $this->fixture();
        $chair = $this->user('Module Chair', $f['staff'][1]);
        $f['assigned']->update(['chair_id' => $chair->staff_id]);
        foreach ([$chair, $f['manager']] as $actor) {
            $this->actingAs($actor, 'sanctum');
            foreach ([$f['classes'][3], $f['classes'][4]] as $class) {
                $this->postJson('/api/classes/'.$class->id.'/postpone')->assertForbidden();
                $this->deleteJson('/api/classes/'.$class->id)->assertForbidden();
                $this->assertSame('published', $class->fresh()->status);
                $this->assertNotSoftDeleted('classes', ['id' => $class->id]);
            }
        }
        foreach ([$f['lecturer'], $f['repUser'], $this->user('Module Chair'), $this->user('Timetable Manager')] as $actor) {
            $this->actingAs($actor, 'sanctum');
            $this->postJson('/api/classes/'.$f['classes'][0]->id.'/postpone')->assertForbidden();
            $this->deleteJson('/api/classes/'.$f['classes'][0]->id)->assertForbidden();
        }
    }

    public function test_delete_and_postpone_keep_finished_classes_and_completed_modules_locked(): void
    {
        $f = $this->fixture();
        $chair = $this->user('Module Chair', $f['staff'][1]);
        $f['assigned']->update(['chair_id' => $chair->staff_id]);
        $class = $f['classes'][2];
        foreach ([$chair, $f['manager']] as $actor) {
            $this->actingAs($actor, 'sanctum');
            foreach (['conducted', 'cancelled'] as $status) {
                $class->update(['status' => $status]);
                $this->postJson('/api/classes/'.$class->id.'/postpone')->assertUnprocessable();
                $this->deleteJson('/api/classes/'.$class->id)->assertUnprocessable();
                $this->assertSame($status, $class->fresh()->status);
                $this->assertNotSoftDeleted('classes', ['id' => $class->id]);
            }
            $class->update(['status' => 'draft']);
            $f['assigned']->update(['status' => 'completed']);
            $this->postJson('/api/classes/'.$class->id.'/postpone')->assertUnprocessable();
            $this->deleteJson('/api/classes/'.$class->id)->assertUnprocessable();
            $this->assertSame('draft', $class->fresh()->status);
            $this->assertNotSoftDeleted('classes', ['id' => $class->id]);
            $f['assigned']->update(['status' => 'draft']);
        }
    }

    public function test_delete_and_postpone_follow_only_the_active_roles_assignment_scope(): void
    {
        $f = $this->fixture();
        $user = $f['lecturer'];
        $roles = Role::whereIn('name', ['Module Chair', 'Lecturer', 'Timetable Manager'])->pluck('id', 'name');
        $user->syncAccountRoles($roles->values()->all());
        $f['assigned']->update(['chair_id' => $user->staff_id]);
        $f['unassigned']->update(['second_manager_id' => $user->staff_id]);
        foreach (['Module Chair', 'Timetable Manager', 'Lecturer'] as $name) {
            $actor = $user->fresh()->withAccessToken(new \Laravel\Sanctum\PersonalAccessToken(['abilities' => ['active-role:'.$roles[$name]]]));
            $this->actingAs($actor, 'sanctum');
            foreach ([[$f['classes'][0], 'Module Chair'], [$f['classes'][3], 'Timetable Manager']] as [$template, $ownerRole]) {
                $class = $template->replicate();
                $class->save();
                $postpone = $this->postJson('/api/classes/'.$class->id.'/postpone');
                $delete = $this->deleteJson('/api/classes/'.$class->id);
                if ($name === $ownerRole) {
                    $postpone->assertOk()->assertJsonPath('data.status', 'postponed');
                    $delete->assertOk();
                    $this->assertSoftDeleted('classes', ['id' => $class->id]);
                } else {
                    $postpone->assertForbidden();
                    $delete->assertForbidden();
                    $this->assertNotSoftDeleted('classes', ['id' => $class->id]);
                }
            }
        }
    }

    public function test_representative_reports_only_after_end_and_only_for_assigned_published_class(): void
    {
        $f = $this->fixture();
        $this->actingAs($f['repUser'], 'sanctum');
        $url = '/api/classes/' . $f['classes'][0]->id . '/attendance';
        $this->travelTo(Carbon::parse('2026-10-12 10:59:59', 'Asia/Colombo'));
        $this->postJson($url, ['was_held' => true])->assertUnprocessable();
        $this->assertDatabaseMissing('class_attendance_reports', ['class_id' => $f['classes'][0]->id]);
        $this->travelTo(Carbon::parse('2026-10-12 11:00:00', 'Asia/Colombo'));
        $this->postJson($url, ['was_held' => false, 'note' => 'Class did not take place'])->assertOk()->assertJsonPath('data.was_held', false);
        $this->postJson($url, ['was_held' => true])->assertConflict();
        $this->assertSame(1, DB::table('class_attendance_reports')->where('class_id', $f['classes'][0]->id)->count());
        $this->assertSame('published', $f['classes'][0]->fresh()->status);
        foreach ([2, 3] as $index) {
            $this->postJson('/api/classes/' . $f['classes'][$index]->id . '/attendance', ['was_held' => true])->assertForbidden();
        }
        $this->actingAs($f['lecturer'], 'sanctum');
        $this->postJson($url, ['was_held' => true])->assertForbidden();
        $this->actingAs($f['repUser'], 'sanctum');
        $f['assigned']->representatives()->detach($f['rep']->id);
        $this->postJson($url, ['was_held' => true])->assertForbidden();
    }

    public function test_public_calendar_only_exposes_published_classes_and_safe_fields(): void
    {
        $f = $this->fixture();
        $response = $this->getJson('/api/public/classes?batch_module_id=' . $f['assigned']->id)->assertOk()->assertJsonCount(2, 'data');
        foreach ($response->json('data') as $class) {
            $this->assertSame('published', $class['status']);
            foreach (['remarks', 'created_by', 'updated_by', 'attendance_reports'] as $key) $this->assertArrayNotHasKey($key, $class);
            foreach (['chair', 'co_chair', 'timetable_managers', 'representatives'] as $key) $this->assertArrayNotHasKey($key, $class['batch_module']);
            foreach (['email', 'staff_code', 'department_id', 'pivot'] as $key) $this->assertArrayNotHasKey($key, $class['staff'][0]);
        }
        $this->getJson('/api/public/classes?batch_id=' . $f['batch']->id)->assertOk()->assertJsonCount(3, 'data');
        $this->getJson('/api/public/classes')->assertUnprocessable();
        $this->getJson('/api/public/classes?batch_id=' . $f['batch']->id . '&batch_module_id=' . $f['assigned']->id)->assertUnprocessable();
        $home = $this->getJson('/api/public/home')->assertOk();
        $this->assertContains($f['assigned']->id, array_column($home->json('data.batch_modules'), 'id'));
        $batch = collect($home->json('data.batches'))->firstWhere('id', $f['batch']->id);
        $this->assertSame(1, $batch['current_year']);
        $this->assertSame('2026', $batch['academic_year']);
        $assignment = collect($home->json('data.batch_modules'))->firstWhere('id', $f['assigned']->id);
        $this->assertNull($assignment['convener']);
        $f['assigned']->update(['chair_id' => $f['staff'][3]->id]);
        $home = $this->getJson('/api/public/home')->assertOk();
        $assignment = collect($home->json('data.batch_modules'))->firstWhere('id', $f['assigned']->id);
        $this->assertSame($f['staff'][3]->id, $assignment['convener']['id']);
        $this->assertSame('Workflow', $assignment['convener']['first_name']);
        foreach (['email', 'staff_code', 'department_id', 'user_id'] as $key) {
            $this->assertArrayNotHasKey($key, $assignment['convener']);
        }
        $f['assigned']->update(['is_active' => false]);
        $this->getJson('/api/public/classes?batch_module_id=' . $f['assigned']->id)->assertNotFound();
        $home = $this->getJson('/api/public/home')->assertOk();
        $this->assertNotContains($f['assigned']->id, array_column($home->json('data.batch_modules'), 'id'));
    }

    public function test_public_home_shows_all_today_classes_in_timetable_timezone(): void
    {
        config(['timetable.timezone' => 'Asia/Colombo']);
        // The timetable day is already October 13 while the UTC date is still October 12.
        $this->travelTo(Carbon::parse('2026-10-12 20:30:00', 'UTC'));
        $f = $this->fixture();
        $f['classes'][0]->update(['class_date' => '2026-10-13', 'start_time' => '00:10', 'end_time' => '01:00']);
        $f['classes'][1]->update(['class_date' => '2026-10-13', 'start_time' => '09:00', 'end_time' => '10:00']);
        $f['classes'][2]->update(['class_date' => '2026-10-13']); // A draft on the same day remains private.
        $f['classes'][3]->update(['class_date' => '2026-10-14']);

        $additional = collect(range(11, 17))->map(fn ($hour) => ClassModel::create([
            'batch_module_id' => $f['assigned']->id, 'activity_type_id' => $f['activity']->id,
            'topic' => "Today Class {$hour}", 'class_date' => '2026-10-13',
            'start_time' => sprintf('%02d:00', $hour), 'end_time' => sprintf('%02d:00', $hour + 1),
            'status' => $hour === 17 ? 'conducted' : 'published', 'created_by' => $f['admin']->id,
        ]));
        $fixtureIds = $f['classes']->merge($additional)->pluck('id')->all();
        $expectedIds = [$f['classes'][0]->id, $f['classes'][1]->id, ...$additional->pluck('id')->all()];

        $home = $this->getJson('/api/public/home')->assertOk()
            ->assertJsonPath('data.timezone', 'Asia/Colombo')
            ->assertJsonPath('data.server_time', '2026-10-13T02:00:00+05:30');
        $today = collect($home->json('data.upcoming_classes'));
        $fixtureClasses = $today->whereIn('id', $fixtureIds)->values();

        // Includes the already finished class, a conducted class, and more than the old eight-class limit.
        $this->assertSame($expectedIds, $fixtureClasses->pluck('id')->all());
        $this->assertSame('conducted', $fixtureClasses->last()['status']);
        $this->assertNotContains($f['classes'][2]->id, $today->pluck('id')->all());
        $this->assertNotContains($f['classes'][3]->id, $today->pluck('id')->all());
        $this->assertNotContains($f['classes'][4]->id, $today->pluck('id')->all());
        foreach ($today as $class) {
            $this->assertSame('2026-10-13', $class['class_date']);
            $this->assertContains($class['status'], ['published', 'conducted']);
            $this->assertArrayNotHasKey('remarks', $class);
        }
        $this->assertArrayNotHasKey('email', $fixtureClasses->first()['staff'][0]);
    }

    public function test_identity_links_are_required_and_cannot_take_records_from_another_account(): void
    {
        $f = $this->fixture();
        $this->actingAs($this->user('Super Admin'), 'sanctum');
        $payload = ['username' => 'identity-' . Str::uuid(), 'name' => 'Identity Test', 'email' => Str::uuid().'@example.test', 'password' => 'test-password', 'password_confirmation' => 'test-password'];
        $lecturerRole = Role::where('name', 'Lecturer')->value('id');
        $repRole = Role::where('name', 'Batch Representative')->value('id');
        $this->postJson('/api/users', [...$payload, 'role_id' => $lecturerRole])->assertUnprocessable()->assertJsonValidationErrors('staff_profile.first_name');
        $this->postJson('/api/users', [...$payload, 'role_id' => $lecturerRole, 'staff_id' => $f['staff'][2]->id])->assertUnprocessable()->assertJsonValidationErrors('staff_id');
        $this->postJson('/api/users', [...$payload, 'role_id' => $repRole])->assertUnprocessable()->assertJsonValidationErrors('representative_profile.batch_id');
        $this->postJson('/api/users', [...$payload, 'role_id' => $repRole, 'representative_id' => $f['rep']->id])->assertUnprocessable()->assertJsonValidationErrors('representative_id');
        $freeRep = BatchRepresentative::create(['batch_id' => $f['batch']->id, 'name' => 'Free Representative', 'student_id' => 'WF-' . Str::random(8), 'is_active' => true]);
        $this->postJson('/api/users', [...$payload, 'role_id' => $repRole, 'representative_id' => $freeRep->id])
            ->assertUnprocessable()->assertJsonValidationErrors('representative_id');
        $created = $this->postJson('/api/users', [...$payload, 'role_id' => $repRole,
            'representative_profile' => ['batch_id' => $f['batch']->id, 'student_id' => 'WF-'.Str::random(8)]])->assertCreated();
        $this->assertSame($created->json('data.id'), User::findOrFail($created->json('data.id'))->batchRepresentative->user_id);
        $this->assertNull($freeRep->fresh()->user_id);
        $this->assertDatabaseHas('batch_representatives', ['id' => $f['rep']->id, 'user_id' => $f['repUser']->id]);
        $f['lecturer']->createToken('test');
        $this->patchJson('/api/users/' . $f['lecturer']->id . '/identity', ['staff_id' => $f['staff'][3]->id])->assertOk();
        $this->assertSame(0, $f['lecturer']->tokens()->count());
        $this->assertSame($f['staff'][3]->id, $f['lecturer']->fresh()->staff_id);
        $viewerRole = Role::firstOrCreate(['name' => 'Viewer'])->id;
        $this->postJson('/api/users', [...$payload, 'username' => 'unknown-' . Str::uuid(), 'email' => Str::uuid().'@example.test', 'role_id' => $viewerRole])->assertUnprocessable()->assertJsonValidationErrors('role_id');
    }
}
