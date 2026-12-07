<?php

return [
    'enabled' => env('GOOGLE_HOLIDAYS_ENABLED', true),
    'calendar_id' => env('GOOGLE_HOLIDAYS_CALENDAR_ID', 'en.lk.official#holiday@group.v.calendar.google.com'),
    'label' => env('GOOGLE_HOLIDAYS_LABEL', 'Sri Lankan public holidays'),
];
