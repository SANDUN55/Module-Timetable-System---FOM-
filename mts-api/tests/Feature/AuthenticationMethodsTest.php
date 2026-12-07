<?php

namespace Tests\Feature;

use App\Models\{Role, User};
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\{DB, Hash, Http};
use Illuminate\Support\Str;
use Tests\TestCase;

class AuthenticationMethodsTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        DB::beginTransaction();
        Http::preventStrayRequests();
        config(['external_auth.driver' => 'http', 'external_auth.http.url' => 'https://identity.example.test/login']);
    }

    protected function tearDown(): void
    {
        DB::rollBack();
        parent::tearDown();
    }

    private function account(string $method = 'm'): User
    {
        return User::create(['username' => 'auth-' . Str::uuid(), 'name' => 'Authentication Test',
            'password' => 'stored-local-password', 'user_auth' => $method, 'is_active' => true,
            'role_id' => Role::where('name', 'System Admin')->firstOrFail()->id]);
    }

    private function login(User $user, string $password = 'stored-local-password', ?string $portal = null)
    {
        return $this->postJson('/api/auth/login', ['username' => $user->username, 'password' => $password, 'portal' => $portal]);
    }

    public function test_local_credentials_never_call_external_authentication(): void
    {
        Http::fake();
        $user = $this->account();
        $this->login($user)->assertOk()->assertJsonPath('data.user.user_auth', 'm')->assertJsonMissingPath('data.user.password');
        $this->login($user, 'incorrect-password')->assertUnprocessable();
        Http::assertNothingSent();
    }

    public function test_external_success_uses_only_system_roles_and_replaces_previous_tokens(): void
    {
        $user = $this->account('l');
        $user->createToken('previous');
        Http::fake(['*' => Http::response(['loginStatus' => true, 'roles' => ['Super Admin'], 'empcode' => 'untrusted'])]);
        $response = $this->login($user, 'directory-password')->assertOk()->assertJsonPath('data.user.user_auth', 'l')
            ->assertJsonPath('data.user.role.name', 'System Admin')->assertJsonPath('data.user.roles.0.name', 'System Admin');
        $this->assertNotEmpty($response->json('data.token'));
        $this->assertNotContains('users.create', $response->json('data.user.permissions'));
        $this->assertSame(1, $user->tokens()->count());
        $this->assertTrue(Hash::check('stored-local-password', $user->fresh()->password));
        Http::assertSent(fn ($request) => $request->url() === 'https://identity.example.test/login'
            && $request['username'] === $user->username && $request['password'] === 'directory-password');
    }

    public function test_external_rejection_never_falls_back_to_matching_local_password(): void
    {
        $user = $this->account('l');
        Http::fakeSequence()->push(['loginStatus' => false])->push(['state' => false])->push(['loginStatus' => 'true']);
        $this->login($user)->assertUnprocessable();
        $this->login($user)->assertUnprocessable();
        $this->login($user)->assertStatus(503);
        $this->assertSame(0, $user->tokens()->count());
    }

    public function test_external_http_failures_and_malformed_responses_issue_no_tokens(): void
    {
        $user = $this->account('l');
        $sequence = Http::fakeSequence();
        foreach ([500, 429, 302, 404, 401, 403] as $status) $sequence->push(['loginStatus' => true], $status);
        $sequence->push('not-json');
        foreach ([500, 429, 302, 404] as $status) {
            $this->login($user)->assertStatus(503)->assertJsonMissingPath('data.token');
        }
        foreach ([401, 403] as $status) {
            $this->login($user)->assertUnprocessable();
        }
        $this->login($user)->assertStatus(503);
        $this->assertSame(0, $user->tokens()->count());
    }

    public function test_external_connection_failure_is_reported_without_provider_details(): void
    {
        $user = $this->account('l');
        Http::fake(fn () => throw new ConnectionException('provider-secret-error'));
        $this->login($user)->assertStatus(503)->assertDontSee('provider-secret-error');
        $this->assertSame(0, $user->tokens()->count());
    }

    public function test_inactive_unknown_and_unsupported_accounts_do_not_contact_provider(): void
    {
        Http::fake();
        $user = $this->account('l');
        $user->update(['is_active' => false]);
        $this->login($user)->assertForbidden();
        $this->postJson('/api/auth/login', ['username' => 'absent-' . Str::uuid(), 'password' => 'password'])->assertUnprocessable();
        $user->update(['is_active' => true, 'user_auth' => 'x']);
        $this->login($user)->assertForbidden();
        Http::assertNothingSent();
    }

    public function test_missing_provider_configuration_fails_closed(): void
    {
        Http::fake();
        $user = $this->account('l');
        config(['external_auth.http.url' => null]);
        $this->login($user)->assertStatus(503);
        config(['external_auth.driver' => 'ldap', 'external_auth.ldap.url' => null]);
        $this->login($user)->assertStatus(503);
        Http::assertNothingSent();
    }

    public function test_secondary_roles_require_selection_before_operational_permissions(): void
    {
        $user = $this->account();
        $lecturer = Role::where('name', 'Lecturer')->firstOrFail();
        $user->syncAccountRoles([$lecturer->id, $user->role_id]);
        $this->login($user, 'stored-local-password', 'staff')->assertOk()->assertJsonCount(2, 'data.user.roles');
        $this->actingAs($user->fresh(), 'sanctum');
        $this->getJson('/api/users')->assertForbidden()->assertJsonPath('code', 'ACTIVE_ROLE_REQUIRED');
        $this->getJson('/api/auth/me')->assertOk()->assertJsonCount(2, 'data.roles');
    }
}
