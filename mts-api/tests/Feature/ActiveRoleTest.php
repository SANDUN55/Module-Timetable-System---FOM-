<?php

namespace Tests\Feature;

use App\Models\{ActivityType, Batch, BatchModule, BatchRepresentative, ClassModel, Module, Staff, User};
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\PersonalAccessToken;
use Tests\TestCase;

class ActiveRoleTest extends TestCase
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

    private function user(array $roles): User
    {
        $staff = Staff::create(['first_name' => 'Active', 'last_name' => 'Role', 'staff_type' => 'permanent', 'is_active' => true]);
        $user = User::create(['username' => 'active-'.Str::uuid(), 'name' => 'Role Test', 'password' => 'test-password',
            'staff_id' => $staff->id, 'role_id' => $roles[0], 'is_active' => true]);
        $user->syncAccountRoles($roles);
        return $user;
    }

    private function login(User $user)
    {
        $this->app['auth']->forgetGuards();
        $this->flushHeaders();
        return $this->postJson('/api/auth/login', ['username' => $user->username, 'password' => 'test-password']);
    }

    private function token(string $token): self
    {
        $this->app['auth']->forgetGuards();
        return $this->withHeader('Authorization', 'Bearer '.$token);
    }

    public function test_single_role_activates_and_multi_role_requires_selection(): void
    {
        $single = $this->user([6]);
        $this->login($single)->assertOk()->assertJsonPath('data.user.active_role.canonical_id', 6)
            ->assertJsonPath('data.user.requires_role_selection', false);
        $multi = $this->user([6, 5, 4]);
        $response = $this->login($multi)->assertOk()->assertJsonPath('data.user.active_role', null)
            ->assertJsonPath('data.user.requires_role_selection', true)->assertJsonCount(3, 'data.user.roles');
        $token = $response->json('data.token');
        $this->token($token)->getJson('/api/classes')->assertForbidden()->assertJsonPath('code', 'ACTIVE_ROLE_REQUIRED');
        $this->token($token)->getJson('/api/auth/me')->assertOk()->assertJsonPath('data.active_role', null)->assertJsonCount(0, 'data.permissions');
        $this->token($token)->postJson('/api/auth/active-role', ['role_id' => 2])->assertUnprocessable();
        $this->token($token)->postJson('/api/auth/active-role', ['role_id' => 6])->assertOk()->assertJsonPath('data.active_role.canonical_id', 6);
        $this->token($token)->getJson('/api/staff')->assertForbidden();
        $this->token($token)->postJson('/api/auth/active-role', ['role_id' => 5])->assertOk();
        $this->token($token)->getJson('/api/staff')->assertForbidden();
        $this->token($token)->getJson('/api/staff-options')->assertOk();
        $this->token($token)->getJson('/api/users')->assertForbidden();
        $this->token($token)->getJson('/api/auth/me')->assertJsonPath('data.active_role.canonical_id', 5);
        $this->assertSame(1, $multi->tokens()->count());
        $this->assertNotNull(PersonalAccessToken::findToken($token));
    }

    public function test_staff_login_automatically_activates_only_lecturer_without_role_selection(): void
    {
        $user = $this->user([4, 5, 6]);
        $response = $this->postJson('/api/auth/login', ['username' => $user->username, 'password' => 'test-password', 'portal' => 'staff'])
            ->assertOk()->assertJsonPath('data.user.active_role.canonical_id', 6)
            ->assertJsonPath('data.user.requires_role_selection', false)->assertJsonCount(1, 'data.user.switchable_roles');
        $token = $response->json('data.token');
        $this->token($token)->getJson('/api/classes')->assertOk();
        $this->token($token)->getJson('/api/staff')->assertForbidden();
        $this->token($token)->postJson('/api/auth/active-role', ['role_id' => 5])->assertUnprocessable();
        $this->token($token)->postJson('/api/auth/active-role', ['role_id' => 4])->assertUnprocessable();
        $this->token($token)->postJson('/api/auth/active-role', ['role_id' => 6])->assertOk();
        $this->token($token)->getJson('/api/auth/me')->assertJsonPath('data.active_role.canonical_id', 6)->assertJsonCount(1, 'data.switchable_roles');
        $this->token($token)->postJson('/api/auth/active-role', ['role_id' => 5])->assertUnprocessable();
    }

    public function test_legacy_single_role_tokens_work_but_legacy_multi_role_tokens_require_selection(): void
    {
        $single = $this->user([6]);
        $singleToken = $single->createToken('legacy')->plainTextToken;
        $this->token($singleToken)->getJson('/api/classes')->assertOk();
        $this->token($singleToken)->getJson('/api/auth/me')->assertJsonPath('data.active_role.canonical_id', 6);
        $multi = $this->user([5, 6]);
        $multiToken = $multi->createToken('legacy')->plainTextToken;
        $this->token($multiToken)->getJson('/api/classes')->assertForbidden()->assertJsonPath('code', 'ACTIVE_ROLE_REQUIRED');
        $this->token($multiToken)->postJson('/api/auth/active-role', ['role_id' => 6])->assertOk();
        $this->token($multiToken)->getJson('/api/classes')->assertOk();
    }

    public function test_revocation_invalidates_selection_without_destroying_authentication(): void
    {
        $user = $this->user([6, 5]);
        $token = $this->login($user)->json('data.token');
        $this->token($token)->postJson('/api/auth/active-role', ['role_id' => 5])->assertOk();
        $admin = $this->user([1]);
        $adminToken = $this->login($admin)->json('data.token');
        $this->token($adminToken)->patchJson('/api/users/'.$user->id.'/roles', ['role_ids' => [6]])->assertOk();
        $this->token($token)->getJson('/api/classes')->assertForbidden()->assertJsonPath('code', 'ACTIVE_ROLE_REQUIRED');
        $this->token($token)->getJson('/api/auth/me')->assertOk()->assertJsonPath('data.active_role', null)->assertJsonCount(1, 'data.roles');
        $this->token($token)->postJson('/api/auth/active-role', ['role_id' => 5])->assertUnprocessable();
        $this->token($token)->postJson('/api/auth/active-role', ['role_id' => 6])->assertOk();
        $this->token($token)->getJson('/api/classes')->assertOk();
        $user->update(['is_active' => false]);
        $this->token($token)->postJson('/api/auth/active-role', ['role_id' => 6])->assertForbidden();
    }

    public function test_client_headers_and_body_cannot_override_active_role_and_logout_revokes_it(): void
    {
        $user = $this->user([2, 6]);
        $token = $this->login($user)->json('data.token');
        $this->token($token)->postJson('/api/auth/active-role', ['role_id' => 6])->assertOk();
        $this->token($token)->withHeader('X-Active-Role', '2')->getJson('/api/users?active_role=2')->assertForbidden();
        $this->token($token)->postJson('/api/users', ['active_role' => 2, 'role_id' => 2])->assertForbidden();
        $me = $this->token($token)->getJson('/api/auth/me')->assertOk()->assertJsonPath('data.active_role.canonical_id', 6);
        $this->assertNotContains('users.create', $me->json('data.permissions'));
        $this->token($token)->postJson('/api/auth/logout')->assertOk();
        $this->token($token)->getJson('/api/auth/me')->assertUnauthorized();
    }

    public function test_chair_and_lecturer_and_manager_have_separate_assignment_scopes(): void
    {
        $user = $this->user([4, 5, 6]);
        $batch = Batch::create(['code' => 'AR-'.Str::random(7), 'academic_year' => '2026', 'current_year' => 1]);
        $assignments = collect([4, 5, 6])->map(function ($role) use ($user, $batch) {
            $module = Module::create(['code' => 'AR-'.Str::random(8), 'name' => 'Role Module '.$role]);
            return BatchModule::create(['batch_id' => $batch->id, 'module_id' => $module->id,
                'chair_id' => $role === 4 ? $user->staff_id : null, 'co_chair_id' => $role === 5 ? $user->staff_id : null, 'status' => 'draft']);
        });
        $activity = ActivityType::create(['code' => 'AR-'.Str::random(5), 'name' => 'Role Activity']);
        foreach ($assignments as $index => $assignment) {
            $class = ClassModel::create(['batch_module_id' => $assignment->id, 'activity_type_id' => $activity->id, 'class_date' => '2098-06-10', 'start_time' => '09:00', 'end_time' => '10:00', 'status' => 'published']);
            if ($index === 2) $class->staff()->attach($user->staff_id);
        }
        $token = $this->login($user)->json('data.token');
        foreach ([4, 5, 6] as $index => $role) {
            $this->token($token)->postJson('/api/auth/active-role', ['role_id' => $role])->assertOk();
            $this->token($token)->getJson('/api/batch-modules')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $assignments[$index]->id);
            $this->token($token)->getJson('/api/classes')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.batch_module_id', $assignments[$index]->id);
        }
        $this->token($token)->postJson('/api/auth/active-role', ['role_id' => 4])->assertOk();
        $this->token($token)->getJson('/api/batch-modules/'.$assignments[1]->id)->assertForbidden();
        $this->token($token)->patchJson('/api/batch-modules/'.$assignments[1]->id, ['start_date' => '2098-01-01'])->assertForbidden();
        $this->token($token)->patchJson('/api/batch-modules/'.$assignments[0]->id, ['start_date' => '2098-01-01'])->assertOk();
        $this->token($token)->postJson('/api/batch-modules/'.$assignments[1]->id.'/managers', ['manager_ids' => []])->assertForbidden();
        $this->token($token)->postJson('/api/batch-modules/'.$assignments[0]->id.'/managers', ['manager_ids' => []])->assertUnprocessable()->assertJsonValidationErrors('manager_ids');
        $this->token($token)->postJson('/api/classes', [])->assertForbidden();
    }

    public function test_no_valid_roles_and_invalid_student_combinations_are_denied(): void
    {
        $user = $this->user([6, 7]);
        $this->login($user)->assertForbidden();
        $this->assertSame(0, $user->tokens()->count());
        $token = $user->createToken('legacy', ['active-role:7'])->plainTextToken;
        $this->token($token)->getJson('/api/classes')->assertForbidden();
        $this->token($token)->postJson('/api/auth/active-role', ['role_id' => 6])->assertUnprocessable();
        $user->syncAccountRoles([7]);
        $user->update(['staff_id' => null]);
        $this->login($user)->assertOk()->assertJsonPath('data.user.active_role.canonical_id', 7);
        $user->roles()->detach();
        $user->update(['role_id' => null]);
        $this->login($user)->assertForbidden();
    }
}
