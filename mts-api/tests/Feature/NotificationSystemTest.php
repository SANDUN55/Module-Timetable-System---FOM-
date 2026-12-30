<?php

namespace Tests\Feature;

use App\Models\ActivityType;
use App\Models\Batch;
use App\Models\BatchModule;
use App\Models\BatchRepresentative;
use App\Models\ClassModel;
use App\Models\Module;
use App\Models\Role;
use App\Models\Staff;
use App\Models\User;
use App\Notifications\Jobs\SendEmailNotification;
use App\Notifications\Mail\MTSNotificationMail;
use App\Notifications\Models\NotificationEventRecord;
use App\Notifications\Models\NotificationLog;
use App\Notifications\Models\NotificationSetting;
use App\Notifications\Models\UserNotificationPreference;
use App\Notifications\Services\EmailTemplateService;
use App\Notifications\Services\NotificationService;
use App\Notifications\Services\WorkflowSnapshot;
use App\Notifications\Support\NotificationEventTypes as Types;
use Database\Seeders\NotificationSeeder;
use Illuminate\Mail\MailManager;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Laravel\Sanctum\PersonalAccessToken;
use Tests\TestCase;

class NotificationSystemTest extends TestCase
{
    private array $f;

    protected function setUp(): void
    {
        parent::setUp();
        DB::beginTransaction();
        $this->seed(NotificationSeeder::class);
        NotificationSetting::where('event_key', Types::GLOBAL)->update(['is_enabled' => true]);
        Mail::fake();
        Queue::fake();
        $this->f = $this->fixture();
        $this->actingAs($this->f['admin'], 'sanctum');
    }

    protected function tearDown(): void
    {
        $this->travelBack();
        if (DB::transactionLevel()) {
            DB::rollBack();
        }
        parent::tearDown();
    }

    private function user(string $role, ?Staff $staff = null): User
    {
        return User::create(['username' => 'notify-'.Str::uuid(), 'name' => 'Notification '.$role,
            'email' => Str::uuid().'@example.test', 'password' => 'test-password', 'staff_id' => $staff?->id,
            'role_id' => Role::where('name', $role)->value('id'), 'is_active' => true]);
    }

    private function fixture(): array
    {
        $staff = collect(range(1, 6))->map(fn ($i) => Staff::create(['first_name' => 'Notify', 'last_name' => 'Person'.$i,
            'email' => Str::uuid().'@example.test', 'staff_type' => 'temporary', 'is_active' => true]));
        $admin = $this->user('Super Admin');
        $chair = $this->user('Module Chair', $staff[0]);
        $chair2 = $this->user('Module Chair', $staff[1]);
        $manager = $this->user('Timetable Manager', $staff[2]);
        $manager2 = $this->user('Timetable Manager', $staff[3]);
        $lecturer = $this->user('Lecturer', $staff[4]);
        $lecturer2 = $this->user('Lecturer', $staff[5]);
        $batch = Batch::create(['code' => 'N-'.Str::random(8), 'academic_year' => '2026', 'current_year' => 1, 'is_active' => true]);
        $module = Module::create(['code' => 'N-'.Str::random(8), 'name' => 'Notification Medicine', 'is_active' => true]);
        $assignment = BatchModule::create(['batch_id' => $batch->id, 'module_id' => $module->id, 'chair_id' => $staff[0]->id,
            'co_chair_id' => $staff[2]->id, 'status' => 'draft', 'is_active' => true]);
        $otherModule = Module::create(['code' => 'N-'.Str::random(8), 'name' => 'Other Notification Module', 'is_active' => true]);
        $otherAssignment = BatchModule::create(['batch_id' => $batch->id, 'module_id' => $otherModule->id, 'chair_id' => $staff[1]->id, 'status' => 'draft', 'is_active' => true]);
        $reps = collect(range(1, 3))->map(function ($i) use ($batch) {
            $user = $this->user('Batch Representative');

            return BatchRepresentative::create(['batch_id' => $batch->id, 'user_id' => $user->id, 'name' => $user->name,
                'email' => $user->email, 'student_id' => 'N-'.Str::random(12), 'is_active' => true]);
        });
        $assignment->representatives()->attach([$reps[0]->id, $reps[1]->id]);
        $otherAssignment->representatives()->attach($reps[2]->id);
        $activity = ActivityType::create(['code' => 'N-'.Str::random(8), 'name' => 'Notify Lecture', 'requires_lecturer' => true, 'is_active' => true]);
        $class = ClassModel::create(['batch_module_id' => $assignment->id, 'activity_type_id' => $activity->id, 'topic' => 'Notification class',
            'class_date' => '2098-06-10', 'start_time' => '09:00', 'end_time' => '10:00', 'status' => 'draft', 'created_by' => $admin->id]);
        $class->staff()->attach([$staff[4]->id, $staff[5]->id]);

        return compact('admin', 'chair', 'chair2', 'manager', 'manager2', 'lecturer', 'lecturer2', 'staff', 'batch', 'module', 'assignment', 'otherAssignment', 'reps', 'activity', 'class');
    }

