<?php

namespace Tests\Feature;

use App\Models\{Batch, Role, Staff, User};
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class RequiredUserEmailTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        DB::beginTransaction();
        $admin = User::create(['username' => 'email-admin-'.Str::uuid(), 'name' => 'Administrator',
            'email' => Str::uuid().'@example.test', 'password' => 'test-password',
            'role_id' => Role::where('name', 'Super Admin')->value('id'), 'is_active' => true]);
        $this->actingAs($admin, 'sanctum');
    }

    protected function tearDown(): void
    {
        DB::rollBack();
        parent::tearDown();
    }

    public function test_local_registration_rejects_missing_blank_null_and_invalid_emails(): void
    {
        $payload = ['username' => 'email-user-'.Str::uuid(), 'name' => 'New User',
            'password' => 'test-password', 'password_confirmation' => 'test-password',
            'role_ids' => [Role::where('name', 'System Admin')->value('id')]];
        foreach ([[], ['email' => null], ['email' => ''], ['email' => '   '], ['email' => 'not-an-email']] as $email) {
            $this->postJson('/api/users', [...$payload, ...$email])->assertUnprocessable()->assertJsonValidationErrors('email');
            $this->assertDatabaseMissing('users', ['username' => $payload['username']]);
        }
        $this->postJson('/api/users', [...$payload, 'email' => Str::uuid().'@example.test'])->assertCreated();
    }

    public function test_details_cannot_remove_email_or_save_other_changes_without_valid_email(): void
    {
        $user = User::create(['username' => 'email-target-'.Str::uuid(), 'name' => 'Original Name',
            'email' => Str::uuid().'@example.test', 'password' => 'test-password',
            'role_id' => Role::where('name', 'System Admin')->value('id'), 'is_active' => true]);
        foreach ([[], ['email' => null], ['email' => ''], ['email' => '   '], ['email' => 'invalid']] as $email) {
            $this->patchJson('/api/users/'.$user->id, ['name' => 'Must Not Save', ...$email])->assertUnprocessable()->assertJsonValidationErrors('email');
            $this->assertSame('Original Name', $user->fresh()->name);
            $this->assertSame($user->email, $user->fresh()->email);
        }
    }

    public function test_new_staff_accounts_need_a_valid_email_and_can_use_the_selected_staff_email(): void
    {
        $staff = Staff::create(['first_name' => 'Email', 'last_name' => 'Staff', 'staff_type' => 'temporary', 'is_active' => true]);
        $payload = ['staff_id' => $staff->id, 'username' => 'email-staff-'.Str::uuid(), 'user_auth' => 'l',
            'role_ids' => [Role::where('name', 'Lecturer')->value('id')]];
        $this->postJson('/api/users/assign-staff', $payload)->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->assertDatabaseMissing('users', ['username' => $payload['username']]);
        $staff->update(['email' => Str::uuid().'@example.test']);
        $this->postJson('/api/users/assign-staff', $payload)->assertCreated()->assertJsonPath('data.email', $staff->email);
    }

    public function test_representative_registration_requires_email_before_creating_the_student_record(): void
    {
        $batch = Batch::create(['code' => 'EM-'.Str::random(7), 'academic_year' => '2026', 'current_year' => 1]);
        $studentId = 'EM-'.Str::random(8);
        $payload = ['username' => 'email-student-'.Str::uuid(), 'name' => 'New Student', 'password' => 'test-password',
            'password_confirmation' => 'test-password', 'role_ids' => [Role::where('name', 'Batch Representative')->value('id')],
            'representative_profile' => ['batch_id' => $batch->id, 'student_id' => $studentId]];
        $this->postJson('/api/users', $payload)->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->assertDatabaseMissing('users', ['username' => $payload['username']]);
        $this->assertDatabaseMissing('batch_representatives', ['student_id' => $studentId]);
    }

    public function test_shared_email_accounts_still_sign_in_independently_by_unique_username(): void
    {
        $email = Str::uuid().'@example.test';
        $payload = ['name' => 'Shared Mailbox User', 'email' => $email,
            'role_ids' => [Role::where('name', 'System Admin')->value('id')]];
        $first = 'shared-first-'.Str::uuid();
        $second = 'shared-second-'.Str::uuid();
        foreach ([$first => 'first-password', $second => 'second-password'] as $username => $password) {
            $this->postJson('/api/users', [...$payload, 'username' => $username,
                'password' => $password, 'password_confirmation' => $password])->assertCreated();
        }
        $this->assertSame(2, User::where('email', $email)->count());
        $this->postJson('/api/users', [...$payload, 'username' => $first,
            'password' => 'test-password', 'password_confirmation' => 'test-password'])
            ->assertUnprocessable()->assertJsonValidationErrors('username');
        $this->postJson('/api/auth/login', ['username' => $first, 'password' => 'first-password'])->assertOk();
        $this->postJson('/api/auth/login', ['username' => $second, 'password' => 'second-password'])->assertOk();
        $this->postJson('/api/auth/login', ['username' => $first, 'password' => 'second-password'])
            ->assertUnprocessable()->assertJsonValidationErrors('username');
    }

    public function test_distinct_local_staff_profiles_can_share_an_email(): void
    {
        $email = Str::uuid().'@example.test';
        foreach (['First', 'Second'] as $name) {
            $this->postJson('/api/users', ['username' => 'shared-staff-'.Str::uuid(), 'name' => $name.' Lecturer',
                'email' => $email, 'password' => 'test-password', 'password_confirmation' => 'test-password',
                'role_ids' => [Role::where('name', 'Lecturer')->value('id')],
                'staff_profile' => ['first_name' => $name, 'last_name' => 'Lecturer']])->assertCreated();
        }
        $this->assertSame(2, User::where('email', $email)->count());
        $this->assertSame(2, Staff::where('email', $email)->count());
    }

    public function test_staff_onboarding_can_use_a_shared_staff_email(): void
    {
        $email = Str::uuid().'@example.test';
        foreach (['First', 'Second'] as $name) {
            $staff = Staff::create(['first_name' => $name, 'last_name' => 'Shared', 'email' => $email,
                'staff_type' => 'temporary', 'is_active' => true]);
            $this->postJson('/api/users/assign-staff', ['staff_id' => $staff->id,
                'username' => 'shared-onboard-'.Str::uuid(), 'user_auth' => 'l',
                'role_ids' => [Role::where('name', 'Lecturer')->value('id')]])
                ->assertCreated()->assertJsonPath('data.email', $email);
        }
        $this->assertSame(2, User::where('email', $email)->count());
    }

    public function test_representatives_with_different_student_ids_can_share_an_email(): void
    {
        $email = Str::uuid().'@example.test';
        $batch = Batch::create(['code' => 'SH-'.Str::random(7), 'academic_year' => '2026', 'current_year' => 1]);
        foreach (['First', 'Second'] as $name) {
            $this->postJson('/api/users', ['username' => 'shared-rep-'.Str::uuid(), 'name' => $name.' Representative',
                'email' => $email, 'password' => 'test-password', 'password_confirmation' => 'test-password',
                'role_ids' => [Role::where('name', 'Batch Representative')->value('id')],
                'representative_profile' => ['batch_id' => $batch->id, 'student_id' => 'SH-'.Str::random(12)]])
                ->assertCreated()->assertJsonPath('data.email', $email);
        }
        $this->assertSame(2, User::where('email', $email)->count());
    }
}
