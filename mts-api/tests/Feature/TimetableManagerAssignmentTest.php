<?php
namespace Tests\Feature;

use App\Models\{Batch, BatchModule, Module, Role, Staff, User};
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class TimetableManagerAssignmentTest extends TestCase
{
    public function test_two_managers_can_be_assigned_removed_and_access_is_scoped(): void
    {
        DB::beginTransaction();
        try {
            $people = collect(range(1, 3))->map(fn ($number) => Staff::create(['first_name' => 'Manager', 'last_name' => (string) $number, 'staff_type' => 'permanent', 'is_active' => true]));
            $admin = User::create(['username' => 'test-' . Str::uuid(), 'name' => 'Admin', 'password' => 'test-password', 'role_id' => Role::firstOrCreate(['name' => 'System Admin'])->id, 'is_active' => true]);
            $manager = User::create(['username' => 'test-' . Str::uuid(), 'name' => 'Second Manager', 'password' => 'test-password', 'role_id' => Role::firstOrCreate(['name' => 'Timetable Manager'])->id, 'staff_id' => $people[1]->id, 'is_active' => true]);
            User::create(['username' => 'registered-' . Str::uuid(), 'name' => 'First Manager', 'password' => 'test-password', 'role_id' => Role::where('name', 'Timetable Manager')->value('id'), 'staff_id' => $people[0]->id, 'is_active' => true]);
            $batch = Batch::create(['code' => 'T-' . Str::random(8), 'batch_number' => 250, 'academic_year' => '2026', 'current_year' => 1]);
            $module = Module::create(['code' => 'T-' . Str::random(8), 'name' => 'Manager Assignment Test']);
            $item = BatchModule::create(['batch_id' => $batch->id, 'module_id' => $module->id, 'co_chair_id' => $people[0]->id, 'status' => 'draft']);
            $this->actingAs($admin, 'sanctum');
            $compact = $this->getJson('/api/batch-modules?manager_assignments=1')->assertOk();
            $entry = collect($compact->json('data'))->firstWhere('id', $item->id);
            $this->assertCount(1, $entry['timetable_managers']);
            $this->assertArrayNotHasKey('representatives', $entry);
            $this->assertArrayNotHasKey('chair', $entry);
            $rep = \App\Models\BatchRepresentative::create(['batch_id' => $batch->id, 'name' => 'Representative Test', 'student_id' => 'TEST-123', 'is_active' => true]);
            $repUser = User::create(['username' => 'rep-' . Str::uuid(), 'name' => 'Representative', 'password' => 'test-password', 'role_id' => Role::where('name', 'Batch Representative')->value('id'), 'is_active' => true]);
            $rep->update(['user_id' => $repUser->id]);
            $item->representatives()->attach($rep->id);
            $repList = $this->getJson('/api/batch-modules?representative_assignments=1')->assertOk();
            $repEntry = collect($repList->json('data'))->firstWhere('id', $item->id);
            $this->assertSame($rep->id, $repEntry['representatives'][0]['id']);
            $this->assertArrayNotHasKey('co_chair', $repEntry);
            $this->assertArrayNotHasKey('timetable_managers', $repEntry);
            $this->getJson('/api/batch-representatives?picker=1&batch_id=' . $batch->id)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $rep->id)->assertJsonMissingPath('data.0.batch');
            $url = "/api/batch-modules/{$item->id}/managers";
            $this->postJson($url, ['manager_ids' => [$people[0]->id, $people[1]->id]])->assertOk()->assertJsonCount(2, 'data.timetable_managers');
            $this->postJson($url, ['manager_ids' => $people->pluck('id')->all()])->assertUnprocessable();
            $this->postJson($url, ['manager_ids' => [$people[0]->id, $people[0]->id]])->assertUnprocessable();
            $this->actingAs($manager, 'sanctum');
            $this->getJson('/api/batch-modules')->assertOk()->assertJsonFragment(['id' => $item->id, 'module_id' => $module->id]);
            $this->getJson("/api/batch-modules/{$item->id}")->assertOk();
            $this->postJson($url, ['manager_ids' => []])->assertForbidden();
            $this->actingAs($admin, 'sanctum');
            $this->postJson($url, ['manager_ids' => [$people[1]->id]])->assertOk()->assertJsonCount(1, 'data.timetable_managers');
            $this->postJson($url, ['manager_ids' => []])->assertUnprocessable()->assertJsonValidationErrors('manager_ids');
            $this->assertEquals($people[1]->id, $item->fresh()->co_chair_id);
            $this->assertNull($item->fresh()->second_manager_id);
            $this->actingAs($manager, 'sanctum');
            $this->getJson("/api/batch-modules/{$item->id}")->assertOk();
        } finally { DB::rollBack(); }
    }

    public function test_staff_picker_returns_limited_results_and_supports_full_name_search(): void
    {
        DB::beginTransaction();
        try {
            $admin = User::create(['username' => 'test-' . Str::uuid(), 'name' => 'Admin', 'password' => 'test-password', 'role_id' => Role::firstOrCreate(['name' => 'Super Admin'])->id, 'is_active' => true]);
            $prefix = 'Picker' . Str::random(8);
            foreach (range(1, 30) as $number) {
                Staff::create(['first_name' => $prefix, 'last_name' => "Person{$number}", 'staff_type' => 'permanent', 'is_active' => true]);
            }
            $this->actingAs($admin, 'sanctum');
            $this->getJson('/api/staff?picker=1&search=' . $prefix)->assertOk()->assertJsonCount(25, 'data')->assertJsonPath('has_more', true)->assertJsonMissingPath('data.0.department');
            $this->getJson('/api/staff?picker=1&search=' . urlencode($prefix . ' Person30'))->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('has_more', false);
        } finally { DB::rollBack(); }
    }
}
