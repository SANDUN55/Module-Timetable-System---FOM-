<?php

namespace App\Notifications\Support;

final class NotificationVariables
{
    public static function all(): array
    {
        return [
            'recipient_name', 'module_name', 'module_code', 'batch_code', 'class_topic', 'class_date', 'start_time',
            'end_time', 'venue', 'lecturer_names', 'old_date', 'new_date', 'old_time', 'new_time', 'old_venue',
            'new_venue', 'application_url', 'action_url', 'notification_purpose', 'reason', 'confirmed_by',
            'confirmed_at', 'confirmation_result', 'confirmation_note',
        ];
    }
}
