<?php

namespace App\Notifications\Events;

use Illuminate\Contracts\Events\ShouldDispatchAfterCommit;

abstract class NotificationEvent implements ShouldDispatchAfterCommit
{
    public function __construct(public string $eventId) {}
}
