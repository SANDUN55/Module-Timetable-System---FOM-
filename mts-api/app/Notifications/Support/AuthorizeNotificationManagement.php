<?php

namespace App\Notifications\Support;

use App\Support\RolePolicy;
use Closure;
use Illuminate\Http\Request;

class AuthorizeNotificationManagement
{
    public function handle(Request $request, Closure $next)
    {
        abort_unless($request->user() && RolePolicy::can($request->user(), 'notifications.manage'),
            403, 'Notification management requires an active administrator role and notifications.manage permission.');

        return $next($request);
    }
}
