<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\PublicController;
use Illuminate\Support\Facades\Route;

// Public timetables expose only published classes and safe catalogue fields.
Route::prefix('public')->group(function () {
    Route::get('home', [PublicController::class, 'home']);
    Route::get('upcoming-classes', [PublicController::class, 'upcoming']);
    Route::get('classes', [PublicController::class, 'classes']);
    Route::get('holidays', [PublicController::class, 'holidays']);
});

Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:login');
