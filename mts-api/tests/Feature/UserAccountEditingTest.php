<?php

namespace Tests\Feature;

use App\Models\{Batch, BatchRepresentative, Role, Staff, User};
use App\Support\RolePolicy;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class UserAccountEditingTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        DB::beginTransaction();
        $this->actingAs($this->account('Super Admin'), 'sanctum');
    }

    protected function tearDown(): void
    {
        DB::rollBack();
        parent::tearDown();
    }

    private function role(string $name): int
    {
        return Role::where('name', $name)->firstOrFail()->id;
    }

    private function account(string $role): User
    {
        return User::create(['username' => 'edit-'.Str::uuid(), 'name' => 'Original Name',
            'email' => Str::uuid().'@example.test', 'password' => 'original-password',
            'role_id' => $this->role($role), 'is_active' => true]);
    }

    private function representative(): array
    {
        $user = $this->account('Batch Representative');
        $batch = Batch::create(['code' => 'E-'.Str::random(8), 'academic_year' => '2026', 'current_year' => 1]);
        $representative = BatchRepresentative::create(['batch_id' => $batch->id, 'user_id' => $user->id,
            'name' => 'Student Representative', 'student_id' => 'E-'.Str::random(8), 'is_active' => true]);
        return [$user, $representative];
    }

    public function test_representative_cannot_replace_its_role_even_when_explicitly_unlinking_the_student(): void
    {
        [$user, $representative] = $this->representative();
        $user->createToken('existing-session');
        foreach (['Super Admin', 'System Admin', 'Manager', 'Module Chair', 'Timetable Manager', 'Lecturer'] as $role) {
            $this->patchJson('/api/users/'.$user->id.'/roles', [
                'role_ids' => [$this->role($role)], 'representative_id' => null, 'staff_id' => null,
            ])->assertUnprocessable()->assertJsonValidationErrors('role_ids');
        }
        $this->patchJson('/api/users/'.$user->id.'/roles', [
            'role_id' => $this->role('Super Admin'), 'representative_id' => null,
        ])->assertUnprocessable()->assertJsonValidationErrors('role_ids');
        $this->assertSame([7], RolePolicy::roleIds($user->fresh()));
        $this->assertSame($user->id, $representative->fresh()->user_id);
        $this->assertNull($user->fresh()->staff_id);
        $this->assertSame(1, $user->tokens()->count());
    }

    public function test_representative_cannot_be_converted_through_staff_onboarding(): void
    {
        [$user, $representative] = $this->representative();
        $staff = Staff::create(['first_name' => 'Unlinked', 'last_name' => 'Staff', 'staff_type' => 'temporary', 'is_active' => true]);
        $this->postJson('/api/users/assign-staff', ['username' => $user->username, 'staff_id' => $staff->id,
            'representative_id' => null, 'role_ids' => [$this->role('Lecturer')]])
            ->assertUnprocessable()->assertJsonValidationErrors('role_ids');
        $this->assertSame([7], RolePolicy::roleIds($user->fresh()));
        $this->assertNull($user->fresh()->staff_id);
        $this->assertSame($user->id, $representative->fresh()->user_id);
        $this->assertSame(0, User::where('staff_id', $staff->id)->count());
    }

    public function test_a_legacy_representative_role_without_a_student_link_is_still_locked(): void
    {
        $user = $this->account('Batch Representative');
        $this->patchJson('/api/users/'.$user->id.'/roles', ['role_ids' => [$this->role('System Admin')]])
            ->assertUnprocessable()->assertJsonValidationErrors('role_ids');
        $this->assertSame([7], RolePolicy::roleIds($user->fresh()));
    }

    public function test_a_linked_representative_is_protected_even_when_its_legacy_primary_role_is_incorrect(): void
    {
        [$user, $representative] = $this->representative();
        $user->update(['role_id' => $this->role('System Admin')]);
        $this->patchJson('/api/users/'.$user->id.'/roles', [
            'role_ids' => [$this->role('Super Admin')], 'representative_id' => null,
        ])->assertUnprocessable()->assertJsonValidationErrors('role_ids');
        $this->assertSame($user->id, $representative->fresh()->user_id);
    }

    public function test_representative_role_can_be_retained_but_not_combined_with_another_role(): void
    {
        [$user, $representative] = $this->representative();
        $this->patchJson('/api/users/'.$user->id.'/roles', ['role_ids' => [$this->role('Batch Representative')]])
            ->assertOk()->assertJsonCount(1, 'data.roles');
        $this->patchJson('/api/users/'.$user->id.'/roles', ['role_ids' => [$this->role('Batch Representative'), $this->role('System Admin')]])
            ->assertUnprocessable()->assertJsonValidationErrors('role_ids');
        $this->assertSame($user->id, $representative->fresh()->user_id);
    }

    public function test_admin_can_edit_details_without_changing_credentials_access_or_links(): void
    {
        [$user, $representative] = $this->representative();
        $user->createToken('existing-session');
        $password = $user->password;
        $username = $user->username;
        $this->patchJson('/api/users/'.$user->id, ['name' => 'Updated Name', 'email' => 'updated-'.Str::uuid().'@example.test',
            'role_ids' => [$this->role('Super Admin')], 'role_id' => $this->role('Super Admin'),
            'staff_id' => 999999, 'representative_id' => null, 'password' => 'replacement-password', 'user_auth' => 'l', 'is_active' => false])
            ->assertOk()->assertJsonPath('data.name', 'Updated Name')->assertJsonCount(1, 'data.roles')
            ->assertJsonMissingPath('data.password');
        $fresh = $user->fresh();
        $this->assertSame([7], RolePolicy::roleIds($fresh));
        $this->assertSame($password, $fresh->password);
        $this->assertSame($username, $fresh->username);
        $this->assertSame('m', $fresh->user_auth);
        $this->assertTrue($fresh->is_active);
        $this->assertNull($fresh->staff_id);
        $this->assertSame($user->id, $representative->fresh()->user_id);
        $this->assertSame(1, $user->tokens()->count());
    }

    public function test_details_validate_names_and_emails_and_allow_shared_addresses(): void
    {
        $user = $this->account('System Admin');
        $other = $this->account('System Admin');
        $url = '/api/users/'.$user->id;
        foreach (['', str_repeat('n', 256)] as $name) {
            $this->patchJson($url, ['name' => $name])->assertUnprocessable()->assertJsonValidationErrors('name');
        }
        $this->patchJson($url, ['name' => 'Should Not Save', 'email' => 'not-an-email'])
            ->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->assertSame('Original Name', $user->fresh()->name);
        $this->patchJson($url, ['name' => 'Shared Email User', 'email' => $other->email])
            ->assertOk()->assertJsonPath('data.email', $other->email);
        $this->assertSame(2, User::where('email', $other->email)->count());
        $this->patchJson($url, ['name' => 'Valid Name', 'email' => $user->email])->assertOk();
        $this->patchJson($url, ['email' => null])->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->assertSame($user->email, $user->fresh()->email);
        $this->assertSame('Valid Name', $user->fresh()->name);
        $this->patchJson($url, [])->assertUnprocessable()->assertJsonValidationErrors('email');
    }

    public function test_external_account_details_can_be_updated_without_changing_its_authentication(): void
    {
        $user = $this->account('System Admin');
        $user->update(['user_auth' => 'l']);
        $this->patchJson('/api/users/'.$user->id, ['name' => 'External Display Name', 'email' => $user->email])
            ->assertOk()->assertJsonPath('data.user_auth', 'l')->assertJsonPath('data.name', 'External Display Name');
    }

    public function test_an_admin_can_update_their_own_details_without_revoking_their_session(): void
    {
        $admin = $this->account('Super Admin');
        $admin->createToken('existing-session');
        $this->actingAs($admin, 'sanctum')->patchJson('/api/users/'.$admin->id, ['name' => 'Updated Administrator', 'email' => $admin->email])
            ->assertOk()->assertJsonPath('data.name', 'Updated Administrator');
        $this->assertSame(1, $admin->tokens()->count());
    }

    public function test_non_administrators_cannot_edit_account_details(): void
    {
        $target = $this->account('System Admin');
        foreach (['System Admin', 'Module Chair', 'Timetable Manager', 'Lecturer', 'Batch Representative'] as $role) {
            $viewer = $this->account($role);
            $this->actingAs($viewer, 'sanctum')->patchJson('/api/users/'.$target->id, ['name' => 'Forbidden'])
                ->assertForbidden();
        }
        $this->assertSame('Original Name', $target->fresh()->name);
    }
}
