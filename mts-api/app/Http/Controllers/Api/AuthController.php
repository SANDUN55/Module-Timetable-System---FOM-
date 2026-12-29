<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\RolePolicy;
use App\Support\ActiveRole;
use Laravel\Sanctum\PersonalAccessToken;
use App\Services\ExternalAuthentication;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    /*
    |--------------------------------------------------------------------------
    | Login
    |--------------------------------------------------------------------------
    */

    public function login(Request $request)
    {
        $request->validate([
            'username' => 'required|string',
            'password' => 'required|string',
            'portal' => 'nullable|in:staff,student,convener,conveyor',
        ]);

        $user = User::with(['role', 'staff', 'batchRepresentative'])
            ->where('username', $request->username)
            ->first();

        if (!$user) {
            throw ValidationException::withMessages([
                'username' => ['The provided credentials are incorrect.'],
            ]);
        }

        if (!$user->canAuthenticate()) {
            return response()->json(['success' => false, 'message' => 'Your account is inactive. Please contact the administrator.'], 403);
        }

        if ($user->user_auth === 'l') {
            $passwordMatches = app(ExternalAuthentication::class)->authenticate($user->username, $request->password);
        } elseif ($user->user_auth === 'm') {
            $passwordMatches = $this->verifyLocalPassword($user, $request->password);
        } else {
            return response()->json(['success' => false, 'message' => 'This account has an unsupported authentication method. Please contact the administrator.'], 403);
        }

        if (!$passwordMatches) {
            throw ValidationException::withMessages([
                'username' => ['The provided credentials are incorrect.'],
            ]);
        }

        /*
        |--------------------------------------------------------------------------
        | Check Role
        |--------------------------------------------------------------------------
        */

        if (ActiveRole::available($user)->isEmpty()) {
            return response()->json([
                'success' => false,
                'message' => 'No role has been assigned to your account. Please contact the administrator.',
            ], 403);
        }

        if ($request->filled('portal') && !RolePolicy::acceptsPortal($user, $request->string('portal')->toString())) {
            return response()->json([
                'success' => false,
                'message' => 'This account belongs to a different login portal. Please choose the correct portal.',
            ], 403);
        }

        /*
        |--------------------------------------------------------------------------
        | Revoke Previous Tokens
        |--------------------------------------------------------------------------
        | Single-device login
        */

        $user->tokens()->delete();

        /*
        |--------------------------------------------------------------------------
        | Create Token
        |--------------------------------------------------------------------------
        */

        $staffPortal = $request->input('portal') === 'staff';
        $roles = ActiveRole::available($user)->when($staffPortal, fn ($roles) => $roles->filter(fn ($role) => RolePolicy::idForName($role->name) === 6))->values();
        $user->activeRoleResolved = true;
        $user->activeRoleId = $roles->count() === 1 ? (int) $roles->first()->id : null;
        $abilities = $user->activeRoleId ? ['active-role:'.$user->activeRoleId] : ['role-selection'];
        if ($staffPortal) $abilities[] = 'portal:staff';
        $issued = $user->createToken('mts-api-token', $abilities);
        $user->withAccessToken($issued->accessToken);
        $token = $issued->plainTextToken;

        return response()->json([
            'success' => true,
            'message' => 'Login successful',

            'data' => [
                'user' => $this->accountData($user),

                'token' => $token,
            ],
        ]);
    }


    /*
    |--------------------------------------------------------------------------
    | Current User
    |--------------------------------------------------------------------------
    */

    public function me(Request $request)
    {
        $user = $request->user()->load([
            'role',
            'staff',
            'batchRepresentative',
        ]);

        return response()->json([
            'success' => true,

            'data' => $this->accountData($user),
        ]);
    }

    public function switchRole(Request $request)
    {
        $data = $request->validate(['role_id' => 'required|integer']);
        $user = $request->user();
        $token = $user->currentAccessToken();
        abort_unless($token instanceof PersonalAccessToken, 403, 'A personal access token is required.');
        \Illuminate\Support\Facades\DB::transaction(function () use ($user, $token, $data) {
            $locked = User::lockForUpdate()->findOrFail($user->id);
            $locked->withAccessToken($token);
            if (!ActiveRole::choices($locked)->contains('id', (int) $data['role_id'])) {
                throw ValidationException::withMessages(['role_id' => 'This role is not available for your account.']);
            }
            $lockedToken = PersonalAccessToken::whereKey($token->id)->lockForUpdate()->first();
            abort_unless($lockedToken && (int) $lockedToken->tokenable_id === (int) $user->id, 401);
            $abilities = ['active-role:'.(int) $data['role_id']];
            if (in_array('portal:staff', $lockedToken->abilities ?? [], true)) $abilities[] = 'portal:staff';
            $lockedToken->forceFill(['abilities' => $abilities])->save();
        });
        $user->activeRoleId = (int) $data['role_id'];
        return response()->json(['success' => true, 'message' => 'Active role updated.', 'data' => $this->accountData($user)]);
    }

    public function changePassword(Request $request)
    {
        abort_unless($request->user()->user_auth === 'm', 403, 'Only local accounts can change their password here.');

        $data = $request->validate([
            'current_password' => 'required|string|max:255',
            'password' => 'required|string|min:8|max:255|confirmed|different:current_password',
            'password_confirmation' => 'required|string|max:255',
        ]);
        $token = $request->user()->currentAccessToken();

        DB::transaction(function () use ($request, $data, $token) {
            $user = User::whereKey($request->user()->id)->lockForUpdate()->firstOrFail();
            abort_unless($user->is_active && $user->user_auth === 'm', 403, 'Only active local accounts can change their password here.');
            if ($token instanceof PersonalAccessToken) {
                abort_unless($user->tokens()->whereKey($token->id)->exists(), 401, 'Unauthenticated.');
            }
            if (!$this->verifyLocalPassword($user, $data['current_password'])) {
                throw ValidationException::withMessages(['current_password' => 'Your current password is incorrect.']);
            }

            $user->update(['password' => $data['password']]);
            // Keep this session and its selected role; revoke any other API sessions.
            $user->tokens()->when($token instanceof PersonalAccessToken,
                fn ($query) => $query->where('id', '!=', $token->id))->delete();
        });

        return response()->json(['success' => true, 'message' => 'Your password has been updated.']);
    }

    private function accountData(User $user): array
    {
        $serializeRole = fn ($role) => [
            'id' => $role->id, 'canonical_id' => RolePolicy::idForName($role->name),
            'name' => RolePolicy::canonicalName($role->name) ?? $role->name,
        ];
        return [
            'id' => $user->id, 'username' => $user->username, 'name' => $user->name, 'email' => $user->email,
            'user_auth' => $user->user_auth, 'is_active' => $user->is_active,
            'role' => $user->role ? $serializeRole($user->role) : null,
            'roles' => ActiveRole::available($user)->map($serializeRole)->all(),
            'switchable_roles' => ActiveRole::choices($user)->map($serializeRole)->all(),
            'active_role' => ActiveRole::selected($user) ? $serializeRole(ActiveRole::selected($user)) : null,
            'requires_role_selection' => $user->activeRoleId === null,
            'permissions' => $user->permissionNames(),
            'other_programmes' => app(\App\Services\ProgramAccess::class)->capabilities($user),
            'staff' => $user->staff, 'batch_representative' => $user->batchRepresentative,
        ];
    }

    private function verifyLocalPassword(User $user, string $password): bool
    {
        $stored = (string) $user->getRawOriginal('password');
        if ($stored === '') return false;
        if ((password_get_info($stored)['algoName'] ?? 'unknown') !== 'unknown') {
            return Hash::check($password, $stored);
        }
        // Preserve the existing one-time upgrade of legacy database-created passwords.
        if (!hash_equals($stored, $password)) return false;
        $user->update(['password' => $password]);
        return true;
    }


    /*
    |--------------------------------------------------------------------------
    | Logout
    |--------------------------------------------------------------------------
    */

    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()?->delete();

        return response()->json([
            'success' => true,
            'message' => 'Logged out successfully',
        ]);
    }
}
