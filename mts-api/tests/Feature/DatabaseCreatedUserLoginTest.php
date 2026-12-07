<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Tests\TestCase;

class DatabaseCreatedUserLoginTest extends TestCase
{
    public function test_database_created_user_password_is_hashed_after_first_login(): void
    {
        DB::beginTransaction();

        try {
            $roleId = DB::table('roles')
                ->where('name', 'System Admin')
                ->value('id');

            $this->assertNotNull($roleId, 'The System Admin role must exist for this test.');

            $username = 'login-test-' . Str::uuid();
            $password = 'temporary-plain-password';

            DB::table('users')->insert([
                'username' => $username,
                'name' => 'Login Test User',
                'email' => $username . '@example.test',
                'password' => $password,
                'role_id' => $roleId,
                'is_active' => true,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            $response = $this->postJson('/api/auth/login', [
                'username' => $username,
                'password' => $password,
            ]);

            $response
                ->assertOk()
                ->assertJsonPath('data.user.role.id', $roleId);

            $storedPassword = DB::table('users')
                ->where('username', $username)
                ->value('password');

            $this->assertNotSame($password, $storedPassword);
            $this->assertTrue(Hash::check($password, $storedPassword));
        } finally {
            DB::rollBack();
        }
    }
}
