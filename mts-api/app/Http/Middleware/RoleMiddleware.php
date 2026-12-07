<?php

namespace App\Http\Middleware;

use Closure;
use App\Support\RolePolicy;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RoleMiddleware
{
    public function handle(
        Request $request,
        Closure $next,
        ...$roles
    ): Response {
        $user = $request->user();

        if (!$user) {
            return response()->json([
                'success' => false,
                'message' => 'Unauthenticated.',
            ], 401);
        }

        // Make sure the latest role relationship is loaded
        if ($user->assignedRoles()->isEmpty()) {
            return response()->json([
                'success' => false,
                'message' => 'No role has been assigned to this account.',
            ], 403);
        }

        $roles = array_merge(...array_map(fn ($role) => explode('|', $role), $roles));

        if (!$user->activeRoleId) {
            return response()->json(['success' => false, 'code' => 'ACTIVE_ROLE_REQUIRED',
                'message' => 'Select an available role to continue.'], 403);
        }

        if (!RolePolicy::allows($user, $roles)) {
            return response()->json([
                'success' => false,
                'message' => 'You do not have permission to perform this action.',
            ], 403);
        }

        return $next($request);
    }
}
