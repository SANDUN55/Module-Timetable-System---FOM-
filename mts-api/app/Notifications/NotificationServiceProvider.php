<?php

namespace App\Notifications;

use App\Notifications\Commands\DispatchNotifications;
use App\Notifications\Listeners\HandleNotificationEvent;
use App\Notifications\Support\NotificationEventTypes;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\ServiceProvider;

class NotificationServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        foreach (array_keys(NotificationEventTypes::all()) as $key) {
            Event::listen(NotificationEventTypes::eventClass($key), [HandleNotificationEvent::class, 'handle']);
        }
        if ($this->app->runningInConsole()) {
            $this->commands([DispatchNotifications::class]);
        }
    }
}