    private function flushEvents(): void
    {
        foreach (NotificationEventRecord::whereNull('processed_at')->pluck('id') as $id) {
            app(NotificationService::class)->process($id);
        }
    }

    private function logs(string $key)
    {
        return NotificationLog::where('event_key', $key)->orderBy('id')->get();
    }

    private function record(string $key = 'class_drafted')
    {
        return app(NotificationService::class)->record($key, app(WorkflowSnapshot::class)->classRecord($this->f['class']->id));
    }

    private function runJob(NotificationLog $log): void
    {
        (new SendEmailNotification($log->id))->handle(app(NotificationService::class), app(EmailTemplateService::class));
    }

    public function test_chair_replacement_and_removal_notify_affected_people_only_and_unchanged_edits_do_not_repeat(): void
    {
        $url = '/api/batch-modules/'.$this->f['assignment']->id;
        $this->patchJson($url, ['chair_id' => $this->f['staff'][1]->id])->assertOk();
        $this->flushEvents();
        $this->assertSame([$this->f['chair']->id], $this->logs('module_chair_removed')->pluck('recipient_user_id')->all());
        $this->assertSame([$this->f['chair2']->id], $this->logs('module_chair_assigned')->pluck('recipient_user_id')->all());
        $count = NotificationEventRecord::count();
        $this->patchJson($url, ['chair_id' => $this->f['staff'][1]->id])->assertOk();
        $this->assertSame($count, NotificationEventRecord::count());
        $this->deleteJson($url)->assertOk();
        $this->flushEvents();
        $this->assertContains($this->f['chair2']->id, $this->logs('module_chair_removed')->pluck('recipient_user_id')->all());
    }

    public function test_manager_assignment_removal_and_role_slot_changes_are_compared_as_sets(): void
    {
        $url = '/api/batch-modules/'.$this->f['assignment']->id.'/managers';
        $this->postJson($url, ['manager_ids' => [$this->f['staff'][2]->id, $this->f['staff'][3]->id]])->assertOk();
        $this->flushEvents();
        $this->assertSame([$this->f['manager2']->id], $this->logs('timetable_manager_assigned')->pluck('recipient_user_id')->all());
        $count = NotificationEventRecord::count();
        $this->postJson($url, ['manager_ids' => [$this->f['staff'][3]->id, $this->f['staff'][2]->id]])->assertOk();
        $this->assertSame($count, NotificationEventRecord::count());
        $this->postJson($url, ['manager_ids' => []])->assertUnprocessable()->assertJsonValidationErrors('manager_ids');
        $this->assertSame($count, NotificationEventRecord::count());
        $this->postJson($url, ['manager_ids' => [$this->f['staff'][3]->id]])->assertOk();
        $this->flushEvents();
        $this->assertEqualsCanonicalizing([$this->f['manager']->id], $this->logs('timetable_manager_removed')->pluck('recipient_user_id')->all());
    }

