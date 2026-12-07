<?php

namespace Tests\Feature;

use App\Models\{Role, Staff, User};
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class LecturerDesignationTest extends TestCase
{
    public function test_lecturer_selection_requires_registered_role_instead_of_designation(): void
    {
        DB::beginTransaction();
        try {
            $admin = User::create(['username' => 'designation-' . Str::uuid(), 'name' => 'Admin', 'password' => 'test-password', 'role_id' => Role::firstOrCreate(['name' => 'Super Admin'])->id, 'is_active' => true]);
            $people = collect(['Lecturer (Probationary)', 'Senior Lecturer (Grade I)', 'Associate Professor', 'Technical Officer', 'Senior Assistant Librarian', null])->map(fn ($designation) => Staff::create([
                'first_name' => 'Designation', 'last_name' => Str::random(10), 'designation' => $designation, 'staff_type' => 'permanent', 'is_active' => true,
            ]));
            foreach ($people->take(3) as $person) User::create(['username' => 'registered-' . Str::uuid(), 'name' => 'Lecturer', 'password' => 'test-password', 'role_id' => Role::where('name', 'Lecturer')->value('id'), 'staff_id' => $person->id, 'is_active' => true]);
            $this->actingAs($admin, 'sanctum');
            $ids = collect($this->getJson('/api/staff?lecturers_only=1')->assertOk()->json('data'))->pluck('id');
            foreach ($people->take(3) as $person) $this->assertContains($person->id, $ids);
            foreach ($people->skip(3) as $person) $this->assertNotContains($person->id, $ids);
            $all = collect($this->getJson('/api/staff')->assertOk()->json('data'))->pluck('id');
            foreach ($people as $person) $this->assertContains($person->id, $all);
            $people[0]->update(['is_active' => false]);
            $active = collect($this->getJson('/api/staff?lecturers_only=1')->assertOk()->json('data'))->pluck('id');
            $this->assertNotContains($people[0]->id, $active);
        } finally { DB::rollBack(); }
    }
}
