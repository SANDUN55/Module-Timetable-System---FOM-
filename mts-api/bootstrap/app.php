<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware) {
        $middleware->alias([
            'role' => \App\Http\Middleware\RoleMiddleware::class,
            'capability' => \App\Http\Middleware\PermissionMiddleware::class,
            'active' => \App\Http\Middleware\EnsureActiveAccount::class,
            'lab.bookings' => \App\Http\Middleware\CoordinateLabBookings::class,
        ]);
        // Deny inaccessible API records before implicit bindings can disclose existence.
        foreach ([\App\Http\Middleware\EnsureActiveAccount::class, \App\Http\Middleware\RoleMiddleware::class,
            \App\Http\Middleware\PermissionMiddleware::class, \App\Notifications\Support\AuthorizeNotificationManagement::class] as $guard) {
            $middleware->prependToPriorityList(\Illuminate\Routing\Middleware\SubstituteBindings::class, $guard);
        }
    })
    ->withExceptions(function (Exceptions $exceptions) {
        $exceptions->render(function (\Illuminate\Database\QueryException $e, \Illuminate\Http\Request $request) {
            if (in_array($e->getConnectionName(), ['labls', 'lab_legacy'], true) && $request->is('api/*')) {
                return response()->json(['success' => false, 'code' => 'LAB_SERVICE_UNAVAILABLE',
                    'message' => 'Laboratory availability could not be checked. Please retry. No conflicting reservation will be accepted.'], 503);
            }
        });
        $exceptions->render(function (\App\Exceptions\LabBookingUnavailable $e) {
            return response()->json(['success' => false, 'code' => 'LAB_SERVICE_UNAVAILABLE', 'message' => $e->getMessage()], 503);
        });
    })
    ->create();
