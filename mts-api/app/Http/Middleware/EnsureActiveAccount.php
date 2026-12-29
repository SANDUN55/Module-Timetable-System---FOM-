<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureActiveAccount
{
    public function handle(Request $request, Closure $next): Response
    {
        if (!$request->user()?->canAuthenticate()) {
            return response()->json([
                'success' => false,
                'code' => 'ACCOUNT_INACTIVE',
                'message' => 'Your account is inactive. Please contact the administrator.',
            ], 403);
        }

        $request->user()->load(['role', 'roles']);
        \App\Support\ActiveRole::resolve($request->user());
        return $next($request);
    }
}
