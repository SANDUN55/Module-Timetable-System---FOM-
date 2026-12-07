<?php

namespace Tests\Feature;

use App\Models\{Role, Staff, User};
use App\Support\RolePolicy;
use Illuminate\Support\Facades\{DB, Hash};
use Illuminate\Support\Str;
use Tests\TestCase;

class StaffAccountRolesTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        DB::beginTransaction();
    }

    protected function tearDown(): void
    {
        DB::rollBack();
        parent::tearDown();
    }

    private function account(string $role = 'Super Admin'): User
    {
        return User::create(['username' => 'roles-' . Str::uuid(), 'name' => 'Role Test', 'password' => 'original-password',
            'role_id' => $this->role($role), 'is_active' => true]);
    }

    private function role(string $name): int
    {
        return Role::where('name', $name)->firstOrFail()->id;
    }

    private function staff(): Staff
    {
        return Staff::create(['first_name' => 'Staff', 'last_name' => 'Test', 'staff_code' => Str::random(12), 'staff_type' => 'permanent', 'is_active' => true]);
    }

    public function test_local_creation_hashes_password_supports_multiple_roles_and_blocks_duplicates(): void
    {
        $this->actingAs($this->account(), 'sanctum');
        $staff = $this->staff();
        $data = ['username' => 'local.staff-' . Str::uuid(), 'name' => 'Local Test', 'password' => 'local-password', 'password_confirmation' => 'local-password',
            'email' => Str::uuid().'@example.test', 'staff_id' => $staff->id, 'role_ids' => [$this->role('Lecturer'), $this->role('Timetable Manager')]];
        $response = $this->postJson('/api/users', $data)->assertCreated()->assertJsonPath('data.user_auth', 'm')->assertJsonCount(2, 'data.roles')->assertJsonMissingPath('data.password');
        $user = User::findOrFail($response->json('data.id'));
        $this->assertTrue(Hash::check('local-password', $user->password));
        $this->postJson('/api/users', $data)->assertUnprocessable()->assertJsonValidationErrors('username');
        $data['username'] = 'other-' . Str::uuid();
        $data['email'] = Str::uuid().'@example.test';
        $this->postJson('/api/users', $data)->assertUnprocessable()->assertJsonValidationErrors('staff_id');
        $data['staff_id'] = $this->staff()->id;
        $data['user_auth'] = 'l';
        $this->postJson('/api/users', $data)->assertUnprocessable()->assertJsonValidationErrors('user_auth');
        unset($data['user_auth']);
        $data['role_ids'] = [$this->role('Lecturer'), $this->role('Lecturer')];
        $this->postJson('/api/users', $data)->assertUnprocessable()->assertJsonValidationErrors('role_ids.0');
        $this->postJson('/api/auth/login', ['username' => $user->username, 'password' => 'local-password', 'portal' => 'staff'])->assertOk();
    }

    public function test_assign_staff_creates_external_account_and_repeated_assignment_updates_it(): void
    {
        $this->actingAs($this->account(), 'sanctum');
        $staff = $this->staff();
        $data = ['staff_id' => $staff->id, 'username' => 'external.staff-' . Str::uuid(), 'user_auth' => 'l', 'email' => Str::uuid().'@example.test',
            'role_ids' => [$this->role('Lecturer'), $this->role('Timetable Manager')]];
        $response = $this->postJson('/api/users/assign-staff', $data)->assertCreated()->assertJsonPath('data.user_auth', 'l');
        $user = User::findOrFail($response->json('data.id'));
        $user->createToken('prior-login');
        $this->postJson('/api/users/assign-staff', ['staff_id' => $staff->id, 'role_ids' => [$this->role('Lecturer')]])
            ->assertOk()->assertJsonPath('data.id', $user->id)->assertJsonCount(1, 'data.roles');
        $this->assertSame(1, User::where('staff_id', $staff->id)->count());
        $this->assertSame(1, $user->roles()->count());
        $this->assertSame(1, $user->tokens()->count());
        $this->assertFalse(RolePolicy::allows($user->fresh(), [5]));
        $this->postJson("/api/users/{$user->id}/reset-password", ['password' => 'replacement-password', 'password_confirmation' => 'replacement-password'])
            ->assertUnprocessable()->assertJsonValidationErrors('password');
    }

    public function test_assignment_reuses_unlinked_username_preserves_local_credentials_and_rejects_conflicts(): void
    {
        $this->actingAs($this->account(), 'sanctum');
        $user = $this->account('System Admin');
        $staff = $this->staff();
        $password = $user->password;
        $data = ['staff_id' => $staff->id, 'username' => $user->username, 'user_auth' => 'l', 'role_ids' => [$this->role('Lecturer')]];
        $this->postJson('/api/users/assign-staff', $data)->assertOk()->assertJsonPath('data.id', $user->id)->assertJsonPath('data.user_auth', 'm');
        $this->assertSame($password, $user->fresh()->password);
        $data['staff_id'] = $this->staff()->id;
        $this->postJson('/api/users/assign-staff', $data)->assertUnprocessable()->assertJsonValidationErrors('username');
        $data['staff_id'] = $staff->id;
        $data['username'] = 'different-' . Str::uuid();
        $this->postJson('/api/users/assign-staff', $data)->assertUnprocessable()->assertJsonValidationErrors('username');
    }

    public function test_role_edit_refreshes_access_filters_and_preserves_authenticated_tokens(): void
    {
        $admin = $this->account();
        $user = $this->account('System Admin');
        $staff = $this->staff();
        $user->createToken('prior');
        $this->actingAs($admin, 'sanctum');
        $this->patchJson("/api/users/{$user->id}/roles", ['staff_id' => $staff->id,
            'role_ids' => [$this->role('Lecturer'), $this->role('Timetable Manager')]])->assertOk()->assertJsonCount(2, 'data.roles');
        $this->assertSame(1, $user->tokens()->count());
        $this->assertTrue(RolePolicy::allows($user->fresh(), [5]));
        $ids = $this->getJson('/api/users?role=Timetable%20Manager')->assertOk()->json('data');
        $this->assertContains($user->id, array_column($ids, 'id'));
        $this->patchJson("/api/users/{$admin->id}/roles", ['role_ids' => [$this->role('System Admin')]])->assertUnprocessable();
    }

    public function test_non_admin_cannot_assign_staff_or_edit_roles(): void
    {
        $user = $this->account('Lecturer');
        $this->actingAs($user, 'sanctum');
        $this->postJson('/api/users/assign-staff', [])->assertForbidden();
        $this->patchJson("/api/users/{$user->id}/roles", [])->assertForbidden();
        $this->postJson('/api/users', [])->assertForbidden();
    }

    public function test_inactive_staff_and_missing_role_identity_are_rejected(): void
    {
        $this->actingAs($this->account(), 'sanctum');
        $staff = $this->staff();
        $staff->update(['is_active' => false]);
        $this->postJson('/api/users/assign-staff', ['staff_id' => $staff->id, 'role_ids' => [$this->role('Lecturer')]])->assertUnprocessable();
        $user = $this->account('System Admin');
        $this->patchJson("/api/users/{$user->id}/roles", ['role_ids' => [$this->role('Lecturer')]])->assertUnprocessable()->assertJsonValidationErrors('staff_id');
    }

    public function test_staff_directory_identifies_secondary_timetable_manager_roles(): void
    {
        $admin = $this->account();
        $user = $this->account('Lecturer');
        $staff = $this->staff();
        $user->update(['staff_id' => $staff->id]);
        $user->syncAccountRoles([$this->role('Lecturer'), $this->role('Timetable Manager')]);
        $this->actingAs($admin, 'sanctum');
        $record = collect($this->getJson('/api/staff')->assertOk()->json('data'))->firstWhere('id', $staff->id);
        $this->assertTrue($record['is_timetable_manager']);
        $user->syncAccountRoles([$this->role('Lecturer')]);
        $record = collect($this->getJson('/api/staff')->assertOk()->json('data'))->firstWhere('id', $staff->id);
        $this->assertFalse($record['is_timetable_manager']);
    }
}