    public function test_representative_assignment_and_removal_use_the_selected_module_relationship(): void
    {
        $url = '/api/batch-modules/'.$this->f['assignment']->id.'/representatives';
        $this->postJson($url, ['representative_ids' => [$this->f['reps'][1]->id, $this->f['reps'][2]->id]])->assertOk();
        $this->flushEvents();
        $this->assertSame([$this->f['reps'][0]->user_id], $this->logs('representative_removed')->pluck('recipient_user_id')->all());
        $this->assertSame([$this->f['reps'][2]->user_id], $this->logs('representative_assigned')->pluck('recipient_user_id')->all());
        $count = NotificationEventRecord::count();
        $this->postJson($url, ['representative_ids' => [$this->f['reps'][2]->id, $this->f['reps'][1]->id]])->assertOk();
        $this->assertSame($count, NotificationEventRecord::count());
    }

    public function test_drafting_notifies_each_assigned_lecturer_individually(): void
    {
        $r = $this->postJson('/api/classes', ['batch_module_id' => $this->f['assignment']->id,
            'activity_type_id' => $this->f['activity']->id, 'topic' => 'New notification draft',
            'class_date' => '2098-07-01', 'start_time' => '12:00', 'end_time' => '13:00',
            'staff_ids' => [$this->f['staff'][4]->id, $this->f['staff'][5]->id]])->assertCreated();
        $this->flushEvents();
        $logs = $this->logs('class_drafted');
        $this->assertEqualsCanonicalizing([$this->f['lecturer']->id, $this->f['lecturer2']->id], $logs->pluck('recipient_user_id')->all());
        $this->assertCount(2, $logs);
        foreach ($logs as $log) {
            $this->runJob($log);
        }
        Mail::assertSent(MTSNotificationMail::class, 2);
        foreach ($logs as $log) {
            $this->assertSame('sent', $log->fresh()->status);
        }
        $id = $r->json('data.id');
        $count = NotificationEventRecord::count();
        $this->patchJson('/api/classes/'.$id, ['topic' => 'An editorial correction'])->assertOk();
        $this->assertSame($count, NotificationEventRecord::count());
    }

    public function test_system_admin_academic_changes_still_deliver_automated_notifications(): void
    {
        $this->actingAs($this->user('System Admin'), 'sanctum');
        $this->getJson('/api/notification-settings')->assertForbidden();
        $this->postJson('/api/classes', ['batch_module_id' => $this->f['assignment']->id,
            'activity_type_id' => $this->f['activity']->id, 'topic' => 'System admin academic operation',
            'class_date' => '2098-07-02', 'start_time' => '12:00', 'end_time' => '13:00',
            'staff_ids' => [$this->f['staff'][4]->id]])->assertCreated();
        $this->flushEvents();
        $logs = $this->logs('class_drafted');
        $this->assertSame([$this->f['lecturer']->id], $logs->pluck('recipient_user_id')->all());
        $this->runJob($logs->first());
        Mail::assertSent(MTSNotificationMail::class, fn ($mail) => $mail->hasTo($this->f['lecturer']->email));
    }

    public function test_people_sharing_an_email_keep_separate_notification_deliveries(): void
    {
        $email = $this->f['lecturer']->email;
        $this->f['lecturer2']->update(['email' => $email]);
        $this->record();
        $this->flushEvents();
        $logs = $this->logs('class_drafted');
        $this->assertCount(2, $logs);
        $this->assertEqualsCanonicalizing([$this->f['lecturer']->id, $this->f['lecturer2']->id], $logs->pluck('recipient_user_id')->all());
        $this->assertSame([$email], $logs->pluck('recipient_email')->unique()->values()->all());
        foreach ($logs as $log) {
            $this->runJob($log);
            $this->assertSame('sent', $log->fresh()->status);
        }
        Mail::assertSent(MTSNotificationMail::class, 2);
    }

    public function test_publication_notifies_only_module_representatives_and_is_idempotent(): void
    {
        $url = '/api/classes/'.$this->f['class']->id.'/publish';
        $this->postJson($url)->assertOk();
        $this->flushEvents();
        $this->assertEqualsCanonicalizing([$this->f['reps'][0]->user_id, $this->f['reps'][1]->user_id], $this->logs('class_published')->pluck('recipient_user_id')->all());
        $this->assertNotContains($this->f['reps'][2]->user_id, $this->logs('class_published')->pluck('recipient_user_id')->all());
        $count = NotificationEventRecord::count();
        $this->postJson($url)->assertOk();
        $this->assertSame($count, NotificationEventRecord::count());
    }

