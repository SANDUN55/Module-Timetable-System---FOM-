<?php

namespace Tests\Feature;

use App\Models\{ActivityType, Batch, BatchModule, ClassModel, Module, Role, Staff, User};
use App\Services\{ExternalAuthentication, StaffDirectory};
use App\Support\RolePolicy;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\{Cache, DB, Queue};
use Tests\TestCase;

class StaffProvisioningTest extends TestCase
{
    use DatabaseTransactions;

    private StaffDirectory $directory;
    private \Illuminate\Database\Connection $source;

    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake();
        config(['database.connections.staffmed' => ['driver' => 'sqlite', 'database' => ':memory:']]);
        DB::purge('staffmed');
        $this->source = DB::connection('staffmed');
        $this->source->statement('CREATE TABLE divisions (div_id INTEGER, div_nm TEXT)');
        $this->source->statement('CREATE TABLE title (t_id INTEGER, t_nm TEXT)');
        $this->source->statement('CREATE TABLE designation (des_id INTEGER, desig TEXT)');
        $this->source->statement('CREATE TABLE staff (st_id INTEGER PRIMARY KEY, st_cat INTEGER, st_sts INTEGER,
            username TEXT, firstname TEXT, surname TEXT, st_em TEXT, staffcode TEXT, dep_code INTEGER,
            title_id INTEGER, desig_id INTEGER, img TEXT)');
        $this->source->table('designation')->insert(['des_id' => 1, 'desig' => 'Senior Teacher']);
        foreach (range(1, 8) as $id) {
            $this->source->table('staff')->insert(['st_id' => $id, 'st_cat' => $id, 'st_sts' => 1,
                'username' => "directory$id", 'firstname' => 'Test', 'surname' => "Person$id",
                'desig_id' => 1, 'staffcode' => "DIR$id", 'st_em' => "staff$id@example.test"]);
        }
        $this->directory = app(StaffDirectory::class);
        $this->actingAs(User::create(['name' => 'Admin', 'username' => 'test-admin', 'password' => 'test-password',
            'role_id' => Role::where('name', 'System Admin')->value('id'), 'is_active' => true]), 'sanctum');
    }

    public function test_sync_and_assignments_are_additive_and_preserve_class_history(): void
    {
        $this->assertSame([], $this->directory->sync()['review']);
        $ids = Staff::pluck('id', 'directory_source_id');
        foreach ([1, 2] as $id) {
            $account = User::whereStaffId($ids[$id])->sole();
            $this->assertSame('l', $account->user_auth);
            $this->assertSame([6], RolePolicy::roleIds($account));
        }
        $this->assertSame(2, User::whereNotNull('staff_id')->count());
        foreach (['lecturer', 'chair', 'manager', 'staff'] as $choice) {
            $people = $this->getJson("/api/staff-options?eligibility=$choice&search=Senior")->assertOk()
                ->assertJsonMissingPath('data.0.directory_username')->assertJsonMissingPath('data.0.user')->json('data');
            $this->assertEqualsCanonicalizing($ids->only([1, 2, 4, 7, 8])->all(), array_column($people, 'id'));
        }
        $batch = Batch::create(['code' => 'DIR', 'batch_number' => 199, 'academic_year' => '2098', 'current_year' => 1]);
        $module = Module::create(['code' => 'DIR', 'name' => 'Integration']);
        $payload = ['batch_id' => $batch->id, 'module_id' => $module->id, 'start_date' => '2098-06-01',
            'end_date' => '2098-06-30', 'chair_id' => $ids[1], 'deputy_chair_id' => $ids[4], 'co_chair_id' => $ids[7]];
        $this->postJson('/api/batch-modules', ['chair_id' => $ids[3]] + $payload)->assertUnprocessable();
        $id = $this->postJson('/api/batch-modules', $payload)->assertCreated()->json('data.id');
        $this->assertTrue(BatchModule::find($id)->hasChair($ids[4]));
        $this->assertSame([4], RolePolicy::roleIds(User::whereStaffId($ids[4])->sole()));
        $this->assertSame([5], RolePolicy::roleIds(User::whereStaffId($ids[7])->sole()));
        $this->postJson("/api/batch-modules/$id/managers", ['manager_ids' => [$ids[1], $ids[8]]])->assertOk();
        $this->assertSame([5], RolePolicy::roleIds(User::whereStaffId($ids[8])->sole()));
        $activity = ActivityType::create(['code' => 'DIR', 'name' => 'Session', 'is_active' => true]);
        $this->assignTestReps(BatchModule::findOrFail($id));
        $class = $this->postJson('/api/classes', ['batch_module_id' => $id, 'activity_type_id' => $activity->id,
            'topic' => 'Teaching', 'class_date' => '2098-06-04', 'start_time' => '08:00', 'end_time' => '09:00',
            'venue' => 'Room', 'staff_ids' => [$ids[8]]])->assertCreated()->json('data.id');
        $this->source->table('staff')->where('st_id', 1)->update(['surname' => 'Updated']);
        $this->source->table('staff')->where('st_id', 8)->update(['st_sts' => 0]);
        $this->directory->sync();
        $this->assertFalse(User::whereStaffId($ids[8])->sole()->canAuthenticate());
        $this->assertSame([$ids[8]], ClassModel::find($class)->staff()->pluck('staff.id')->all());
        $this->getJson('/api/staff-options?search=Person8')->assertJsonCount(0, 'data');
        $user = User::whereStaffId($ids[1])->sole();
        $this->assertSame('Test Updated', $user->name);
        $this->assertEqualsCanonicalizing([4, 5, 6], RolePolicy::roleIds($user));
        $this->mock(ExternalAuthentication::class)->shouldReceive('authenticate')->once()->with('directory1', 'test-password')->andReturn(true);
        $this->app['auth']->forgetGuards();
        $token = $this->postJson('/api/auth/login', ['username' => 'directory1', 'password' => 'test-password'])
            ->assertOk()->assertJsonCount(3, 'data.user.roles')->json('data.token');
        foreach ([4, 5, 6] as $role) {
            $this->app['auth']->forgetGuards();
            $this->withToken($token)->postJson('/api/auth/active-role', ['role_id' => $role])->assertOk();
        }
    }

    public function test_collisions_and_missing_usernames_preserve_local_accounts_and_roll_back_grants(): void
    {
        $local = User::create(['name' => 'Local', 'username' => 'directory1', 'password' => 'test-password',
            'role_id' => Role::where('name', 'Lecturer')->value('id'), 'is_active' => true]);
        $this->source->table('staff')->where('st_id', 2)->update(['username' => null]);
        $this->assertCount(2, $this->directory->sync()['review']);
        $this->assertNull($local->fresh()->staff_id);
        $this->assertSame($local->password, $local->fresh()->password);
        $ids = Staff::pluck('id', 'directory_source_id');
        $this->source->table('staff')->where('st_id', 7)->update(['username' => 'directory1']);
        $this->directory->sync();
        $batch = Batch::create(['code' => 'DIR', 'batch_number' => 199, 'academic_year' => '2098', 'current_year' => 1]);
        $module = Module::create(['code' => 'DIR', 'name' => 'Integration']);
        $this->postJson('/api/batch-modules', ['batch_id' => $batch->id, 'module_id' => $module->id,
            'start_date' => '2098-06-01', 'end_date' => '2098-06-30', 'chair_id' => $ids[4], 'co_chair_id' => $ids[7]])
            ->assertUnprocessable();
        $this->assertFalse(User::whereStaffId($ids[4])->exists());
        $this->assertSame(0, BatchModule::count());
        $this->app['auth']->forgetGuards();
        $this->postJson('/api/auth/login', ['username' => 'directory1', 'password' => 'test-password'])->assertOk();
    }

    public function test_later_directory_additions_reuse_links_and_do_not_convert_local_profiles(): void
    {
        $localStaff = Staff::create(['first_name' => 'Local', 'last_name' => 'Only',
            'staff_code' => 'LOCAL', 'is_active' => true, 'staff_type' => 'temporary']);
        $local = User::create(['staff_id' => $localStaff->id, 'name' => 'Local Only', 'username' => 'local-only',
            'password' => 'test-password', 'role_id' => Role::where('name', 'Lecturer')->value('id'), 'is_active' => true]);
        $this->directory->sync();
        foreach ([1, 2] as $category) {
            $this->source->table('staff')->insert(['st_id' => 10 + $category, 'st_cat' => $category, 'st_sts' => 1,
                'username' => "new$category", 'firstname' => 'Added', 'surname' => 'Later', 'staffcode' => $category === 1 ? 'LOCAL' : null]);
        }
        $this->artisan('directory:sync')->assertSuccessful();
        $this->assertNull($localStaff->fresh()->directory_source_id);
        $this->assertSame('m', $local->fresh()->user_auth);
        $this->assertSame($local->password, $local->fresh()->password);
        foreach ([1, 2] as $category) {
            $account = User::whereUsername("new$category")->sole();
            $this->assertSame(10 + $category, (int) $account->staff->directory_source_id);
            $this->assertSame([6], RolePolicy::roleIds($account));
        }
        $account->update(['is_active' => false]);
        $this->directory->sync();
        $this->assertFalse($account->fresh()->is_active);
        $this->assertSame(2, User::where('username', 'like', 'new%')->count());
    }

    public function test_outage_keeps_last_snapshot_and_returns_a_warning(): void
    {
        $this->directory->sync();
        Cache::forget('staff-directory-refreshed');
        $this->source->statement('ALTER TABLE staff RENAME TO unavailable');
        config(['staff_directory.enabled' => true]);
        $this->app->instance('env', 'local');
        $this->getJson('/api/staff-options')->assertOk()->assertJsonPath('directory_stale', true)->assertJsonCount(5, 'data');
        $this->assertSame(8, Staff::count());
        $person = Staff::where('directory_source_id', 4)->sole();
        $this->expectException(\Illuminate\Validation\ValidationException::class);
        DB::transaction(fn () => app(\App\Services\StaffProvisioning::class)->assign(['chair_id' => $person->id]));
    }
}
