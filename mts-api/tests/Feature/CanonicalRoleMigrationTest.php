<?php

namespace Tests\Feature;

use App\Support\CanonicalRoleSynchronizer;
use App\Support\RolePolicy;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class CanonicalRoleMigrationTest extends TestCase
{
    private string $originalConnection;

    protected function setUp(): void
    {
        parent::setUp();
        $this->originalConnection = config('database.default');
        config(['database.connections.rbac_test' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '', 'foreign_key_constraints' => true]]);
        DB::purge('rbac_test');
        DB::setDefaultConnection('rbac_test');
        Schema::create('roles', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('guard_name');
            $table->timestamps();
            $table->unique(['name', 'guard_name']);
        });
        Schema::create('users', function (Blueprint $table) {
            $table->id();
            $table->foreignId('role_id')->nullable()->constrained('roles')->nullOnDelete();
        });
        Schema::create('role_has_permissions', function (Blueprint $table) {
            $table->unsignedBigInteger('permission_id');
            $table->foreignId('role_id')->constrained('roles')->cascadeOnDelete();
            $table->primary(['permission_id', 'role_id']);
        });
        Schema::create('model_has_roles', function (Blueprint $table) {
            $table->unsignedBigInteger('model_id');
            $table->string('model_type');
            $table->foreignId('role_id')->constrained('roles')->cascadeOnDelete();
            $table->primary(['model_id', 'model_type', 'role_id']);
        });
    }

    protected function tearDown(): void
    {
        DB::setDefaultConnection($this->originalConnection);
        DB::purge('rbac_test');
        parent::tearDown();
    }

    public function test_existing_accounts_keep_role_meaning_and_legacy_representatives_merge_safely(): void
    {
        $legacyRoles = [1 => 'System Admin', 2 => 'Super Admin', 3 => 'Timetable Manager', 4 => 'Module Chair', 5 => 'Lecturer', 6 => 'Student Representative', 7 => 'Viewer', 9 => 'Batch Representative'];
        foreach ($legacyRoles as $id => $name) {
            DB::table('roles')->insert(['id' => $id, 'name' => $name, 'guard_name' => 'web']);
            DB::table('users')->insert(['id' => $id, 'role_id' => $id]);
            DB::table('role_has_permissions')->insert(['role_id' => $id, 'permission_id' => 1]);
        }
        foreach ([6, 9] as $id) {
            DB::table('model_has_roles')->insert(['role_id' => $id, 'model_type' => 'App\\Models\\User', 'model_id' => 99]);
        }

        CanonicalRoleSynchronizer::sync();

        foreach (RolePolicy::NAMES as $id => $name) {
            $this->assertDatabaseHas('roles', ['id' => $id, 'name' => $name]);
        }
        foreach ($legacyRoles as $oldId => $name) {
            $user = DB::table('users')->find($oldId);
            $role = DB::table('roles')->find($user->role_id);
            $this->assertSame(RolePolicy::canonicalName($name) ?? $name, $role->name);
        }
        $this->assertSame(7, DB::table('users')->where('id', 6)->value('role_id'));
        $this->assertSame(7, DB::table('users')->where('id', 9)->value('role_id'));
        $this->assertSame(1, DB::table('role_has_permissions')->where('role_id', 7)->count());
        $this->assertSame(1, DB::table('model_has_roles')->where('role_id', 7)->count());
        $this->assertGreaterThan(7, DB::table('roles')->where('name', 'Viewer')->value('id'));

        $snapshot = DB::table('roles')->orderBy('id')->get()->toArray();
        CanonicalRoleSynchronizer::sync();
        $this->assertEquals($snapshot, DB::table('roles')->orderBy('id')->get()->toArray());
    }
}
