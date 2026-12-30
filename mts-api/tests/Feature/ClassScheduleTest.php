<?php

namespace Tests\Feature;

use App\Models\{ActivityType, Batch, BatchModule, ClassModel, Module, Role, Staff, User};
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class ClassScheduleTest extends TestCase
{
    private array $actors;
    private array $payload;

    protected function setUp(): void
    {
        parent::setUp();
        DB::beginTransaction();
        config(['timetable.timezone' => 'Asia/Colombo']);
        $this->travelTo(Carbon::parse('2026-10-29 04:30:00', 'UTC'));
        $this->actors = [];
        foreach (['Super Admin', 'System Admin', 'Module Chair', 'Timetable Manager'] as $name) {
            $staff = in_array($name, ['Module Chair', 'Timetable Manager'], true)
                ? Staff::create(['first_name' => 'Schedule', 'last_name' => $name, 'staff_type' => 'permanent', 'is_active' => true]) : null;
            $this->actors[$name] = User::create(['username' => 'schedule-'.Str::uuid(), 'name' => $name,
                'password' => 'test-password', 'role_id' => Role::where('name', $name)->value('id'),
                'staff_id' => $staff?->id, 'is_active' => true]);
        }
        $batch = Batch::create(['code' => 'S-'.Str::random(8), 'academic_year' => '2026', 'current_year' => 1]);
        $module = Module::create(['code' => 'S-'.Str::random(8), 'name' => 'Schedule restrictions']);
        $assignment = BatchModule::create(['batch_id' => $batch->id, 'module_id' => $module->id, 'status' => 'draft',
            'chair_id' => $this->actors['Module Chair']->staff_id, 'co_chair_id' => $this->actors['Timetable Manager']->staff_id]);
        $activity = ActivityType::create(['code' => 'S-'.Str::random(8), 'name' => 'Schedule activity', 'is_active' => true]);
        $this->assignTestReps($assignment);
        $this->payload = ['batch_module_id' => $assignment->id, 'activity_type_id' => $activity->id,
            'topic' => 'Original topic', 'class_date' => '2026-10-29', 'start_time' => '11:00', 'end_time' => '12:00'];
        $this->actingAs($this->actors['System Admin'], 'sanctum');
    }

    protected function tearDown(): void
    {
        $this->travelBack();
        DB::rollBack();
        parent::tearDown();
    }

    private function lesson(array $changes = []): ClassModel
    {
        return ClassModel::create(array_replace($this->payload, ['status' => 'draft'], $changes));
    }

    public function test_topic_is_required_for_normal_and_group_class_creation(): void
    {
        $group = ['group_name' => 'Group A', 'class_date' => '2026-10-29', 'start_time' => '11:00', 'end_time' => '12:00'];
        foreach ([$this->payload, [...$this->payload, 'groups' => [$group]]] as $payload) {
            $before = ClassModel::count();
            $missingTopic = $payload;
            unset($missingTopic['topic']);
            $this->postJson('/api/classes', $missingTopic)->assertUnprocessable()->assertJsonValidationErrors('topic');
            foreach ([null, '', '   ', str_repeat('a', 256)] as $topic) {
                $this->postJson('/api/classes', [...$payload, 'topic' => $topic])->assertUnprocessable()->assertJsonValidationErrors('topic');
            }
            $this->assertSame($before, ClassModel::count());
            $this->postJson('/api/classes', [...$payload, 'topic' => str_repeat('a', 255)])->assertCreated();
        }
    }

    public function test_editing_requires_a_nonempty_topic_and_partial_updates_preserve_existing_topics(): void
    {
        foreach (['', 'Group A'] as $group) {
            $class = $this->lesson(['group_name' => $group]);
            $url = '/api/classes/'.$class->id;
            foreach ([null, '', '   ', str_repeat('a', 256)] as $topic) {
                $this->putJson($url, ['topic' => $topic])->assertUnprocessable()->assertJsonValidationErrors('topic');
                $this->assertSame('Original topic', $class->fresh()->topic);
            }
            $this->patchJson($url, ['end_time' => '12:30'])->assertOk()->assertJsonPath('data.topic', 'Original topic');
            $class->update(['topic' => null]);
            $this->patchJson($url, ['end_time' => '13:00'])->assertUnprocessable()->assertJsonValidationErrors('topic');
            $this->putJson($url, ['topic' => 'New teaching topic'])->assertOk()->assertJsonPath('data.topic', 'New teaching topic');
        }
    }

    public function test_creation_rejects_past_dates_for_every_creator_and_accepts_today_and_future_dates(): void
    {
        foreach (['Super Admin', 'System Admin', 'Timetable Manager'] as $name) {
            $this->actingAs($this->actors[$name]->fresh(), 'sanctum');
            $before = ClassModel::count();
            $this->postJson('/api/classes', array_replace($this->payload, ['class_date' => '2026-10-28']))
                ->assertUnprocessable()->assertJsonValidationErrors('class_date');
            $this->assertSame($before, ClassModel::count());
            foreach (['2026-10-29', '2026-10-30'] as $date) {
                $this->postJson('/api/classes', array_replace($this->payload, ['class_date' => $date]))->assertCreated();
            }
        }
    }

    public function test_group_creation_rejects_the_whole_request_if_any_group_is_in_the_past(): void
    {
        $first = ['group_name' => 'Group A', 'class_date' => '2026-10-29', 'start_time' => '11:00', 'end_time' => '12:00'];
        $second = array_replace($first, ['group_name' => 'Group B', 'class_date' => '2026-10-28']);
        $before = ClassModel::count();
        $payload = [...$this->payload, 'groups' => [$first, $second]];
        $this->postJson('/api/classes', $payload)->assertUnprocessable()->assertJsonValidationErrors('groups.1.class_date');
        $this->assertSame($before, ClassModel::count());
        $payload['groups'][1]['class_date'] = '2026-10-30';
        $this->postJson('/api/classes', $payload)->assertCreated()->assertJsonCount(2, 'data');
    }

    public function test_finished_classes_cannot_be_edited_or_deleted_by_any_role(): void
    {
        foreach ([
            ['class_date' => '2026-10-28', 'status' => 'published'],
            ['class_date' => '2026-10-28', 'status' => 'scheduled'],
            ['class_date' => '2026-10-28', 'status' => 'postponed'],
            ['start_time' => '08:00', 'end_time' => '09:00', 'status' => 'published'],
            ['start_time' => '09:00', 'end_time' => '10:00', 'status' => 'scheduled'],
            ['class_date' => '2026-10-30', 'status' => 'conducted'],
        ] as $changes) {
            $class = $this->lesson($changes);
            foreach ($this->actors as $actor) {
                $this->actingAs($actor->fresh(), 'sanctum');
                $url = '/api/classes/'.$class->id;
                $this->putJson($url, ['class_date' => '2026-10-30', 'topic' => 'Changed'])->assertUnprocessable();
                $this->patchJson($url, ['class_date' => null, 'end_time' => null])->assertUnprocessable();
                $this->deleteJson($url)->assertUnprocessable();
                $this->assertSame('Original topic', $class->fresh()->topic);
                $this->assertNotSoftDeleted('classes', ['id' => $class->id]);
                $this->getJson($url)->assertOk();
            }
        }
    }

    public function test_started_drafts_cannot_be_edited_or_deleted_by_any_editing_role(): void
    {
        foreach ($this->actors as $actor) {
            $this->actingAs($actor->fresh(), 'sanctum');
            foreach ([['class_date' => '2026-10-28'], ['start_time' => '09:00', 'end_time' => '11:00']] as $past) {
                $draft = $this->lesson($past);
                $url = '/api/classes/'.$draft->id;
                $this->patchJson($url, ['class_date' => '2026-10-30'])->assertUnprocessable();
                $this->deleteJson($url)->assertUnprocessable();
                $this->assertSame('Original topic', $draft->fresh()->topic);
                $this->assertNotSoftDeleted('classes', ['id' => $draft->id]);
            }
        }
    }

    public function test_past_draft_recovery_keeps_assignment_and_completed_module_restrictions(): void
    {
        $draft = $this->lesson(['class_date' => '2026-10-28']);
        $assignment = $draft->batchModule;
        $assignment->update(['chair_id' => null, 'co_chair_id' => null]);
        foreach (['Module Chair', 'Timetable Manager'] as $name) {
            $this->actingAs($this->actors[$name]->fresh(), 'sanctum');
            $this->patchJson('/api/classes/'.$draft->id, ['class_date' => '2026-10-30'])->assertForbidden();
            $this->deleteJson('/api/classes/'.$draft->id)->assertForbidden();
        }
        $assignment->update(['chair_id' => $this->actors['Module Chair']->staff_id,
            'co_chair_id' => $this->actors['Timetable Manager']->staff_id, 'status' => 'completed']);
        foreach (['Module Chair', 'Timetable Manager'] as $name) {
            $this->actingAs($this->actors[$name]->fresh(), 'sanctum');
            $this->patchJson('/api/classes/'.$draft->id, ['class_date' => '2026-10-30'])->assertUnprocessable();
            $this->deleteJson('/api/classes/'.$draft->id)->assertUnprocessable();
        }
        $this->assertNotSoftDeleted('classes', ['id' => $draft->id]);
        $this->assertSame('2026-10-28', $draft->fresh()->class_date->format('Y-m-d'));
    }

    public function test_started_drafts_cannot_be_rescheduled_even_to_a_future_date(): void
    {
        foreach (['draft', 'scheduled', 'published'] as $status) {
            $class = $this->lesson(['status' => $status, 'start_time' => '09:00', 'end_time' => '11:00']);
            $this->postJson('/api/classes/'.$class->id.'/reschedule', ['class_date' => '2026-10-30', 'start_time' => '13:00', 'end_time' => '14:00'])
                ->assertUnprocessable();
            $this->assertSame('09:00:00', $class->fresh()->start_time);
            $this->assertSame(0, $class->histories()->count());
        }
    }

    public function test_class_locks_at_its_exact_start_time_for_all_statuses(): void
    {
        foreach (['draft', 'scheduled', 'published'] as $status) {
            $this->travelTo(Carbon::parse('2026-10-29 09:59:59', 'Asia/Colombo'));
            $class = $this->lesson(['start_time' => '10:00', 'end_time' => '11:00', 'status' => $status]);
            $url = '/api/classes/'.$class->id;
            $this->patchJson($url, ['topic' => 'Allowed before start'])->assertOk();
            $this->travelTo(Carbon::parse('2026-10-29 10:00:00', 'Asia/Colombo'));
            $this->patchJson($url, ['topic' => 'Too late'])->assertUnprocessable();
            $this->deleteJson($url)->assertUnprocessable();
            foreach (['confirm', 'publish', 'postpone', 'cancel', 'restore'] as $action) {
                $this->postJson($url.'/'.$action)->assertUnprocessable();
            }
            $this->assertSame('Allowed before start', $class->fresh()->topic);
            $this->assertTrue($class->fresh()->hasStarted());
            $this->assertFalse($class->fresh()->hasFinished());
            $this->assertTrue(ClassModel::started()->whereKey($class->id)->exists());
        }
    }

    public function test_editing_and_calendar_rescheduling_cannot_move_an_upcoming_class_to_a_past_date(): void
    {
        $class = $this->lesson();
        $url = '/api/classes/'.$class->id;
        $past = ['class_date' => '2026-10-28', 'start_time' => '11:00', 'end_time' => '12:00'];
        $this->patchJson($url, $past)->assertUnprocessable()->assertJsonValidationErrors('class_date');
        $this->postJson($url.'/reschedule', [...$past, 'calendar_move' => true])
            ->assertUnprocessable()->assertJsonValidationErrors('class_date');
        $this->assertSame('2026-10-29', $class->fresh()->class_date->format('Y-m-d'));
        $this->assertSame(0, $class->histories()->count());
        $this->postJson($url.'/reschedule', array_replace($past, ['class_date' => '2026-10-30']))->assertOk();
    }

    public function test_other_class_actions_cannot_change_finished_classes_and_bulk_publication_is_atomic(): void
    {
        $past = $this->lesson(['class_date' => '2026-10-28']);
        $upcoming = $this->lesson();
        foreach (['confirm', 'publish', 'postpone', 'cancel', 'restore'] as $action) {
            $this->postJson('/api/classes/'.$past->id.'/'.$action, $this->payload)->assertUnprocessable();
        }
        $this->postJson('/api/classes/bulk-publish', ['class_ids' => [$upcoming->id, $past->id]])->assertUnprocessable();
        $this->assertSame('draft', $upcoming->fresh()->status);
        $this->assertSame('draft', $past->fresh()->status);
        $this->assertSame(0, $past->histories()->count());
        $this->assertSame(0, $upcoming->histories()->count());
    }

    public function test_past_day_checks_use_timetable_midnight_instead_of_server_midnight(): void
    {
        $this->travelTo(Carbon::parse('2026-10-28 18:30:00', 'UTC'));
        $this->postJson('/api/classes', array_replace($this->payload, ['class_date' => '2026-10-28']))
            ->assertUnprocessable()->assertJsonValidationErrors('class_date');
        $this->postJson('/api/classes', $this->payload)->assertCreated();
        $past = $this->lesson(['class_date' => '2026-10-28', 'end_time' => '23:59', 'status' => 'published']);
        $this->deleteJson('/api/classes/'.$past->id)->assertUnprocessable();
        $this->postJson('/api/classes', array_replace($this->payload, ['class_date' => '2026-10-28T23:30:00-05:00']))
            ->assertUnprocessable()->assertJsonValidationErrors('class_date');
    }

    public function test_unscheduled_records_do_not_bypass_past_day_or_conducted_locks(): void
    {
        $this->assertTrue((new ClassModel(['class_date' => '2026-10-28']))->hasFinished());
        $this->assertTrue((new ClassModel(['status' => 'conducted']))->hasFinished());
        $this->assertFalse((new ClassModel(['class_date' => '2026-10-29']))->hasFinished());
        $this->assertFalse((new ClassModel())->hasFinished());
    }

    public function test_deleting_parent_records_cannot_remove_finished_classes(): void
    {
        $class = $this->lesson(['start_time' => '09:00', 'end_time' => '10:00', 'status' => 'published']);
        $assignment = $class->batchModule;
        foreach (['batch-modules/'.$assignment->id, 'batches/'.$assignment->batch_id, 'modules/'.$assignment->module_id] as $path) {
            $this->deleteJson('/api/'.$path)->assertUnprocessable();
            $this->assertNotNull($class->fresh());
        }
        $upcoming = $this->lesson(['class_date' => '2026-10-30']);
        $this->assertSame([$class->id], ClassModel::finished()->orderBy('id')->pluck('id')->all());
        $this->assertFalse($upcoming->hasFinished());
    }
}
