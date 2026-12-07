<?php

namespace Tests\Feature;

use App\Models\{Batch, BatchModule, Module, Role, Staff, User};
use App\Services\DeanAssignment;
use App\Support\{AcademicPermissions, RolePolicy};
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Tests\TestCase;

class DeanAccessTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        DB::beginTransaction();
        AcademicPermissions::sync();
        config(['staff_directory.enabled' => false]);
        Queue::fake();
    }

    protected function tearDown(): void
    {
        DB::rollBack();
        parent::tearDown();
    }

    private function user(string $role = 'Lecturer', bool $staff = true): User
    {
        $person = $staff ? Staff::create(['first_name' => 'Dean', 'last_name' => Str::random(8), 'email' => 'private@example.test',
            'staff_type' => 'temporary', 'is_active' => true]) : null;
        return User::create(['username' => 'dean-'.Str::random(12), 'name' => 'Dean test', 'email' => 'dean@example.test',
            'password' => 'test-password', 'role_id' => Role::where('name', $role)->value('id'), 'staff_id' => $person?->id, 'is_active' => true]);
    }

    private function dean(): User
    {
        $super = $this->user('Super Admin');
        $user = $this->user();
        app(DeanAssignment::class)->change($super, $user->id, null, false);
        // Multi-role accounts must choose Dean, just as the real role switcher does.
        $user = $user->fresh();
        $token = $user->createToken('Dean test', ['active-role:'.DeanAssignment::roleIds()[0]]);
        $this->withHeader('Authorization', 'Bearer '.$token->plainTextToken);
        return $user;
    }

    public function test_sensitive_apis_are_super_only_even_with_stale_system_grants(): void
    {
        $system = $this->user('System Admin');
        $role = $system->role;
        $role->permissions()->syncWithoutDetaching(\Spatie\Permission\Models\Permission::whereIn('name', RolePolicy::sensitivePermissions())->pluck('id'));
        $this->actingAs($system, 'sanctum');
        foreach (['users', 'roles', 'staff', 'dean', 'notification-settings', 'notification-mail-status'] as $path) $this->getJson('/api/'.$path)->assertForbidden();
        foreach (['users', 'staff', 'dean'] as $path) $this->postJson('/api/'.$path, [])->assertForbidden();
        $this->patchJson('/api/users/999999999', ['email' => 'test@example.test'])->assertForbidden();
        $this->getJson('/api/staff/999999999')->assertForbidden();
        $this->putJson('/api/notification-settings/global', [])->assertForbidden();
        $this->getJson('/api/staff-options')->assertOk();
        $this->getJson('/api/batches')->assertOk();
        $this->postJson('/api/classes', [])->assertUnprocessable();
        $super = $this->user('Super Admin');
        $this->actingAs($super, 'sanctum');
        $this->patchJson('/api/users/'.$super->id.'/roles', ['role_ids' => [Role::where('name', 'System Admin')->value('id')], 'staff_id' => $super->staff_id])->assertUnprocessable();
        foreach (['users', 'roles', 'staff', 'dean', 'notification-settings'] as $path) $this->getJson('/api/'.$path)->assertOk();
        $this->postJson('/api/staff', ['first_name' => 'New', 'last_name' => 'Staff', 'staff_type' => 'temporary'])->assertCreated();
        $this->postJson('/api/users', ['username' => 'created-'.Str::random(8), 'name' => 'New user', 'email' => 'new@example.test',
            'password' => 'test-password', 'password_confirmation' => 'test-password', 'role_ids' => [Role::where('name', 'System Admin')->value('id')]])->assertCreated();
    }

    public function test_single_dean_disabled_dean_atomic_replacement_and_generic_bypass(): void
    {
        $super = $this->user('Super Admin');
        $first = $this->user(); $second = $this->user();
        $this->actingAs($super, 'sanctum');
        $this->postJson('/api/dean', ['user_id' => $first->id])->assertCreated();
        $first->update(['is_active' => false]);
        $this->postJson('/api/dean', ['user_id' => $second->id])->assertUnprocessable()->assertJsonValidationErrors('user_id');
        $this->patchJson('/api/users/'.$second->id.'/roles', ['role_ids' => [...$second->assignedRoles()->pluck('id')->all(), ...DeanAssignment::roleIds()], 'staff_id' => $second->staff_id])->assertUnprocessable();
        $this->actingAs($this->user('System Admin'), 'sanctum');
        $this->patchJson('/api/users/'.$first->id.'/roles', ['role_ids' => [Role::where('name', 'Lecturer')->value('id')], 'staff_id' => $first->staff_id])->assertForbidden();
        $this->actingAs($super, 'sanctum');
        $this->putJson('/api/dean', ['user_id' => $second->id, 'current_user_id' => $second->id])->assertUnprocessable();
        $this->assertSame($first->id, DeanAssignment::current()->sole()->id);
        $this->putJson('/api/dean', ['user_id' => $second->id, 'current_user_id' => $first->id])->assertOk();
        $this->assertSame($second->id, DeanAssignment::current()->sole()->id);
        $this->deleteJson('/api/dean', ['current_user_id' => $second->id])->assertOk();
        $this->assertSame(0, DeanAssignment::current()->count());
    }

    public function test_super_can_add_external_dean_in_user_roles_and_second_assignment_rolls_back(): void
    {
        $this->actingAs($this->user('Super Admin'), 'sanctum');
        $staff = Staff::create(['first_name' => 'External', 'last_name' => 'Dean', 'staff_type' => 'temporary', 'is_active' => true]);
        $payload = ['staff_id' => $staff->id, 'username' => 'external-dean-'.Str::random(8), 'user_auth' => 'l',
            'email' => 'external-dean@example.test', 'role_ids' => [DeanAssignment::roleIds()[0]]];
        $created = $this->postJson('/api/users/assign-staff', $payload)->assertCreated()
            ->assertJsonPath('data.user_auth', 'l')->assertJsonCount(1, 'data.roles')->json('data');
        $this->assertSame($created['id'], DeanAssignment::current()->sole()->id);
        $password = User::findOrFail($created['id'])->password;
        $second = Staff::create(['first_name' => 'Second', 'last_name' => 'Candidate', 'staff_type' => 'temporary', 'is_active' => true]);
        $secondPayload = [...$payload, 'staff_id' => $second->id, 'username' => 'second-dean-'.Str::random(8)];
        $before = User::count();
        $this->postJson('/api/users/assign-staff', $secondPayload)->assertUnprocessable()->assertJsonValidationErrors('user_id');
        $this->assertSame($before, User::count());
        $this->assertDatabaseMissing('users', ['username' => $secondPayload['username']]);
        $lecturerId = Role::where('name', 'Lecturer')->value('id');
        $this->patchJson('/api/users/'.$created['id'].'/roles', ['role_ids' => [$lecturerId]])->assertOk();
        $this->assertSame(0, DeanAssignment::current()->count());
        $this->assertSame($password, User::findOrFail($created['id'])->password);
        $secondPayload['role_ids'] = [$lecturerId];
        $secondId = $this->postJson('/api/users/assign-staff', $secondPayload)->assertCreated()->json('data.id');
        $this->patchJson('/api/users/'.$secondId.'/roles', ['role_ids' => [DeanAssignment::roleIds()[0]]])->assertOk()
            ->assertJsonPath('data.user_auth', 'l')->assertJsonCount(1, 'data.roles');
        $this->assertSame($secondId, DeanAssignment::current()->sole()->id);
    }

    public function test_failed_replacement_preserves_old_dean_and_migration_is_repeatable(): void
    {
        $super = $this->user('Super Admin'); $first = $this->user(); $invalid = $this->user('Lecturer', false);
        app(DeanAssignment::class)->change($super, $first->id, null, false);
        $this->actingAs($super, 'sanctum');
        $this->putJson('/api/dean', ['user_id' => $invalid->id, 'current_user_id' => $first->id])->assertUnprocessable();
        $before = Role::get(['id', 'name'])->toArray();
        AcademicPermissions::sync(); AcademicPermissions::sync();
        $this->assertSame($before, Role::get(['id', 'name'])->toArray());
        $this->assertSame($first->id, DeanAssignment::current()->sole()->id);
    }

    public function test_stale_generic_role_edits_cannot_reintroduce_replaced_dean(): void
    {
        $super = $this->user('Super Admin'); $old = $this->user(); $new = $this->user();
        $service = app(DeanAssignment::class);
        $service->change($super, $old->id, null, false);
        $stale = $old->fresh(['role', 'roles']);
        $staleRoles = $stale->assignedRoles()->pluck('id')->all();
        $service->change($super, $new->id, $old->id, true);
        try {
            $stale->syncAccountRoles($staleRoles);
            $this->fail('A stale role editor must not restore a replaced Dean.');
        } catch (\Illuminate\Validation\ValidationException $expected) {
            $this->assertArrayHasKey('role_ids', $expected->errors());
        }
        $this->assertSame($new->id, DeanAssignment::current()->sole()->id);
    }

    public function test_legacy_primary_only_dean_is_preserved_and_can_be_removed(): void
    {
        $super = $this->user('Super Admin'); $legacy = $this->user();
        DB::table('users')->where('id', $legacy->id)->update(['role_id' => DeanAssignment::roleIds()[0]]);
        AcademicPermissions::sync();
        $this->assertSame($legacy->id, DeanAssignment::current()->sole()->id);
        app(DeanAssignment::class)->change($super, null, $legacy->id, true);
        $this->assertNull($legacy->fresh()->role_id);
        $this->assertSame(0, DeanAssignment::current()->count());
    }

    public function test_operator_bootstrap_is_idempotent_and_rejects_unknown_disabled_and_representative_users(): void
    {
        $user = $this->user('System Admin');
        $before = $user->password;
        $this->artisan('users:grant-super-admin', ['username' => $user->username])->assertSuccessful();
        $this->artisan('users:grant-super-admin', ['username' => $user->username])->assertSuccessful();
        $fresh = $user->fresh();
        $this->assertSame([RolePolicy::SUPER_ADMIN, RolePolicy::SYSTEM_ADMIN], collect(RolePolicy::roleIds($fresh))->sort()->values()->all());
        $this->assertSame(2, $fresh->roles()->count());
        $this->assertSame($before, $fresh->password);
        $this->artisan('users:grant-super-admin', ['username' => 'unknown-'.Str::random(10)])->assertFailed();
        $disabled = $this->user('System Admin'); $disabled->update(['is_active' => false]);
        $this->artisan('users:grant-super-admin', ['username' => $disabled->username])->assertFailed();
        $representative = $this->user('Batch Representative', false);
        $this->artisan('users:grant-super-admin', ['username' => $representative->username])->assertFailed();
        $this->assertSame([RolePolicy::SYSTEM_ADMIN], RolePolicy::roleIds($disabled->fresh()));
        $this->assertSame([RolePolicy::BATCH_REPRESENTATIVE], RolePolicy::roleIds($representative->fresh()));
    }

    public function test_dean_academic_crud_and_read_only_boundaries(): void
    {
        $this->dean();
        $batch = $this->postJson('/api/batches', ['code' => 'DN-'.Str::random(5), 'batch_number' => 987, 'academic_year' => '2026'])->assertCreated()->json('data');
        $this->getJson('/api/batches/'.$batch['id'])->assertOk();
        $this->patchJson('/api/batches/'.$batch['id'], ['academic_year' => '2027'])->assertOk();
        foreach (['phases', 'strands'] as $path) {
            $record = $this->postJson('/api/'.$path, ['code' => 'DN-'.Str::random(4), 'name' => 'Dean academic'])->assertCreated()->json('data');
            $this->patchJson('/api/'.$path.'/'.$record['id'], ['name' => 'Updated', 'is_active' => false])->assertOk();
            $this->deleteJson('/api/'.$path.'/'.$record['id'])->assertOk();
        }
        $this->deleteJson('/api/batches/'.$batch['id'])->assertOk();
        foreach (['users', 'roles', 'staff', 'notification-settings', 'dean'] as $path) $this->getJson('/api/'.$path)->assertForbidden();
        $this->getJson('/api/classes')->assertOk();
        // The sidebar's read-only laboratory calendar must have its API dependencies.
        $this->getJson('/api/laboratories/available')->assertUnprocessable()->assertJsonValidationErrors('class_date');
        $this->postJson('/api/classes', [])->assertForbidden();
        $this->postJson('/api/holidays', [])->assertForbidden();
        $this->postJson('/api/modules', [])->assertForbidden();
        $this->getJson('/api/lecturer-hours')->assertOk();
        $this->getJson('/api/staff-options?eligibility=lecturer')->assertOk();
        foreach ($this->getJson('/api/staff-options?eligibility=lecturer')->json('data') as $person) {
            foreach (['email', 'user', 'user_auth', 'directory_source_id'] as $key) $this->assertArrayNotHasKey($key, $person);
        }
    }

    public function test_dean_can_create_and_reassign_convenor_without_class_or_notification_access(): void
    {
        $this->dean();
        $chair = $this->user('Module Chair'); $newChair = $this->user('Module Chair'); $manager = $this->user('Timetable Manager');
        $batch = Batch::create(['code' => 'DN-'.Str::random(5), 'batch_number' => 986, 'academic_year' => '2026']);
        $module = Module::create(['code' => 'DN-'.Str::random(5), 'name' => 'Dean module', 'is_active' => true]);
        $assignment = $this->postJson('/api/batch-modules', ['batch_id' => $batch->id, 'module_id' => $module->id,
            'chair_id' => $chair->staff_id, 'co_chair_id' => $manager->staff_id, 'start_date' => '2098-01-01', 'end_date' => '2098-02-01', 'representative_ids' => []])->assertCreated()->json('data');
        $this->patchJson('/api/batch-modules/'.$assignment['id'], ['chair_id' => $newChair->staff_id])->assertOk();
        $this->assertSame($newChair->staff_id, BatchModule::find($assignment['id'])->chair_id);
        $this->patchJson('/api/batch-modules/'.$assignment['id'], ['status' => 'published'])->assertUnprocessable();
        $this->postJson('/api/batch-modules/'.$assignment['id'].'/publish')->assertForbidden();
        $this->postJson('/api/batch-modules/'.$assignment['id'].'/managers', [])->assertForbidden();
        $this->deleteJson('/api/batch-modules/'.$assignment['id'])->assertOk();
    }
}
