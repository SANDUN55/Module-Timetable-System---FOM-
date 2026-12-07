<?php

use App\Notifications\Support\CaptureNotifications;
use Illuminate\Support\Facades\Route;

require __DIR__.'/api/public.php';

Route::middleware(['auth:sanctum', 'active', CaptureNotifications::class, 'lab.bookings'])->group(function () {
    require app_path('Notifications/routes.php');
    require __DIR__.'/api/timetable.php';
    require __DIR__.'/api/administration.php';
    require __DIR__.'/api/other-programmes.php';
});
