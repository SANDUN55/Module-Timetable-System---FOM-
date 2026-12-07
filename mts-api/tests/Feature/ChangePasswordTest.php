<?php

namespace Tests\Feature;

use App\Models\{Role, Staff, User};
use App\Services\DeanAssignment;
use Illuminate\Support\Facades\{DB, Hash, Http};
use Illuminate\Support\Str;
use Laravel\Sanctum\PersonalAccessToken;
use Tests\TestCase;

class ChangePasswordTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        DB::beginTransaction();
        Http::preventStrayRequests();
    }

    protected function tearDown(): void
    {
        DB::rollBack();
        parent::tearDown();
    }

    private function account(string $role = 'System Admin', string $method = 'm'): User
    {
        if ($role === 'Dean') {
            $staff = Staff::create(['first_name' => 'Password', 'last_name' => 'Dean', 'staff_type' => 'temporary', 'is_active' => true]);
            $user = $this->account('Lecturer', $method);
            $user->update(['staff_id' => $staff->id]);
            app(DeanAssignment::class)->change($this->account('Super Admin'), $user->id, null, false);
            $user = $user->fresh();
            $user->syncAccountRoles([DeanAssignment::roleIds()[0]]);
            return $user->fresh();
        }
        return User::create(['username' => 'password-'.Str::uuid(), 'name' => 'Password Test',
            'email' => Str::uuid().'@example.test', 'password' => 'original-password', 'user_auth' => $method,
            'is_active' => true, 'role_id' => Role::where('name', $role)->firstOrFail()->id]);
    }

    private function token(string $token): self
    {
        $this->app['auth']->forgetGuards();
        $this->flushHeaders();
        return $this->withHeader('Authorization', 'Bearer '.$token);
    }

    private function payload(string $current = 'original-password', string $next = 'replacement-password'): array
    {
        return ['current_password' => $current, 'password' => $next, 'password_confirmation' => $next];
    }

    public function test_every_local_role_can_change_its_own_password_and_keep_the_current_session(): void
    {
        $other = $this->account();
        $otherToken = $other->createToken('another-user')->plainTextToken;
        foreach (['Super Admin', 'System Admin', 'Dean', 'Module Chair', 'Timetable Manager', 'Lecturer', 'Batch Representative'] as $role) {
            $user = $this->account($role);
            $original = $user->getAttributes();
            $abilities = ['active-role:'.$user->role_id];
            $current = $user->createToken('current-session', $abilities);
            $user->createToken('other-session');
            $this->token($current->plainTextToken)->putJson('/api/auth/password', [
                ...$this->payload(), 'user_id' => $other->id, 'name' => 'Must not save', 'user_auth' => 'l',
            ])->assertOk()->assertJsonPath('success', true)->assertDontSee('replacement-password')->assertJsonMissingPath('data.password');
            $fresh = $user->fresh();
            $this->assertTrue(Hash::check('replacement-password', $fresh->password));
            $this->assertFalse(Hash::check('original-password', $fresh->password));
            foreach (['username', 'name', 'email', 'role_id', 'user_auth', 'is_active'] as $field) {
                $this->assertEquals($original[$field], $fresh->getAttributes()[$field]);
            }
            $this->assertSame(1, $user->tokens()->count());
            $this->assertSame($abilities, PersonalAccessToken::findToken($current->plainTextToken)->abilities);
            $this->token($current->plainTextToken)->getJson('/api/auth/me')->assertOk()->assertJsonPath('data.id', $user->id);
        }
        $this->assertTrue(Hash::check('original-password', $other->fresh()->password));
        $this->assertNotNull(PersonalAccessToken::findToken($otherToken));
        Http::assertNothingSent();
    }

    public function test_new_password_works_at_login_and_the_old_password_is_rejected(): void
    {
        $user = $this->account();
        $token = $user->createToken('current')->plainTextToken;
        $this->token($token)->putJson('/api/auth/password', $this->payload())->assertOk();
        $this->app['auth']->forgetGuards();
        $this->flushHeaders();
        $this->postJson('/api/auth/login', ['username' => $user->username, 'password' => 'original-password'])->assertUnprocessable();
        $this->postJson('/api/auth/login', ['username' => $user->username, 'password' => 'replacement-password'])->assertOk();
        Http::assertNothingSent();
    }

    public function test_incorrect_current_password_keeps_the_hash_and_all_sessions_unchanged(): void
    {
        $user = $this->account();
        $hash = $user->password;
        $token = $user->createToken('current')->plainTextToken;
        $user->createToken('other');
        foreach (['incorrect-password', '12345678'] as $incorrect) {
            $this->token($token)->putJson('/api/auth/password', $this->payload($incorrect))
                ->assertUnprocessable()->assertJsonValidationErrors('current_password');
            $this->assertSame($hash, $user->fresh()->password);
            $this->assertSame(2, $user->tokens()->count());
        }
        $this->token($token)->getJson('/api/auth/me')->assertOk()
            ->assertJsonMissingPath('data.password')->assertJsonMissingPath('data.current_password');
    }

    public function test_required_fields_length_confirmation_and_password_reuse_are_validated(): void
    {
        $user = $this->account();
        $hash = $user->password;
        $token = $user->createToken('current')->plainTextToken;
        foreach ([
            [[], ['current_password', 'password', 'password_confirmation']],
            [['current_password' => 'original-password'], ['password', 'password_confirmation']],
            [$this->payload(next: 'short'), ['password']],
            [[...$this->payload(), 'password_confirmation' => 'does-not-match'], ['password']],
            [$this->payload(next: 'original-password'), ['password']],
            [$this->payload(next: str_repeat('a', 256)), ['password', 'password_confirmation']],
        ] as [$payload, $fields]) {
            $this->token($token)->putJson('/api/auth/password', $payload)->assertUnprocessable()->assertJsonValidationErrors($fields);
            $this->assertSame($hash, $user->fresh()->password);
            $this->assertSame(1, $user->tokens()->count());
        }
    }

    public function test_external_and_unsupported_accounts_cannot_change_password_or_contact_the_provider(): void
    {
        foreach (['l', 'x'] as $method) {
            $user = $this->account(method: $method);
            $hash = $user->password;
            $token = $user->createToken('current')->plainTextToken;
            $this->token($token)->putJson('/api/auth/password', $this->payload())->assertForbidden();
            $this->assertSame($hash, $user->fresh()->password);
            $this->assertSame($method, $user->fresh()->user_auth);
            $this->assertSame(1, $user->tokens()->count());
        }
        Http::assertNothingSent();
    }

    public function test_guests_and_inactive_accounts_cannot_change_password(): void
    {
        $this->putJson('/api/auth/password', $this->payload())->assertUnauthorized();
        $user = $this->account();
        $hash = $user->password;
        $token = $user->createToken('current')->plainTextToken;
        $user->update(['is_active' => false]);
        $this->token($token)->putJson('/api/auth/password', $this->payload())->assertForbidden();
        $this->assertSame($hash, $user->fresh()->password);
    }

    public function test_legacy_plaintext_passwords_are_verified_and_the_new_password_is_hashed(): void
    {
        $user = $this->account();
        DB::table('users')->where('id', $user->id)->update(['password' => 'legacy-plain-password']);
        $token = $user->createToken('current')->plainTextToken;
        $this->token($token)->putJson('/api/auth/password', $this->payload('wrong-legacy-password'))
            ->assertUnprocessable()->assertJsonValidationErrors('current_password');
        $this->assertSame('legacy-plain-password', $user->fresh()->getRawOriginal('password'));
        $this->token($token)->putJson('/api/auth/password', $this->payload('legacy-plain-password'))->assertOk();
        $this->assertTrue(Hash::check('replacement-password', $user->fresh()->password));
        $this->assertSame(1, $user->tokens()->count());
    }

    public function test_password_whitespace_is_preserved(): void
    {
        $user = $this->account();
        $user->update(['password' => ' current password ']);
        $token = $user->createToken('current')->plainTextToken;
        $this->token($token)->putJson('/api/auth/password', $this->payload(' current password ', ' new password '))->assertOk();
        $this->assertTrue(Hash::check(' new password ', $user->fresh()->password));
        $this->assertFalse(Hash::check('new password', $user->fresh()->password));
    }

    public function test_repeated_attempts_are_throttled_per_account_across_tokens(): void
    {
        $user = $this->account();
        $hash = $user->password;
        $first = $user->createToken('first')->plainTextToken;
        $second = $user->createToken('second')->plainTextToken;
        for ($attempt = 0; $attempt < 6; $attempt++) {
            $this->token($first)->putJson('/api/auth/password', $this->payload('incorrect-password'))->assertUnprocessable();
        }
        $this->token($second)->putJson('/api/auth/password', $this->payload())->assertStatus(429);
        $this->assertSame($hash, $user->fresh()->password);
        $this->assertSame(2, $user->tokens()->count());
    }

    public function test_password_changes_preserve_a_pending_active_role_selection(): void
    {
        $user = $this->account('System Admin');
        $user->syncAccountRoles([$user->role_id, Role::where('name', 'Super Admin')->value('id')]);
        $this->assertCount(2, $user->assignedRoles());
        $current = $user->createToken('selection', ['role-selection']);
        $this->token($current->plainTextToken)->putJson('/api/auth/password', $this->payload())->assertOk();
        $this->assertSame(['role-selection'], PersonalAccessToken::findToken($current->plainTextToken)->abilities);
        $this->token($current->plainTextToken)->getJson('/api/auth/me')->assertOk()->assertJsonPath('data.active_role', null);
    }
}