    public function test_group_drafts_and_bulk_publication_record_each_actual_class(): void
    {
        $groups = collect([['Group A', 4, '11:00', '12:00'], ['Group B', 5, '13:00', '14:00']])->map(fn ($entry) => [
            'group_name' => $entry[0], 'class_date' => '2098-08-01', 'start_time' => $entry[2], 'end_time' => $entry[3],
            'staff_ids' => [$this->f['staff'][$entry[1]]->id],
        ])->all();
        $created = $this->postJson('/api/classes', ['batch_module_id' => $this->f['assignment']->id,
            'activity_type_id' => $this->f['activity']->id, 'topic' => 'Grouped notifications', 'groups' => $groups])->assertCreated()->json('data');
        $ids = array_column($created, 'id');
        $this->flushEvents();
        $this->assertCount(2, $this->logs('class_drafted'));
        $this->assertEqualsCanonicalizing($ids, $this->logs('class_drafted')->pluck('related_id')->all());
        $this->postJson('/api/classes/bulk-publish', ['class_ids' => $ids])->assertOk();
        $this->flushEvents();
        $this->assertCount(4, $this->logs('class_published'));
        $count = NotificationEventRecord::count();
        $this->postJson('/api/classes/bulk-publish', ['class_ids' => $ids])->assertUnprocessable();
        $this->assertSame($count, NotificationEventRecord::count());
    }

    public function test_new_module_assignments_are_notified_and_failed_actions_produce_no_events(): void
    {
        $module = Module::create(['code' => 'NEW-'.Str::random(8), 'name' => 'New Notification Module', 'is_active' => true]);
        $payload = ['module_id' => $module->id, 'batch_id' => $this->f['batch']->id,
            'start_date' => '2098-01-01', 'end_date' => '2098-12-31',
            'chair_id' => $this->f['chair']->staff_id, 'co_chair_id' => $this->f['manager']->staff_id,
            'representative_ids' => [$this->f['reps'][0]->id]];
        $this->postJson('/api/batch-modules', $payload)->assertCreated();
        $this->flushEvents();
        $this->assertCount(1, $this->logs('module_chair_assigned'));
        $this->assertCount(1, $this->logs('timetable_manager_assigned'));
        $this->assertCount(1, $this->logs('representative_assigned'));
        $count = NotificationEventRecord::count();
        $this->postJson('/api/batch-modules', $payload)->assertUnprocessable();
        $this->patchJson('/api/batch-modules/'.$this->f['assignment']->id, ['chair_id' => 99999999])->assertUnprocessable();
        $this->assertSame($count, NotificationEventRecord::count());
    }

    public function test_parent_module_deletion_preserves_removal_recipients_and_context(): void
    {
        $this->deleteJson('/api/modules/'.$this->f['module']->id)->assertOk();
        $this->flushEvents();
        $this->assertSame([$this->f['chair']->id], $this->logs('module_chair_removed')->pluck('recipient_user_id')->all());
        $this->assertSame('Notification Medicine', $this->logs('module_chair_removed')->first()->payload['variables']['module_name']);
        $this->assertCount(2, $this->logs('representative_removed'));
    }

    public function test_reschedule_request_emails_are_sent_only_after_chair_approval(): void
    {
        $this->actingAs($this->f['lecturer'], 'sanctum');
        $response = $this->postJson('/api/classes/'.$this->f['class']->id.'/reschedule-requests', [
            'class_date' => '2098-06-11', 'start_time' => '12:00', 'end_time' => '13:00', 'venue' => '', 'reason' => 'Approved teaching change',
        ])->assertCreated();
        $this->assertSame(0, NotificationEventRecord::where('event_key', 'class_rescheduled')->count());
        $this->actingAs($this->f['chair'], 'sanctum');
        $this->postJson('/api/reschedule-requests/'.$response->json('data.id').'/review', ['decision' => 'approved'])->assertOk();
        $this->flushEvents();
        $this->assertCount(4, $this->logs('class_rescheduled'));
        $this->assertSame('Approved teaching change', $this->logs('class_rescheduled')->first()->payload['variables']['reason']);
    }

