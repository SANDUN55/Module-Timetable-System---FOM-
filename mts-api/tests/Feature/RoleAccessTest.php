<?php

namespace Tests\Feature;

use App\Models\Role;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Laravel\Sanctum\PersonalAccessToken;
use Tests\TestCase;

class RoleAccessTest extends TestCase
{
    public function test_all_api_controller_routes_have_implemented_actions(): void
    {
        foreach (Route::getRoutes() as $route) {
            if (!str_starts_with($route->uri(), 'api/')) continue;
            $action = $route->getActionName();
            if (!str_contains($action, '@')) continue;
            [$controller, $method] = explode('@', $action, 2);
            $this->assertTrue(method_exists($controller, $method), "{$route->uri()} uses missing action {$action}.");
        }
    }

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

    private function makeUser(string $role, bool $active = true): User
    {
        return User::create([
            'username' => 'rbac-' . Str::uuid(), 'name' => 'RBAC Test',
            'password' => 'test-password', 'is_active' => $active,
            'role_id' => Role::firstOrCreate(['name' => $role])->id,
        ]);
    }

    public function test_unallocated_roles_can_authenticate_but_have_no_operational_routes(): void
    {
        foreach (['Viewer'] as $role) {
            $this->actingAs($this->makeUser($role), 'sanctum');
            $this->getJson('/api/auth/me')->assertOk();
            foreach (['users', 'classes', 'batch-modules', 'staff', 'batches', 'modules', 'holidays'] as $path) {
                $this->getJson('/api/' . $path)->assertForbidden();
            }
            $this->postJson('/api/classes', [])->assertForbidden();
        }
    }

    public function test_timetable_manager_has_create_dependencies_but_cannot_manage_master_data(): void
    {
        $this->actingAs($this->makeUser('Timetable Manager'), 'sanctum');
        $this->getJson('/api/activity-types')->assertOk();
        $this->getJson('/api/staff')->assertForbidden();
        $this->getJson('/api/staff-options')->assertOk();
        $this->postJson('/api/classes', [])->assertUnprocessable();
        foreach (['users', 'holidays', 'batches', 'batch-representatives', 'batch-modules', 'modules', 'staff'] as $path) {
            $this->postJson('/api/' . $path, [])->assertForbidden();
        }
    }

    public function test_lecturer_and_rep_cannot_create_or_access_directories(): void
    {
        foreach (['Lecturer', 'Student Representative'] as $role) {
            $this->actingAs($this->makeUser($role), 'sanctum');
            $this->postJson('/api/classes', [])->assertForbidden();
            $this->getJson('/api/staff')->assertForbidden();
            $this->getJson('/api/users')->assertForbidden();
            $this->getJson('/api/batch-representatives')->assertForbidden();
        }
    }

    public function test_login_rejects_wrong_portal_before_issuing_or_revoking_tokens(): void
    {
        $lecturer = $this->makeUser('Lecturer');
        $lecturer->createToken('existing');
        $credentials = ['username' => $lecturer->username, 'password' => 'test-password'];
        $this->postJson('/api/auth/login', [...$credentials, 'portal' => 'student'])->assertForbidden();
        $this->assertSame(1, $lecturer->tokens()->count());
        $this->postJson('/api/auth/login', [...$credentials, 'portal' => 'convener'])->assertForbidden();
        $this->postJson('/api/auth/login', [...$credentials, 'portal' => 'staff'])->assertOk()->assertJsonPath('data.user.role.canonical_id', 6);
        $this->assertSame(1, $lecturer->tokens()->count());
        $representative = $this->makeUser('Student Representative');
        $this->postJson('/api/auth/login', ['username' => $representative->username, 'password' => 'test-password', 'portal' => 'student'])->assertOk()->assertJsonPath('data.user.role.name', 'Batch Representative');
    }

    public function test_existing_admin_token_cannot_bypass_staff_or_student_portal_validation(): void
    {
        $admin = $this->makeUser('System Admin');
        $existing = $admin->createToken('existing-admin', ['active-role:'.$admin->role_id]);
        $credentials = ['username' => $admin->username, 'password' => 'test-password'];
        $this->withHeader('Authorization', 'Bearer '.$existing->plainTextToken);

        foreach (['staff', 'student'] as $portal) {
            $this->app['auth']->forgetGuards();
            $this->postJson('/api/auth/login', [...$credentials, 'portal' => $portal])
                ->assertForbidden()
                ->assertJsonPath('message', 'This account belongs to a different login portal. Please choose the correct portal.');
            $this->assertSame(1, $admin->tokens()->count());
            $this->assertNotNull(PersonalAccessToken::findToken($existing->plainTextToken));
            $this->app['auth']->forgetGuards();
            $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('data.active_role.canonical_id', 2);
        }

        $this->app['auth']->forgetGuards();
        $response = $this->postJson('/api/auth/login', [...$credentials, 'portal' => 'convener'])
            ->assertOk()->assertJsonPath('data.user.active_role.canonical_id', 2);
        $this->assertSame(1, $admin->tokens()->count());
        $this->assertNull(PersonalAccessToken::findToken($existing->plainTextToken));
        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', 'Bearer '.$response->json('data.token'))
            ->getJson('/api/auth/me')->assertOk()->assertJsonPath('data.active_role.canonical_id', 2);
    }

    public function test_inactive_token_holder_cannot_read_me_or_any_protected_route(): void
    {
        $this->actingAs($this->makeUser('System Admin', false), 'sanctum');
        $this->getJson('/api/auth/me')->assertForbidden();
        $this->getJson('/api/classes')->assertForbidden();
        $this->getJson('/api/users')->assertForbidden();
    }
}
