<?php

use App\Notifications\Controllers\NotificationLogController;
use App\Notifications\Controllers\NotificationMailController;
use App\Notifications\Controllers\NotificationSettingsController;
use App\Notifications\Controllers\NotificationTemplateController;
use App\Notifications\Support\AuthorizeNotificationManagement;
use Illuminate\Support\Facades\Route;

Route::middleware(AuthorizeNotificationManagement::class)->group(function () {
    Route::get('notification-settings', [NotificationSettingsController::class, 'index']);
    Route::put('notification-settings/global', [NotificationSettingsController::class, 'global']);
    Route::get('notification-settings/events', [NotificationSettingsController::class, 'events']);
    Route::put('notification-settings/events/{key}', [NotificationSettingsController::class, 'updateEvent']);
    Route::get('notification-settings/users', [NotificationSettingsController::class, 'users']);
    Route::put('notification-settings/users/{id}', [NotificationSettingsController::class, 'updateUser']);
    Route::get('notification-templates', [NotificationTemplateController::class, 'index']);
    Route::get('notification-templates/{key}', [NotificationTemplateController::class, 'show']);
    Route::put('notification-templates/{key}', [NotificationTemplateController::class, 'update']);
    Route::post('notification-templates/{key}/preview', [NotificationTemplateController::class, 'preview']);
    Route::post('notification-templates/{key}/restore', [NotificationTemplateController::class, 'restore']);
    Route::get('notification-logs', [NotificationLogController::class, 'index']);
    Route::get('notification-logs/{id}', [NotificationLogController::class, 'show']);
    Route::post('notification-logs/{id}/retry', [NotificationLogController::class, 'retry'])->middleware('throttle:notification-admin');
    Route::get('notification-mail-status', [NotificationMailController::class, 'status']);
    Route::post('notification-test-email', [NotificationMailController::class, 'test'])->middleware('throttle:notification-admin');
});
