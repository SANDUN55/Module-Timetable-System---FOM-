<?php

namespace App\Notifications\Listeners;

use App\Notifications\Events\NotificationEvent;
use App\Notifications\Services\NotificationService;
use Illuminate\Support\Facades\Log;

class HandleNotificationEvent
{
    public function handle(NotificationEvent $event): void
    {
        try {
            app(NotificationService::class)->process($event->eventId);
        } catch (\Throwable $e) {
            Log::error('MTS notification event awaits recovery.', ['event_id' => $event->eventId, 'exception_type' => get_class($e)]);
        }
    }
}
