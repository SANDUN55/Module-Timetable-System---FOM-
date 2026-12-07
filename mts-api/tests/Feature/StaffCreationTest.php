<?php

namespace Tests\Feature;

use App\Models\{Role, Staff, User};
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class StaffCreationTest extends TestCase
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

    private function account(string $role): User
    {
        return User::create([
            'username' => 'staff-test-' . Str::uuid(), 'name' => 'Staff Workflow Test',
            'password' => 'test-password', 'is_active' => true,
            'role_id' => Role::firstOrCreate(['name' => $role])->id,
        ]);
    }

    private function payload(): array
    {
        return [
            'staff_code' => 'QA-' . Str::random(15), 'title' => 'Dr.',
            'first_name' => 'Staff', 'last_name' => 'Workflow',
            'email' => 'staff-' . Str::random(12) . '@example.test',
            'department_id' => null, 'staff_type' => 'permanent', 'is_active' => true,
        ];
    }

    public function test_both_administrator_roles_can_create_staff_and_find_the_member_in_the_directory(): void
    {
        foreach (['Super Admin', 'Super Admin'] as $role) {
            $this->actingAs($this->account($role), 'sanctum');
            $payload = $this->payload();
            $created = $this->postJson('/api/staff', $payload)->assertCreated()
                ->assertJsonPath('data.first_name', 'Staff')->assertJsonPath('data.is_active', true);
            $id = $created->json('data.id');
            $this->assertDatabaseHas('staff', ['id' => $id, 'staff_code' => $payload['staff_code']]);
            $this->assertContains($id, array_column($this->getJson('/api/staff')->assertOk()->json('data'), 'id'));
            $this->assertDatabaseMissing('users', ['staff_id' => $id]);
        }
    }

    public function test_duplicate_codes_return_field_errors_without_creating_another_member(): void
    {
        $this->actingAs($this->account('Super Admin'), 'sanctum');
        $payload = $this->payload();
        Staff::create($payload);
        $this->postJson('/api/staff', $payload)->assertUnprocessable()->assertJsonValidationErrors(['staff_code']);
        $this->assertSame(1, Staff::where('staff_code', $payload['staff_code'])->count());
    }

    public function test_required_names_and_email_are_validated(): void
    {
        $this->actingAs($this->account('Super Admin'), 'sanctum');
        $payload = [...$this->payload(), 'first_name' => '', 'last_name' => '', 'email' => 'not-an-email'];
        $this->postJson('/api/staff', $payload)->assertUnprocessable()->assertJsonValidationErrors(['first_name', 'last_name', 'email']);
        $this->assertDatabaseMissing('staff', ['staff_code' => $payload['staff_code']]);
    }

    public function test_other_roles_cannot_create_staff(): void
    {
        foreach (['System Admin', 'Module Chair', 'Timetable Manager', 'Lecturer', 'Batch Representative'] as $role) {
            $this->actingAs($this->account($role), 'sanctum');
            $payload = $this->payload();
            $this->postJson('/api/staff', $payload)->assertForbidden();
            $this->assertDatabaseMissing('staff', ['staff_code' => $payload['staff_code']]);
        }
    }
}
