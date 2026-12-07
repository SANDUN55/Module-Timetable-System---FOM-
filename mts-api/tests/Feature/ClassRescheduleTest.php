<?php

namespace Tests\Feature;

use App\Models\{ActivityType, Batch, BatchModule, ClassModel, Module, Role, Staff, User};
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class ClassRescheduleTest extends TestCase
{
    private array $assignments;
    private array $payload;
    private ActivityType $activity;
    private Staff $lecturer;

    protected function setUp(): void
    {
        parent::setUp();
        DB::beginTransaction();
        $this->travelTo(Carbon::parse('2026-10-29 10:00:00', 'Asia/Colombo'));
        $admin = User::create(['username' => 'move-'.Str::uuid(), 'name' => 'Move Admin', 'password' => 'test-password',
            'role_id' => Role::where('name', 'System Admin')->value('id'), 'is_active' => true]);
        $this->actingAs($admin, 'sanctum');
        $this->lecturer = Staff::create(['first_name' => 'Move', 'last_name' => 'Lecturer', 'staff_type' => 'permanent', 'is_active' => true]);
        $this->activity = ActivityType::create(['code' => Str::random(8), 'name' => 'Move Lecture', 'is_active' => true]);
        $batches = collect(range(1, 2))->map(fn () => Batch::create(['code' => Str::random(8), 'academic_year' => '2098', 'current_year' => 1]));
        $this->assignments = [];
        foreach ([$batches[0], $batches[0], $batches[1]] as $batch) {
            $module = Module::create(['code' => Str::random(8), 'name' => 'Move module']);
            $this->assignments[] = BatchModule::create(['batch_id' => $batch->id, 'module_id' => $module->id, 'status' => 'draft']);
        }
        $this->payload = ['class_date' => '2098-06-11', 'start_time' => '11:00', 'end_time' => '12:00',
            'calendar_move' => true, 'calendar_scope_id' => $this->assignments[0]->id];
    }

    protected function tearDown(): void
    {
        $this->travelBack();
        DB::rollBack();
        parent::tearDown();
    }

    private function lesson(int $assignment = 0, array $changes = []): ClassModel
    {
        return ClassModel::create(array_replace(['batch_module_id' => $this->assignments[$assignment]->id,
            'activity_type_id' => $this->activity->id, 'topic' => 'Moved class', 'class_date' => '2098-06-10',
            'start_time' => '09:00', 'end_time' => '10:00', 'status' => 'published'], $changes));
    }

    private function occupied(int $assignment = 1, array $changes = []): ClassModel
    {
        return $this->lesson($assignment, array_replace(['class_date' => '2098-06-11', 'start_time' => '11:00', 'end_time' => '12:00'], $changes));
    }

    private function assertUnchanged(ClassModel $class): void
    {
        $this->assertSame('2098-06-10', $class->fresh()->class_date->format('Y-m-d'));
        $this->assertSame('09:00:00', $class->fresh()->start_time);
        $this->assertSame(0, $class->histories()->count());
    }

    public function test_batch_conflicts_are_checked_outside_the_selected_module_and_without_the_calendar_flag(): void
    {
        $class = $this->lesson();
        $this->occupied();
        foreach ([true, false] as $calendarMove) {
            $this->postJson('/api/classes/'.$class->id.'/reschedule', [...$this->payload, 'calendar_move' => $calendarMove])
                ->assertUnprocessable()->assertJsonValidationErrors('start_time');
            $this->assertUnchanged($class);
        }
    }

    public function test_a_shared_lecturer_blocks_a_move_even_for_a_different_batch(): void
    {
        $class = $this->lesson();
        $class->staff()->attach($this->lecturer->id);
        $other = $this->occupied(2);
        $other->staff()->attach($this->lecturer->id);
        $this->postJson('/api/classes/'.$class->id.'/reschedule', $this->payload)
            ->assertUnprocessable()->assertJsonValidationErrors('staff_ids');
        $this->assertUnchanged($class);
    }

    public function test_parallel_groups_can_move_but_whole_batch_and_same_group_clashes_are_blocked(): void
    {
        $class = $this->lesson(changes: ['group_name' => 'Group A']);
        $other = $this->occupied(changes: ['group_name' => ' group a ']);
        $url = '/api/classes/'.$class->id.'/reschedule';
        $this->postJson($url, $this->payload)->assertUnprocessable()->assertJsonValidationErrors('start_time');
        $other->update(['group_name' => null]);
        $this->postJson($url, $this->payload)->assertUnprocessable()->assertJsonValidationErrors('start_time');
        $other->update(['group_name' => 'Group B']);
        $this->postJson($url, $this->payload)->assertOk()->assertJsonPath('data.group_name', 'Group A');
    }

    public function test_overlaps_are_blocked_but_an_adjacent_class_does_not_block_a_move(): void
    {
        $class = $this->lesson();
        $this->occupied(changes: ['start_time' => '11:30', 'end_time' => '12:30']);
        $url = '/api/classes/'.$class->id.'/reschedule';
        $this->postJson($url, $this->payload)->assertUnprocessable();
        $this->assertUnchanged($class);
        $this->postJson($url, [...$this->payload, 'start_time' => '12:30', 'end_time' => '13:30'])->assertOk();
    }

    public function test_cancelled_postponed_and_deleted_classes_do_not_occupy_resources(): void
    {
        $class = $this->lesson();
        foreach (['cancelled', 'postponed'] as $status) $this->occupied(changes: ['status' => $status]);
        $this->occupied()->delete();
        $this->postJson('/api/classes/'.$class->id.'/reschedule', $this->payload)->assertOk();
    }

    public function test_legacy_venue_conflicts_are_checked_and_no_venue_clears_the_old_room(): void
    {
        $class = $this->lesson(changes: ['venue' => 'Lecture Hall A']);
        $this->occupied(2, ['venue' => ' lecture hall a ']);
        $url = '/api/classes/'.$class->id.'/reschedule';
        $this->postJson($url, $this->payload)->assertUnprocessable()->assertJsonValidationErrors('venue');
        $this->assertUnchanged($class);
        $this->postJson($url, [...$this->payload, 'laboratory_id' => null, 'venue' => null])
            ->assertOk()->assertJsonPath('data.venue', null);
    }

    public function test_moves_cannot_start_in_the_past_on_the_current_day(): void
    {
        $class = $this->lesson();
        $this->postJson('/api/classes/'.$class->id.'/reschedule', [...$this->payload,
            'class_date' => '2026-10-29', 'start_time' => '09:45', 'end_time' => '10:45'])
            ->assertUnprocessable()->assertJsonValidationErrors('start_time');
        $this->assertUnchanged($class);
    }

    public function test_repeated_moves_to_the_same_schedule_do_not_duplicate_history(): void
    {
        $class = $this->lesson();
        $url = '/api/classes/'.$class->id.'/reschedule';
        $this->postJson($url, [...$this->payload, 'class_date' => '2098-06-10', 'start_time' => '09:00', 'end_time' => '10:00'])->assertOk();
        $this->assertSame(0, $class->histories()->count());
        $this->postJson($url, $this->payload)->assertOk()->assertJsonPath('data.status', 'published');
        $this->postJson($url, $this->payload)->assertOk();
        $this->assertSame(1, $class->histories()->count());
    }

    public function test_a_stale_calendar_cannot_overwrite_another_users_move(): void
    {
        $class = $this->lesson();
        $original = ['class_date' => '2098-06-10', 'start_time' => '09:00', 'end_time' => '10:00', 'laboratory_id' => null];
        $class->update(['start_time' => '13:00', 'end_time' => '14:00']);
        $this->postJson('/api/classes/'.$class->id.'/reschedule', [...$this->payload, 'calendar_original' => $original])
            ->assertStatus(409)->assertJsonPath('code', 'CLASS_SCHEDULE_CHANGED')->assertJsonPath('data.start_time', '13:00:00');
        $this->assertSame('13:00:00', $class->fresh()->start_time);
        $this->assertSame(0, $class->histories()->count());
        $this->postJson('/api/classes/'.$class->id.'/reschedule', [...$this->payload,
            'calendar_original' => [...$original, 'start_time' => '13:00', 'end_time' => '14:00']])->assertOk();
        $this->postJson('/api/classes/'.$class->id.'/reschedule', [...$this->payload, 'calendar_original' => []])
            ->assertUnprocessable()->assertJsonValidationErrors('calendar_original');
    }
}
