<?php

namespace Tests\Feature;

use App\Models\{ActivityType, Batch, BatchModule, BatchRepresentative, Module, Role, Staff, User};
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class CentralUserWorkflowTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        DB::beginTransaction();
        $this->actingAs($this->user(Role::where('name', 'Super Admin')->value('id')), 'sanctum');
    }

    protected function tearDown(): void
    {
        DB::rollBack();
        parent::tearDown();
    }

    private function user(int $role, ?Staff $staff = null): User
    {
        return User::create(['username' => 'central-'.Str::uuid(), 'name' => 'Test Account', 'password' => 'test-password',
            'role_id' => $role, 'staff_id' => $staff?->id, 'is_active' => true]);
    }

    private function payload(int ...$roles): array
    {
        return ['username' => 'central-'.Str::uuid(), 'name' => 'New Person', 'email' => Str::uuid().'@example.test', 'password' => 'test-password',
            'password_confirmation' => 'test-password', 'role_ids' => $roles];
    }

    private function staff(): Staff
    {
        return Staff::create(['first_name' => 'New', 'last_name' => 'Staff', 'staff_type' => 'permanent', 'is_active' => true]);
    }

    private function batch(): Batch
    {
        return Batch::create(['code' => 'C-'.Str::random(8), 'academic_year' => '2026', 'current_year' => 1]);
    }

    public function test_onboarding_pickers_include_account_links_so_existing_accounts_can_be_disabled(): void
    {
        $free = $this->staff();
        $registered = $this->staff();
        $account = $this->user(6, $registered);
        $account->update(['is_active' => false]);
        $ids = array_column($this->getJson('/api/staff?picker=1&unregistered_only=1')->assertOk()->json('data'), 'id');
        $this->assertContains($free->id, $ids);
        $this->assertNotContains($registered->id, $ids);
        $account->update(['is_active' => true]);
        $this->assertContains($registered->id, array_column($this->getJson('/api/staff?eligibility=lecturer&picker=1')->assertOk()->json('data'), 'id'));
        $people = $this->getJson('/api/staff?picker=1')->assertOk()->json('data');
        $linked = collect($people)->firstWhere('id', $registered->id);
        $this->assertSame($account->id, $linked['user']['id']);
        $batch = $this->batch();
        $freeRep = BatchRepresentative::create(['batch_id' => $batch->id, 'name' => 'Unregistered', 'is_active' => true]);
        $linkedRep = BatchRepresentative::create(['batch_id' => $batch->id, 'name' => 'Registered', 'user_id' => $this->user(7)->id, 'is_active' => true]);
        $ids = array_column($this->getJson('/api/batch-representatives')->assertOk()->json('data'), 'id');
        $this->assertContains($freeRep->id, $ids);
        $this->assertContains($linkedRep->id, $ids);
    }

    public function test_manual_staff_registration_is_atomic_and_becomes_selectable(): void
    {
        $payload = [...$this->payload(6, 5), 'name' => 'Dr. Manual Lecturer', 'staff_profile' => ['title' => 'Dr.', 'first_name' => 'Manual', 'last_name' => 'Lecturer', 'staff_code' => 'C-'.Str::random(8)]];
        $created = $this->postJson('/api/users', $payload)->assertCreated()->assertJsonPath('data.source', 'manual')
            ->assertJsonPath('data.staff.title', 'Dr.')->assertJsonPath('data.name', 'Dr. Manual Lecturer');
        $id = $created->json('data.staff_id');
        $this->assertNotNull($id);
        $this->assertSame('Dr.', Staff::findOrFail($id)->title);
        $this->getJson('/api/staff?lecturers_only=1')->assertJsonFragment(['id' => $id]);
        $this->getJson('/api/staff?eligibility=manager')->assertJsonFragment(['id' => $id]);
        $payload['username'] = 'duplicate-'.Str::uuid();
        $payload['email'] = Str::uuid().'@example.test';
        $this->postJson('/api/users', $payload)->assertUnprocessable()->assertJsonValidationErrors('staff_profile.staff_code');
        $this->assertDatabaseMissing('users', ['username' => $payload['username']]);
    }

    public function test_local_accounts_are_selectable_for_all_operational_roles_with_and_without_staffmed(): void
    {
        $directory = $this->mock(\App\Services\StaffDirectory::class);
        $directory->shouldReceive('refresh')->andReturn(true);
        foreach ([false, true] as $enabled) {
            config(['staff_directory.enabled' => $enabled]);
            $created = $this->postJson('/api/users', [...$this->payload(6, 5, 4),
                'staff_profile' => ['first_name' => 'Picker'.Str::random(8), 'last_name' => 'Local']])->assertCreated();
            $staffId = $created->json('data.staff_id');
            $staff = Staff::findOrFail($staffId);
            $this->assertNull($staff->directory_source_id);
            $this->assertNull($staff->designation);
            $search = urlencode($staff->first_name);
            foreach (['lecturers_only=1', 'eligibility=lecturer', 'eligibility=chair', 'eligibility=manager', 'eligibility=staff',
                'eligibility=manager&picker=1&include_department=1', 'eligibility=chair&picker=1', 'eligibility=lecturer&picker=1', 'picker=1', ''] as $query) {
                $response = $this->getJson('/api/staff?'.$query.'&search='.$search)->assertOk();
                $record = collect($response->json('data'))->firstWhere('id', $staffId);
                $this->assertNotNull($record, 'Local account missing from '.$query.' (directory enabled: '.(int) $enabled.')');
                if ($query === 'eligibility=staff') {
                    foreach ([4, 5, 6] as $role) $this->assertContains($role, $record['eligible_roles']);
                }
            }
            // Use the same IDs returned by the selectors in real assignment endpoints.
            $module = Module::create(['code' => 'P-'.Str::random(8), 'name' => 'Picker regression']);
            $bm = BatchModule::create(['batch_id' => $this->batch()->id, 'module_id' => $module->id, 'status' => 'draft']);
            $this->patchJson('/api/batch-modules/'.$bm->id, ['chair_id' => $staffId])->assertOk();
            $this->postJson('/api/batch-modules/'.$bm->id.'/managers', ['manager_ids' => [$staffId]])->assertOk();
            $this->assignTestReps($bm);
            $activity = ActivityType::create(['code' => 'P-'.Str::random(8), 'name' => 'Picker lecture']);
            $this->postJson('/api/classes', ['batch_module_id' => $bm->id, 'activity_type_id' => $activity->id,
                'topic' => 'Picker regression session', 'class_date' => '2098-06-10', 'start_time' => '09:00', 'end_time' => '10:00', 'staff_ids' => [$staffId]])->assertCreated();
            $account = User::findOrFail($created->json('data.id'));
            $account->syncAccountRoles([6]);
            foreach (['manager', 'chair', 'staff'] as $eligibility) {
                $this->getJson('/api/staff?eligibility='.$eligibility.'&search='.$search)->assertOk()->assertJsonCount(0, 'data');
            }
            $account->update(['is_active' => false]);
            $this->getJson('/api/staff?eligibility=lecturer&search='.$search)->assertOk()->assertJsonCount(0, 'data');
            $account->update(['is_active' => true]);
            $staff->update(['is_active' => false]);
            $this->getJson('/api/staff?eligibility=lecturer&picker=1&search='.$search)->assertOk()->assertJsonCount(0, 'data');
        }
    }

    public function test_representative_registers_centrally_and_cannot_hold_other_roles_or_staff_identity(): void
    {
        $batch = $this->batch();
        $payload = [...$this->payload(7), 'representative_profile' => ['batch_id' => $batch->id, 'student_id' => 'C-'.Str::random(8)]];
        $created = $this->postJson('/api/users', $payload)->assertCreated();
        $user = User::findOrFail($created->json('data.id'));
        $rep = $user->batchRepresentative;
        $this->assertNotNull($rep);
        $this->getJson('/api/batch-representatives?picker=1&batch_id='.$batch->id)->assertJsonFragment(['id' => $rep->id]);
        $this->patchJson('/api/users/'.$user->id.'/roles', ['role_ids' => [7, 6]])->assertUnprocessable()->assertJsonValidationErrors('role_ids');
        $this->patchJson('/api/users/'.$user->id.'/identity', ['staff_id' => $this->staff()->id])->assertUnprocessable();
        $this->postJson('/api/users', [...$this->payload(7, 2), 'representative_id' => $rep->id])->assertUnprocessable();
        $this->postJson('/api/users/assign-staff', ['staff_id' => $this->staff()->id, 'role_ids' => [7], 'username' => 'bad'])->assertUnprocessable();
        $payload['username'] = 'duplicate-'.Str::uuid();
        $payload['email'] = Str::uuid().'@example.test';
        $this->postJson('/api/users', $payload)->assertUnprocessable()->assertJsonValidationErrors('representative_profile.student_id');
        $this->assertDatabaseMissing('users', ['username' => $payload['username']]);
        $user->update(['is_active' => false]);
        $this->getJson('/api/batch-representatives?picker=1&batch_id='.$batch->id)->assertJsonCount(0, 'data');
    }

    public function test_local_staff_department_is_optional_and_can_be_assigned_changed_and_cleared(): void
    {
        $department = \App\Models\Department::create(['code' => 'DP-'.Str::random(8), 'name' => 'Department '.Str::random(8), 'is_active' => true]);
        $created = $this->postJson('/api/users', [...$this->payload(4, 5, 6),
            'staff_profile' => ['first_name' => 'Department', 'last_name' => 'Test']])->assertCreated();
        $id = $created->json('data.id');
        $staffId = $created->json('data.staff_id');
        $this->assertNull($created->json('data.staff.department_id'));
        $this->assertNull($created->json('data.staff.staff_code'));
        $url = '/api/users/'.$id.'/roles';
        $this->patchJson($url, ['role_ids' => [4, 5, 6], 'department_id' => $department->id])->assertOk()
            ->assertJsonPath('data.staff.department.name', $department->name);
        foreach (['lecturer', 'manager', 'chair', 'staff'] as $role) {
            $staff = collect($this->getJson('/api/staff?eligibility='.$role)->assertOk()->json('data'))->firstWhere('id', $staffId);
            $this->assertSame($department->name, $staff['department']['name']);
        }
        $this->patchJson($url, ['role_ids' => [4, 5, 6]])->assertOk()->assertJsonPath('data.staff.department_id', $department->id);
        $this->patchJson($url, ['role_ids' => [4, 5, 6], 'department_id' => 0])->assertUnprocessable();
        $this->patchJson($url, ['role_ids' => [4, 5, 6], 'department_id' => null])->assertOk()->assertJsonPath('data.staff.department_id', null);
        $staff = collect($this->getJson('/api/staff?eligibility=manager&picker=1&include_department=1&search=Department')->assertOk()->json('data'))->firstWhere('id', $staffId);
        $this->assertNotNull($staff);
        $this->assertNull($staff['department']);
        $this->postJson('/api/users/assign-staff', ['staff_id' => $staffId, 'role_ids' => [4, 5, 6], 'department_id' => $department->id])->assertOk()
            ->assertJsonPath('data.staff.department_id', $department->id);
        $this->postJson('/api/users', [...$this->payload(6), 'staff_profile' => [
            'first_name' => 'Assigned', 'last_name' => 'At creation', 'department_id' => $department->id]])->assertCreated()
            ->assertJsonPath('data.staff.department.name', $department->name);
        Staff::findOrFail($staffId)->update(['directory_source_id' => 2000000000]);
        $this->patchJson($url, ['role_ids' => [4, 5, 6], 'department_id' => null])->assertUnprocessable()->assertJsonValidationErrors('department_id');
        $this->assertSame($department->id, Staff::findOrFail($staffId)->department_id);
    }

    public function test_operational_api_rejects_unregistered_wrong_role_and_disabled_people(): void
    {
        $staff = $this->staff();
        $batch = $this->batch();
        $module = Module::create(['code' => 'C-'.Str::random(8), 'name' => 'Central Test']);
        $bm = BatchModule::create(['batch_id' => $batch->id, 'module_id' => $module->id, 'status' => 'draft']);
        $activity = ActivityType::create(['code' => 'C-'.Str::random(8), 'name' => 'Central Activity']);
        $class = ['batch_module_id' => $bm->id, 'activity_type_id' => $activity->id, 'topic' => 'Test',
            'class_date' => '2098-06-10', 'start_time' => '09:00', 'end_time' => '10:00', 'staff_ids' => [$staff->id]];
        $this->postJson('/api/classes', $class)->assertUnprocessable()->assertJsonValidationErrors('staff_ids.0');
        $this->postJson('/api/batch-modules/'.$bm->id.'/managers', ['manager_ids' => [$staff->id]])->assertUnprocessable();
        $user = $this->user(6, $staff);
        $this->assignTestReps($bm);
        $this->postJson('/api/classes', $class)->assertCreated();
        $this->postJson('/api/batch-modules/'.$bm->id.'/managers', ['manager_ids' => [$staff->id]])->assertUnprocessable();
        $this->patchJson('/api/batch-modules/'.$bm->id, ['chair_id' => $staff->id])->assertUnprocessable();
        $user->update(['is_active' => false]);
        $this->postJson('/api/classes', $class)->assertUnprocessable();
        $this->assertNotContains($staff->id, array_column($this->getJson('/api/staff?lecturers_only=1')->json('data'), 'id'));
        $rep = BatchRepresentative::create(['batch_id' => $batch->id, 'name' => 'Legacy', 'is_active' => true]);
        $url = '/api/batch-modules/'.$bm->id.'/representatives';
        $this->postJson($url, ['representative_ids' => [$rep->id]])->assertUnprocessable();
        $rep->update(['user_id' => $this->user(7)->id]);
        $this->postJson($url, ['representative_ids' => [$rep->id]])->assertOk();
        $other = $this->batch();
        $this->patchJson('/api/batch-representatives/'.$rep->id, ['batch_id' => $other->id])->assertUnprocessable();
        $this->postJson('/api/batch-representatives', ['batch_id' => $batch->id, 'user_id' => $user->id, 'name' => 'Bypass'])->assertUnprocessable();
        $this->actingAs($this->user(6), 'sanctum');
        $this->postJson('/api/users', $this->payload(2))->assertForbidden();
        $this->postJson($url, ['representative_ids' => []])->assertForbidden();
    }

    public function test_historical_assignments_survive_edits_but_cannot_be_selected_for_new_records(): void
    {
        $staff = $this->staff();
        $staff->update(['is_active' => false]);
        $batch = $this->batch();
        $module = Module::create(['code' => 'H-'.Str::random(8), 'name' => 'Historical']);
        $bm = BatchModule::create(['batch_id' => $batch->id, 'module_id' => $module->id, 'chair_id' => $staff->id, 'co_chair_id' => $staff->id, 'status' => 'draft']);
        $this->patchJson('/api/batch-modules/'.$bm->id, ['chair_id' => $staff->id, 'co_chair_id' => $staff->id, 'start_date' => '2098-01-01'])->assertOk();
        $activity = ActivityType::create(['code' => 'H-'.Str::random(8), 'name' => 'Historical']);
        $class = \App\Models\ClassModel::create(['batch_module_id' => $bm->id, 'activity_type_id' => $activity->id, 'topic' => 'Old', 'class_date' => '2098-06-10', 'start_time' => '09:00', 'end_time' => '10:00', 'status' => 'draft']);
        $class->staff()->attach($staff->id);
        $this->patchJson('/api/classes/'.$class->id, ['topic' => 'Updated', 'staff_ids' => [$staff->id]])->assertOk();
        $this->getJson('/api/classes/'.$class->id)->assertJsonPath('data.staff.0.id', $staff->id);
        $this->postJson('/api/classes', ['batch_module_id' => $bm->id, 'activity_type_id' => $activity->id, 'topic' => 'New', 'class_date' => '2098-06-11', 'start_time' => '09:00', 'end_time' => '10:00', 'staff_ids' => [$staff->id]])->assertUnprocessable();
    }

    public function test_uniqueness_migration_refuses_legacy_duplicates_without_changing_records(): void
    {
        if (DB::connection()->getDriverName() !== 'sqlite') {
            $this->markTestSkipped('This DDL rollback test requires the isolated SQLite test database.');
        }
        $migration = require database_path('migrations/2026_10_15_200000_enforce_account_identity_uniqueness.php');
        $migration->down();
        $staff = $this->staff();
        $one = $this->user(6, $staff);
        $two = $this->user(6, $staff);
        try {
            $migration->up();
            $this->fail('Duplicate legacy links must stop migration.');
        } catch (\RuntimeException $exception) {
            $this->assertStringContainsString('Resolve duplicate users.staff_id', $exception->getMessage());
        }
        $this->assertSame($staff->id, $one->fresh()->staff_id);
        $this->assertSame($staff->id, $two->fresh()->staff_id);
        // SQLite DDL is rolled back by this test's transaction.
    }
}
