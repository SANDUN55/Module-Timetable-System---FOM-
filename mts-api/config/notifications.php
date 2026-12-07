<?php

return [
    'application_url' => env('MTS_FRONTEND_URL', 'http://127.0.0.1:5173'),
    'queue_connection' => env('NOTIFICATION_QUEUE_CONNECTION', 'database'),
    'queue' => 'notifications',
    'max_attempts' => 3,
    'lease_seconds' => 120,
];
