<?php

namespace Tests\Feature;

use App\Models\Role;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Tests\TestCase;

class UserManagementTest extends TestCase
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

    private function makeUser(string $role = 'Super Admin'): User
    {
        return User::create([
            'username' => 'test-' . Str::uuid(),
            'name' => 'Management Test',
            'password' => 'original-password',
            'role_id' => Role::firstOrCreate(['name' => $role])->id,
            'is_active' => true,
        ]);
    }

    public function test_admin_can_create_user_and_validation_rejects_invalid_accounts(): void
    {
        $admin = $this->makeUser();
        $this->actingAs($admin, 'sanctum');
        $data = [
            'username' => 'new-' . Str::uuid(), 'name' => 'New User', 'email' => Str::uuid().'@example.test',
            'role_id' => $admin->role_id, 'password' => 'new-password',
            'password_confirmation' => 'new-password',
        ];
        $response = $this->postJson('/api/users', $data)->assertCreated()->assertJsonPath('data.is_active', true);
        $response->assertJsonMissingPath('data.password');
        $created = User::findOrFail($response->json('data.id'));
        $this->assertTrue(Hash::check('new-password', $created->password));
        $this->postJson('/api/users', $data)->assertUnprocessable()->assertJsonValidationErrors('username');
        $data['username'] = 'another-' . Str::uuid();
        $data['password_confirmation'] = 'different-password';
        $data['role_id'] = 99999999;
        $this->postJson('/api/users', $data)->assertUnprocessable()->assertJsonValidationErrors(['password', 'role_id']);
    }

    public function test_disabling_revokes_tokens_and_blocks_login_and_can_be_reversed(): void
    {
        $admin = $this->makeUser();
        $target = $this->makeUser('System Admin');
        $target->createToken('test');
        $this->actingAs($admin, 'sanctum');
        $this->patchJson("/api/users/{$target->id}/status", ['is_active' => false])->assertOk();
        $this->assertSame(0, $target->tokens()->count());
        $this->postJson('/api/auth/login', ['username' => $target->username, 'password' => 'original-password'])->assertForbidden();
        $this->patchJson("/api/users/{$target->id}/status", ['is_active' => true])->assertOk();
        $this->postJson('/api/auth/login', ['username' => $target->username, 'password' => 'original-password'])->assertOk();
        $this->patchJson("/api/users/{$admin->id}/status", ['is_active' => false])->assertUnprocessable();
    }

    public function test_password_reset_revokes_tokens_and_replaces_password(): void
    {
        $target = $this->makeUser('System Admin');
        $target->createToken('test');
        $this->actingAs($this->makeUser(), 'sanctum');
        $this->postJson("/api/users/{$target->id}/reset-password", ['password' => 'replacement-password', 'password_confirmation' => 'replacement-password'])->assertOk();
        $this->assertTrue(Hash::check('replacement-password', $target->fresh()->password));
        $this->assertSame(0, $target->tokens()->count());
        $this->postJson('/api/auth/login', ['username' => $target->username, 'password' => 'original-password'])->assertUnprocessable();
        $this->postJson('/api/auth/login', ['username' => $target->username, 'password' => 'replacement-password'])->assertOk();
    }

    public function test_non_admin_cannot_manage_users(): void
    {
        $viewer = $this->makeUser('System Admin');
        $this->actingAs($viewer, 'sanctum');
        $this->getJson('/api/users')->assertForbidden();
        $this->getJson('/api/users?role=Timetable%20Manager')->assertForbidden();
        $this->getJson('/api/roles')->assertForbidden();
        $this->postJson('/api/users', [])->assertForbidden();
        $this->patchJson("/api/users/{$viewer->id}/status", ['is_active' => false])->assertForbidden();
        $this->postJson("/api/users/{$viewer->id}/reset-password", [])->assertForbidden();
    }

    public function test_manager_list_only_returns_timetable_manager_accounts(): void
    {
        $admin = $this->makeUser();
        $manager = $this->makeUser('Timetable Manager');
        $viewer = $this->makeUser('System Admin');
        $this->actingAs($admin, 'sanctum');
        $response = $this->getJson('/api/users?role=Timetable%20Manager')->assertOk();
        $ids = array_column($response->json('data'), 'id');
        $this->assertContains($manager->id, $ids);
        $this->assertNotContains($admin->id, $ids);
        $this->assertNotContains($viewer->id, $ids);
        foreach ($response->json('data') as $account) {
            $this->assertSame('Timetable Manager', $account['role']['name']);
        }
    }


}