    public function test_queue_failure_during_a_successful_action_does_not_undo_the_action(): void
    {
        config(['notifications.queue_connection' => 'sync']);
        $this->postJson('/api/classes/'.$this->f['class']->id.'/publish')->assertOk();
        $this->flushEvents();
        foreach ($this->logs('class_published') as $log) {
            $this->assertFalse(app(NotificationService::class)->enqueue($log->id));
        }
        $this->assertSame('published', $this->f['class']->fresh()->status);
        $this->assertSame(2, $this->logs('class_published')->where('status', 'pending')->count());
        Mail::assertNothingSent();
    }

    public function test_rescheduling_and_cancellation_include_history_reason_and_preserve_scoped_recipients(): void
    {
        $class = $this->f['class'];
        $this->postJson('/api/classes/'.$class->id.'/reschedule', [
            'class_date' => '2098-06-11', 'start_time' => '11:00', 'end_time' => '12:00', 'reason' => 'Lecturer unavailable',
        ])->assertOk();
        $this->flushEvents();
        $logs = $this->logs('class_rescheduled');
        $this->assertCount(4, $logs);
        $variables = $logs->first()->payload['variables'];
        $this->assertSame('2098-06-10', $variables['old_date']);
        $this->assertSame('2098-06-11', $variables['new_date']);
        $this->assertSame('Lecturer unavailable', $variables['reason']);
        $this->postJson('/api/classes/'.$class->id.'/cancel', ['reason' => 'Faculty closure'])->assertOk();
        $this->flushEvents();
        $this->assertCount(4, $this->logs('class_cancelled'));
        $this->assertSame('Faculty closure', $this->logs('class_cancelled')->first()->payload['variables']['reason']);
        $count = NotificationEventRecord::count();
        $this->postJson('/api/classes/'.$class->id.'/cancel')->assertOk();
        $this->assertSame($count, NotificationEventRecord::count());
    }

    public function test_student_confirmation_comes_from_attendance_not_scheduling_confirmation(): void
    {
        $class = $this->f['class'];
        $this->postJson('/api/classes/'.$class->id.'/confirm')->assertOk();
        $this->assertSame(0, NotificationEventRecord::where('event_key', 'class_confirmed')->count());
        $class->update(['status' => 'published', 'class_date' => '2026-01-01']);
        $rep = $this->f['reps'][0]->user;
        $this->actingAs($rep, 'sanctum');
        $url = '/api/classes/'.$class->id.'/attendance';
        $this->postJson($url, ['was_held' => true, 'note' => 'Class held'])->assertOk();
        $this->flushEvents();
        $logs = $this->logs('class_confirmed');
        $this->assertCount(2, $logs);
        $this->assertSame($rep->name, $logs->first()->payload['variables']['confirmed_by']);
        $this->assertSame('Held', $logs->first()->payload['variables']['confirmation_result']);
        $this->assertNotEmpty($logs->first()->payload['variables']['confirmed_at']);
        $count = NotificationEventRecord::count();
        $this->postJson($url, ['was_held' => true, 'note' => 'Class held'])->assertConflict();
        $this->assertSame($count, NotificationEventRecord::count());
    }

