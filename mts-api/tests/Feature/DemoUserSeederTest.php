<?php

namespace Tests\Feature;

use App\Models\{Batch, BatchRepresentative, Department, Staff, User};
use Database\Seeders\DemoUserSeeder;
use Illuminate\Support\Facades\{DB, Hash};
use Tests\TestCase;

class DemoUserSeederTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        DB::beginTransaction();
        foreach ([1 => 'Anatomy', 2 => 'Biochemistry'] as $source => $name) {
            Department::create(['code' => 'DEMO-DEP-'.$source, 'name' => 'Department of '.$name, 'directory_source_id' => $source, 'is_active' => true]);
        }
        Batch::create(['code' => 'DEMO-BATCH', 'batch_number' => 34, 'academic_year' => '2026', 'current_year' => 1, 'is_active' => true]);
    }

    protected function tearDown(): void
    {
        DB::rollBack();
        parent::tearDown();
    }

    public function test_accounts_have_hashed_passwords_correct_identities_and_working_portal_logins(): void
    {
        $this->seed(DemoUserSeeder::class);
        $this->assertSame(7, User::where('username', 'like', 'demo.%')->count());
        $this->assertSame(5, Staff::where('staff_code', 'like', 'DEMO-%')->count());
        $this->assertSame(2, BatchRepresentative::count());
        $logins = ['demo.chair.anatomy' => 'convener', 'demo.lecturer.biochemistry' => 'staff',
            'demo.timetable.b34' => 'convener', 'demo.rep.b34.1' => 'student'];
        foreach ($logins as $username => $portal) {
            $user = User::where('username', $username)->firstOrFail();
            $this->assertNotSame(DemoUserSeeder::PASSWORD, $user->password);
            $this->assertTrue(Hash::check(DemoUserSeeder::PASSWORD, $user->password));
            $this->postJson('/api/auth/login', ['username' => $username, 'password' => DemoUserSeeder::PASSWORD, 'portal' => $portal])
                ->assertOk()->assertJsonPath('success', true)->assertJsonPath('data.user.username', $username);
        }
        $this->assertNull(User::where('username', 'demo.rep.b34.1')->firstOrFail()->staff_id);
        $this->assertSame(2, Staff::whereHas('user.role', fn ($role) => $role->where('name', 'Module Chair'))->distinct()->count('department_id'));
    }

    public function test_repeating_the_seeder_does_not_duplicate_accounts_or_reset_existing_passwords(): void
    {
        $existing = User::create(['username' => 'existing-person', 'name' => 'Existing Person', 'password' => 'different-password', 'is_active' => true]);
        $before = $existing->fresh()->getRawOriginal();
        $this->seed(DemoUserSeeder::class);
        $hashes = User::orderBy('id')->pluck('password', 'username')->all();
        $this->seed(DemoUserSeeder::class);
        $this->assertSame($hashes, User::orderBy('id')->pluck('password', 'username')->all());
        $this->assertSame($before, $existing->fresh()->getRawOriginal());
        $this->assertSame(8, User::count());
        $this->assertSame(5, Staff::count());
        $this->assertSame(2, BatchRepresentative::count());
        $this->assertSame(0, DB::table('batch_module')->count());
    }

    public function test_username_collisions_roll_back_new_profiles_without_changing_the_existing_user(): void
    {
        $existing = User::create(['username' => 'demo.chair.biochemistry', 'name' => 'Existing Person',
            'email' => 'existing@example.test', 'password' => 'different-password', 'is_active' => true]);
        $before = $existing->fresh()->getRawOriginal();
        try {
            $this->seed(DemoUserSeeder::class);
            $this->fail('A colliding username must abort the demo import.');
        } catch (\RuntimeException $error) {
            $this->assertStringContainsString('collision', $error->getMessage());
        }
        $this->assertSame(1, User::count());
        $this->assertSame(0, Staff::count());
        $this->assertSame(0, BatchRepresentative::count());
        $this->assertSame($before, $existing->fresh()->getRawOriginal());
    }
}
