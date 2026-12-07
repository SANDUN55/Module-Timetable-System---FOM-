<?php

namespace Tests\Feature;

use App\Models\{Batch, BatchRepresentative, Role, User};
use Illuminate\Support\Facades\{DB, Hash};
use Illuminate\Support\Str;
use Tests\TestCase;

class RepresentativeRegistrationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        DB::beginTransaction();
        $admin = User::create(['username' => 'registration-admin-'.Str::uuid(), 'name' => 'Administrator',
            'password' => 'test-password', 'role_id' => Role::where('name', 'Super Admin')->value('id'), 'is_active' => true]);
        $this->actingAs($admin, 'sanctum');
    }

    protected function tearDown(): void
    {
        DB::rollBack();
        parent::tearDown();
    }

    private function payload(): array
    {
        return ['username' => 'local-student-'.Str::uuid(), 'name' => 'New Student', 'email' => Str::uuid().'@example.test',
            'role_ids' => [Role::where('name', 'Batch Representative')->value('id')],
            'password' => 'student-password', 'password_confirmation' => 'student-password', 'user_auth' => 'm'];
    }

    private function batch(): Batch
    {
        return Batch::create(['code' => 'RG-'.Str::random(7), 'academic_year' => '2026', 'current_year' => 1]);
    }

    public function test_local_registration_creates_and_links_a_new_student_record_with_working_local_credentials(): void
    {
        $batch = $this->batch();
        $payload = [...$this->payload(), 'representative_profile' => ['batch_id' => $batch->id, 'student_id' => 'NEW-'.Str::random(8)]];
        $response = $this->postJson('/api/users', $payload)->assertCreated()->assertJsonPath('data.user_auth', 'm')->assertJsonCount(1, 'data.roles');
        $user = User::findOrFail($response->json('data.id'));
        $record = $user->batchRepresentative;
        $this->assertNotNull($record);
        $this->assertSame($batch->id, $record->batch_id);
        $this->assertSame($payload['representative_profile']['student_id'], $record->student_id);
        $this->assertSame($user->id, $record->user_id);
        $this->assertSame($payload['name'], $record->name);
        $this->assertSame($payload['email'], $record->email);
        $this->assertNull($user->staff_id);
        $this->assertTrue(Hash::check($payload['password'], $user->password));
        $this->postJson('/api/auth/login', ['username' => $user->username, 'password' => $payload['password'], 'portal' => 'student'])
            ->assertOk()->assertJsonPath('data.user.id', $user->id);
    }

    public function test_batch_and_student_id_are_required_without_leaving_partial_accounts(): void
    {
        $batch = $this->batch();
        foreach ([[], ['batch_id' => $batch->id], ['student_id' => 'NEW-'.Str::random(8)], ['batch_id' => 999999999, 'student_id' => 'NEW-'.Str::random(8)]] as $profile) {
            $payload = [...$this->payload(), 'representative_profile' => $profile];
            $this->postJson('/api/users', $payload)->assertUnprocessable();
            $this->assertDatabaseMissing('users', ['username' => $payload['username']]);
        }
    }

    public function test_existing_student_records_cannot_be_selected_or_reused_during_registration(): void
    {
        $batch = $this->batch();
        $existing = BatchRepresentative::create(['batch_id' => $batch->id, 'name' => 'Existing Student', 'student_id' => 'OLD-'.Str::random(8), 'is_active' => true]);
        $payload = [...$this->payload(), 'representative_profile' => ['batch_id' => $batch->id, 'student_id' => 'NEW-'.Str::random(8)]];
        foreach ([$existing->id, null] as $id) {
            $this->postJson('/api/users', [...$payload, 'representative_id' => $id])
                ->assertUnprocessable()->assertJsonValidationErrors('representative_id');
            $this->assertDatabaseMissing('users', ['username' => $payload['username']]);
        }
        $this->postJson('/api/users', [...$payload, 'representative_profile' => ['batch_id' => $batch->id, 'student_id' => $existing->student_id]])
            ->assertUnprocessable()->assertJsonValidationErrors('representative_profile.student_id');
        $this->assertDatabaseMissing('users', ['username' => $payload['username']]);
        $this->assertNull($existing->fresh()->user_id);
        $this->assertSame('Existing Student', $existing->fresh()->name);
    }

    public function test_existing_representative_links_are_preserved_and_cannot_be_reassigned_by_user_actions(): void
    {
        $batch = $this->batch();
        $payload = [...$this->payload(), 'representative_profile' => ['batch_id' => $batch->id, 'student_id' => 'NEW-'.Str::random(8)]];
        $id = $this->postJson('/api/users', $payload)->assertCreated()->json('data.id');
        $record = User::findOrFail($id)->batchRepresentative;
        $other = BatchRepresentative::create(['batch_id' => $batch->id, 'name' => 'Another Student', 'student_id' => 'OLD-'.Str::random(8), 'is_active' => true]);
        foreach ([$other->id, null] as $replacement) {
            $this->patchJson('/api/users/'.$id.'/roles', ['role_ids' => $payload['role_ids'], 'representative_id' => $replacement])
                ->assertUnprocessable()->assertJsonValidationErrors('representative_id');
            $this->patchJson('/api/users/'.$id.'/identity', ['representative_id' => $replacement])
                ->assertUnprocessable()->assertJsonValidationErrors('representative_id');
        }
        $this->patchJson('/api/users/'.$id.'/roles', ['role_ids' => $payload['role_ids']])->assertOk();
        $this->assertSame($id, $record->fresh()->user_id);
        $this->assertNull($other->fresh()->user_id);
    }

    public function test_representatives_cannot_register_using_external_authentication(): void
    {
        $payload = [...$this->payload(), 'user_auth' => 'l', 'representative_profile' => ['batch_id' => $this->batch()->id, 'student_id' => 'NEW-'.Str::random(8)]];
        $this->postJson('/api/users', $payload)->assertUnprocessable()->assertJsonValidationErrors('user_auth');
        $this->assertDatabaseMissing('users', ['username' => $payload['username']]);
    }

    public function test_existing_other_accounts_cannot_be_converted_into_a_representative(): void
    {
        $user = User::create(['username' => 'existing-manager-'.Str::uuid(), 'name' => 'Existing Manager',
            'password' => 'test-password', 'role_id' => Role::where('name', 'System Admin')->value('id'), 'is_active' => true]);
        $role = $user->role_id;
        $this->patchJson('/api/users/'.$user->id.'/roles', [
            'role_ids' => [Role::where('name', 'Batch Representative')->value('id')],
        ])->assertUnprocessable()->assertJsonValidationErrors('role_ids');
        $this->assertSame($role, $user->fresh()->role_id);
        $this->assertNull($user->fresh()->batchRepresentative);
    }
}