    public function test_global_event_role_and_user_preferences_have_non_bypassable_precedence(): void
    {
        $lecturer = $this->f['lecturer'];
        UserNotificationPreference::create(['user_id' => $lecturer->id, 'event_key' => 'class_drafted', 'is_enabled' => true]);
        NotificationSetting::where('event_key', Types::GLOBAL)->update(['is_enabled' => false]);
        $this->record();
        $this->flushEvents();
        $this->assertSame('skipped', $this->logs('class_drafted')->first()->status);
        NotificationSetting::where('event_key', Types::GLOBAL)->update(['is_enabled' => true]);
        NotificationSetting::where('event_key', 'class_drafted')->update(['is_enabled' => false]);
        $event = $this->record();
        $this->flushEvents();
        $this->assertSame(2, NotificationLog::where('notification_event_id', $event->id)->where('status', 'skipped')->count());
        NotificationSetting::where('event_key', 'class_drafted')->update(['is_enabled' => true, 'recipient_rules' => ['lecturers' => false]]);
        $event = $this->record();
        $this->flushEvents();
        $this->assertSame(2, NotificationLog::where('notification_event_id', $event->id)->where('status', 'skipped')->count());
        NotificationSetting::where('event_key', 'class_drafted')->update(['recipient_rules' => Types::rules('class_drafted')]);
        UserNotificationPreference::create(['user_id' => $lecturer->id, 'event_key' => '*', 'is_enabled' => false]);
        $event = $this->record();
        $this->flushEvents();
        $this->assertSame('skipped', NotificationLog::where('notification_event_id', $event->id)->where('recipient_user_id', $lecturer->id)->first()->status);
    }

    public function test_optional_recipients_are_relationship_scoped_and_a_person_with_two_roles_receives_one_email(): void
    {
        $user = $this->f['lecturer'];
        $user->syncAccountRoles([$user->role_id, $this->f['chair']->role_id]);
        $this->f['assignment']->update(['chair_id' => $user->staff_id]);
        $rules = Types::rules('class_rescheduled');
        $rules['module_chair'] = true;
        $this->putJson('/api/notification-settings/events/class_rescheduled', ['is_enabled' => true, 'recipient_rules' => $rules])->assertOk();
        $event = $this->record('class_rescheduled');
        $this->flushEvents();
        $logs = NotificationLog::where('notification_event_id', $event->id)->get();
        $this->assertCount(4, $logs);
        $this->assertCount(1, $logs->where('recipient_user_id', $user->id));
        $this->assertEqualsCanonicalizing(['lecturers', 'module_chair'], $logs->firstWhere('recipient_user_id', $user->id)->payload['categories']);
        $this->assertNotContains($this->f['chair2']->id, $logs->pluck('recipient_user_id')->all());
        $rules['lecturers'] = false;
        NotificationSetting::where('event_key', 'class_rescheduled')->first()->update(['recipient_rules' => $rules]);
        $user->syncAccountRoles([$this->f['chair']->role_id]);
        $this->runJob($logs->firstWhere('recipient_user_id', $user->id));
        Mail::assertSent(MTSNotificationMail::class, 1);
    }

    public function test_missing_addresses_and_changed_preferences_are_logged_as_skipped(): void
    {
        $this->f['lecturer']->update(['email' => null]);
        $this->record();
        $this->flushEvents();
        $logs = $this->logs('class_drafted');
        $this->assertSame('skipped', $logs->firstWhere('recipient_user_id', $this->f['lecturer']->id)->status);
        $other = $logs->firstWhere('recipient_user_id', $this->f['lecturer2']->id);
        UserNotificationPreference::create(['user_id' => $this->f['lecturer2']->id, 'event_key' => 'classes', 'is_enabled' => false]);
        $this->runJob($other);
        $this->assertSame('skipped', $other->fresh()->status);
        Mail::assertNothingSent();
    }

    public function test_event_reprocessing_and_duplicate_jobs_do_not_duplicate_email(): void
    {
        $event = $this->record();
        $this->flushEvents();
        app(NotificationService::class)->process($event->id);
        $logs = $this->logs('class_drafted');
        $this->assertCount(2, $logs);
        $this->runJob($logs[0]);
        $this->runJob($logs[0]);
        Mail::assertSent(MTSNotificationMail::class, 1);
        $this->assertSame(1, $logs[0]->fresh()->attempt_count);
    }

