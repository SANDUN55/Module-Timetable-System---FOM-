<?php

namespace Tests\Feature;

use App\Models\{ActivityType, Batch, BatchModule, ClassModel, Module, Role, Staff, User};
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class GroupClassTest extends TestCase
{
    public function test_group_sessions_are_validated_and_created_with_existing_permissions(): void
    {
        DB::beginTransaction();
        try {
            $staff = Staff::create(['first_name' => 'Group', 'last_name' => 'Lecturer', 'staff_type' => 'permanent', 'is_active' => true]);
            $admin = User::create(['username' => 'group-' . Str::uuid(), 'name' => 'Admin', 'password' => 'test-password', 'role_id' => Role::firstOrCreate(['name' => 'System Admin'])->id, 'is_active' => true]);
            $manager = User::create(['username' => 'group-' . Str::uuid(), 'name' => 'Manager', 'password' => 'test-password', 'role_id' => Role::firstOrCreate(['name' => 'Timetable Manager'])->id, 'staff_id' => $staff->id, 'is_active' => true]);
            $manager->syncAccountRoles([$manager->role_id, Role::where('name', 'Lecturer')->value('id')]);
            $batch = Batch::create(['code' => 'G-' . Str::random(8), 'batch_number' => 250, 'academic_year' => '2026', 'current_year' => 1]);
            $module = Module::create(['code' => 'G-' . Str::random(8), 'name' => 'Group Test']);
            $bm = BatchModule::create(['batch_id' => $batch->id, 'module_id' => $module->id, 'status' => 'draft']);
            $activity = ActivityType::create(['code' => 'G-' . Str::random(8), 'name' => 'Group Activity', 'is_active' => true]);
            $group = ['group_name' => 'Group A', 'class_date' => '2098-06-10', 'start_time' => '09:00', 'end_time' => '10:00', 'venue' => 'Room A', 'staff_ids' => [$staff->id]];
            $payload = ['batch_module_id' => $bm->id, 'activity_type_id' => $activity->id, 'topic' => 'Shared topic', 'groups' => [$group, array_replace($group, ['group_name' => 'Group B', 'start_time' => '11:00', 'end_time' => '12:00', 'venue' => 'Room B', 'staff_ids' => []])]];
            $manager->withAccessToken(new \Laravel\Sanctum\PersonalAccessToken(['abilities' => ['active-role:'.$manager->role_id]]));
            $this->actingAs($manager, 'sanctum');
            $this->postJson('/api/classes', $payload)->assertForbidden();
            $bm->update(['co_chair_id' => $staff->id]);
            $this->postJson('/api/classes', $payload)->assertUnprocessable();
            $this->assignTestReps($bm);
            $this->postJson('/api/classes', $payload)->assertCreated()->assertJsonCount(2, 'data')->assertJsonPath('data.0.status', 'draft')->assertJsonPath('data.1.topic', 'Shared topic')->assertJsonPath('data.1.venue', 'Room B')->assertJsonCount(1, 'data.0.staff')->assertJsonCount(0, 'data.1.staff');
            $this->actingAs($admin, 'sanctum');
            $count = ClassModel::where('batch_module_id', $bm->id)->count();
            $invalid = $payload;
            $invalid['groups'][1]['end_time'] = '10:00';
            $this->postJson('/api/classes', $invalid)->assertUnprocessable()->assertJsonValidationErrors('groups.1.end_time');
            $invalid = $payload;
            $invalid['groups'] = array_map(fn ($number) => array_replace($group, [
                'group_name' => "Group $number", 'venue' => "Room $number", 'staff_ids' => [],
            ]), range(1, 31));
            $atLimit = $invalid;
            array_pop($atLimit['groups']);
            $this->postJson('/api/classes', $invalid)->assertUnprocessable()->assertJsonValidationErrors('groups');
            $invalid['groups'] = [];
            $this->postJson('/api/classes', $invalid)->assertUnprocessable();
            $invalid = $payload;
            $invalid['groups'][0]['staff_ids'] = [$staff->id, $staff->id];
            $this->postJson('/api/classes', $invalid)->assertUnprocessable()->assertJsonValidationErrors('groups.0.staff_ids');
            $invalid['groups'] = [$group, $group];
            $this->postJson('/api/classes', $invalid)->assertUnprocessable()->assertJsonValidationErrors('groups.0.group_name');
            $this->assertSame($count, ClassModel::where('batch_module_id', $bm->id)->count());
            $this->postJson('/api/classes', $atLimit)->assertCreated()->assertJsonCount(30, 'data');
            unset($payload['groups']);
            $this->postJson('/api/classes', array_merge($payload, $group))->assertCreated()->assertJsonPath('data.topic', 'Shared topic');
        } finally {
            DB::rollBack();
        }
    }
}
