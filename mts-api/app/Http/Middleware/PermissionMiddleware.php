<?php

namespace App\Http\Middleware;

use App\Support\RolePolicy;
use Closure;
use Illuminate\Http\Request;

class PermissionMiddleware
{
    public function handle(Request $request, Closure $next, string $permission)
    {
        abort_unless($request->user(), 401, 'Unauthenticated.');
        if (!$request->user()->activeRoleId) {
            return response()->json(['success' => false, 'code' => 'ACTIVE_ROLE_REQUIRED',
                'message' => 'Select an available role to continue.'], 403);
        }
        abort_unless(RolePolicy::can($request->user(), $permission),
            403, 'You do not have permission to perform this action.');
        return $next($request);
    }
}