    public function test_failed_mail_uses_bounded_retries_redacts_errors_and_can_be_retried(): void
    {
        $this->record();
        $this->flushEvents();
        $log = $this->logs('class_drafted')->first();
        Mail::shouldReceive('to')->andThrow(new \RuntimeException('smtp://username:super-secret-password@host'));
        for ($attempt = 1; $attempt <= 3; $attempt++) {
            try {
                $this->runJob($log);
                $this->fail('Expected transport failure');
            } catch (\RuntimeException $e) {
                $this->assertStringNotContainsString('super-secret', $e->getMessage());
            }
        }
        $this->assertSame('failed', $log->fresh()->status);
        $this->assertSame(3, $log->fresh()->attempt_count);
        $this->assertStringNotContainsString('super-secret', $log->fresh()->error_message);
        $this->postJson('/api/notification-logs/'.$log->id.'/retry')->assertOk()->assertJsonPath('data.status', 'pending');
        Mail::swap(new MailManager($this->app));
        Mail::fake();
        $this->runJob($log->fresh());
        Mail::assertSent(MTSNotificationMail::class, 1);
        $this->assertSame(4, $log->fresh()->attempt_count);
        $this->assertSame(['failed', 'failed', 'failed', 'sent'], array_column($log->fresh()->payload['attempts'], 'status'));
    }

    public function test_concurrent_claims_and_uncertain_deliveries_are_not_sent_again(): void
    {
        $this->record();
        $this->flushEvents();
        $log = $this->logs('class_drafted')->first();
        $log->update(['status' => 'sending', 'locked_at' => now(), 'lock_token' => (string) Str::uuid()]);
        $this->runJob($log);
        Mail::assertNothingSent();
        $log->update(['locked_at' => now()->subMinutes(5)]);
        $this->runJob($log);
        $this->assertTrue($log->fresh()->delivery_uncertain);
        $this->postJson('/api/notification-logs/'.$log->id.'/retry')->assertUnprocessable();
        Mail::assertNothingSent();
    }

    public function test_templates_are_plain_text_with_whitelisted_placeholders_and_safe_previews(): void
    {
        $data = ['subject' => 'Notice {{module_code}}', 'heading' => '<script>alert(1)</script>',
            'body' => 'Hello {{recipient_name}} <img src=x onerror=alert(1)> @php echo "execute"; @endphp'];
        $this->putJson('/api/notification-templates/class_drafted', $data)->assertOk();
        $html = $this->postJson('/api/notification-templates/class_drafted/preview', $data)->assertOk()->json('data.html');
        $this->assertStringNotContainsString('<script>', $html);
        $this->assertStringContainsString('&lt;img', $html);
        $this->assertStringContainsString('@php', $html);
        $this->putJson('/api/notification-templates/class_drafted', [...$data, 'body' => '{{unknown_variable}}'])->assertUnprocessable();
        $this->putJson('/api/notification-templates/class_drafted', [...$data, 'subject' => "Bad\r\nBcc: someone@example.test"])->assertUnprocessable();
        $this->postJson('/api/notification-templates/class_drafted/restore')->assertOk();
        $this->getJson('/api/notification-templates/class_drafted')->assertOk()->assertJsonPath('data.heading', 'Class drafted');
    }

    public function test_mail_builds_through_the_real_in_memory_transport_with_a_stable_message_id(): void
    {
        $templates = app(EmailTemplateService::class);
        $variables = $templates->sample('class_drafted');
        $content = $templates->render('class_drafted', $variables);
        $key = hash('sha256', 'stable-delivery-test');
        $mail = new MTSNotificationMail($content, $variables, $key);
        $sent = (new MailManager($this->app))->mailer('array')->to('in-memory@example.test')->send($mail);
        $original = $sent->getSymfonySentMessage()->getOriginalMessage();
        $this->assertStringContainsString($key.'@', $original->getHeaders()->get('Message-ID')->getBodyAsString());
        $this->assertStringContainsString('not yet been officially published', $original->getHtmlBody());
        $this->assertStringContainsString('#7A0019', $original->getHtmlBody());
    }

    public function test_admin_apis_validate_rules_preferences_pagination_and_never_expose_credentials(): void
    {
        $this->putJson('/api/notification-settings/events/class_drafted', ['is_enabled' => true, 'recipient_rules' => ['arbitrary_email' => true]])->assertUnprocessable();
        $this->putJson('/api/notification-settings/users/'.$this->f['lecturer']->id, ['is_enabled' => false, 'preferences' => ['classes' => true]])->assertOk();
        $preferences = $this->getJson('/api/notification-settings/users?search='.urlencode($this->f['lecturer']->username))->assertOk()->assertJsonCount(1, 'data')->json('data.0.preferences');
        $this->assertFalse($preferences['*']);
        $this->getJson('/api/notification-logs?per_page=500')->assertUnprocessable();
        config(['mail.mailers.smtp.password' => 'secret-not-for-api', 'mail.mailers.smtp.username' => 'private-account']);
        $r = $this->getJson('/api/notification-mail-status')->assertOk();
        $this->assertStringNotContainsString('secret-not-for-api', $r->getContent());
        $this->assertStringNotContainsString('private-account', $r->getContent());
        $this->getJson('/api/notification-settings')->assertOk();
        $this->getJson('/api/notification-settings/events')->assertOk()->assertJsonCount(count(Types::all()), 'data');
        $this->getJson('/api/notification-templates')->assertOk()->assertJsonCount(count(Types::all()), 'data');
    }

    public function test_unauthorized_users_and_an_admin_working_as_lecturer_cannot_manage_notifications(): void
    {
        foreach ([$this->f['lecturer'], $this->f['manager'], $this->f['reps'][0]->user] as $user) {
            $this->actingAs($user, 'sanctum');
            $this->getJson('/api/notification-settings')->assertForbidden();
            $this->putJson('/api/notification-settings/global', ['is_enabled' => true])->assertForbidden();
            $this->postJson('/api/notification-test-email', ['email' => $user->email])->assertForbidden();
        }
        $admin = $this->f['admin'];
        $admin->syncAccountRoles([$admin->role_id, $this->f['lecturer']->role_id]);
        $admin->withAccessToken(new PersonalAccessToken(['abilities' => ['active-role:'.$this->f['lecturer']->role_id]]));
        $this->actingAs($admin, 'sanctum');
        $this->getJson('/api/notification-settings')->assertForbidden();
    }

    public function test_transaction_rollback_removes_outbox_records_and_dispatches_nothing(): void
    {
        DB::beginTransaction();
        $event = $this->record();
        DB::rollBack();
        $this->assertNull(NotificationEventRecord::find($event->id));
        Queue::assertNothingPushed();
        Mail::assertNothingSent();
    }

    public function test_explicit_test_email_is_queued_without_enabling_automation(): void
    {
        NotificationSetting::where('event_key', Types::GLOBAL)->update(['is_enabled' => false]);
        $r = $this->postJson('/api/notification-test-email', ['email' => 'local-test@example.test'])->assertStatus(202);
        $log = NotificationLog::findOrFail($r->json('data.id'));
        Queue::assertPushed(SendEmailNotification::class);
        $this->runJob($log);
        Mail::assertSent(MTSNotificationMail::class, fn ($mail) => $mail->hasTo('local-test@example.test'));
        $this->assertFalse((bool) NotificationSetting::where('event_key', Types::GLOBAL)->value('is_enabled'));
    }

    public function test_outbox_recovery_handles_a_temporarily_unavailable_queue(): void
    {
        $this->record();
        $this->flushEvents();
        config(['notifications.queue_connection' => 'sync']);
        $log = $this->logs('class_drafted')->first();
        $this->assertFalse(app(NotificationService::class)->enqueue($log->id));
        $this->assertSame('pending', $log->fresh()->status);
        config(['notifications.queue_connection' => 'database']);
        $this->artisan('notifications:dispatch')->assertSuccessful();
        Queue::assertPushed(SendEmailNotification::class);
    }

    // This last test exercises a real commit on the disposable notification test database.
    public function test_real_commit_dispatches_events_and_queues_mail_after_the_transaction_succeeds(): void
    {
        $this->record();
        Queue::assertNothingPushed();
        DB::commit();
        $this->assertSame(2, NotificationLog::where('recipient_user_id', $this->f['lecturer']->id)->orWhere('recipient_user_id', $this->f['lecturer2']->id)->count());
        Queue::assertPushed(SendEmailNotification::class, 2);
        DB::beginTransaction();
    }
}
