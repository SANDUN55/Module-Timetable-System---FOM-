<?php

use App\Http\Controllers\Api\ActivityTypeController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BatchController;
use App\Http\Controllers\Api\BatchModuleController;
use App\Http\Controllers\Api\BatchRepresentativeController;
use App\Http\Controllers\Api\ClassAttendanceController;
use App\Http\Controllers\Api\ClassController;
use App\Http\Controllers\Api\ClassRescheduleRequestController;
use App\Http\Controllers\Api\DepartmentController;
use App\Http\Controllers\Api\HolidayController;
use App\Http\Controllers\Api\LaboratoryController;
use App\Http\Controllers\Api\LecturerHoursController;
use App\Http\Controllers\Api\ModuleController;
use App\Http\Controllers\Api\StaffController;
use Illuminate\Support\Facades\Route;

Route::middleware('role:1,2,3,4,5,6,7')->group(function () {
    Route::get('laboratories', [LaboratoryController::class, 'index']);
    Route::get('laboratories/available', [LaboratoryController::class, 'available']);
    Route::get('laboratories/{laboratory}/availability', [LaboratoryController::class, 'calendar']);
});
Route::get('auth/me', [AuthController::class, 'me']);
Route::post('auth/logout', [AuthController::class, 'logout']);
Route::put('auth/password', [AuthController::class, 'changePassword'])->middleware('throttle:password-change');
Route::post('auth/active-role', [AuthController::class, 'switchRole']);
Route::get('lecturer-hours', [LecturerHoursController::class, 'index'])->middleware('role:1,2,3,4,6');
Route::get('lecturer-hours/options', [LecturerHoursController::class, 'options'])->middleware('role:1,2,3,4,6');
Route::get('lecturer-hours/export', [LecturerHoursController::class, 'export'])->middleware('role:1,2,3,4,6');
Route::get('manual-teaching-hours', [\App\Http\Controllers\Api\ManualTeachingHoursController::class, 'index'])->middleware('role:1,3');
Route::middleware('role:1')->group(function () {
    Route::post('manual-teaching-hours', [\App\Http\Controllers\Api\ManualTeachingHoursController::class, 'store']);
    Route::patch('manual-teaching-hours/{manual_teaching_hour}', [\App\Http\Controllers\Api\ManualTeachingHoursController::class, 'update']);
    Route::delete('manual-teaching-hours/{manual_teaching_hour}', [\App\Http\Controllers\Api\ManualTeachingHoursController::class, 'destroy']);
});
Route::get('reschedule-requests', [ClassRescheduleRequestController::class, 'index'])->middleware('role:1,2,4,6');
Route::get('reschedule-request-notifications', [ClassRescheduleRequestController::class, 'notifications'])->middleware('role:1,2,4,6');
Route::post('reschedule-request-notifications/read', [ClassRescheduleRequestController::class, 'markNotificationsRead'])->middleware('role:1,2,4,6');
Route::post('classes/{class}/reschedule-requests', [ClassRescheduleRequestController::class, 'store'])->middleware('role:6');
Route::post('reschedule-requests/{reschedule_request}/review', [ClassRescheduleRequestController::class, 'review'])->middleware('role:1,2,4');

// Dean has faculty timetable read access; chairs retain their own module scopes.
Route::middleware('role:1,2,3,4,5,6,7')->group(function () {
    Route::get('batch-modules', [BatchModuleController::class, 'index']);
    Route::get('batch-modules/{batch_module}', [BatchModuleController::class, 'show']);
    Route::get('classes', [ClassController::class, 'index']);
    Route::get('classes/{class}', [ClassController::class, 'show']);
    Route::get('batches', [BatchController::class, 'index']);
    Route::get('batches/{batch}', [BatchController::class, 'show']);
    Route::get('modules', [ModuleController::class, 'index']);
    Route::get('modules/{module}', [ModuleController::class, 'show']);
    Route::get('holidays', [HolidayController::class, 'index']);
    Route::get('holidays/{holiday}', [HolidayController::class, 'show']);
});

Route::post('classes', [ClassController::class, 'store'])->middleware('role:1,2,5');

Route::middleware('role:1,2,4,5')->group(function () {
    Route::put('classes/{class}', [ClassController::class, 'update']);
    Route::patch('classes/{class}', [ClassController::class, 'update']);
    Route::delete('classes/{class}', [ClassController::class, 'destroy']);
    Route::post('classes/{class}/postpone', [ClassController::class, 'postpone']);
    Route::get('activity-types', [ActivityTypeController::class, 'index']);
    Route::get('activity-types/{activity_type}', [ActivityTypeController::class, 'show']);
});

Route::get('staff-options', [StaffController::class, 'options'])->middleware('capability:staff.select');
Route::middleware('role:1,2,4')->group(function () {
    Route::put('batch-modules/{batch_module}', [BatchModuleController::class, 'update'])->withoutMiddleware('role:1,2,4')->middleware('role:1,2,3,4');
    Route::patch('batch-modules/{batch_module}', [BatchModuleController::class, 'update'])->withoutMiddleware('role:1,2,4')->middleware('role:1,2,3,4');
    Route::post('batch-modules/{batch_module}/managers', [BatchModuleController::class, 'syncManagers']);
    Route::get('batch-modules/{batch_module}/representatives', [BatchModuleController::class, 'representatives']);
    Route::post('batch-modules/{batch_module}/representatives', [BatchModuleController::class, 'syncRepresentatives']);
    Route::get('batch-representatives', [BatchRepresentativeController::class, 'index']);
    Route::get('departments', [DepartmentController::class, 'index'])->withoutMiddleware('role:1,2,4')->middleware('role:1,2,3,4');
});

Route::post('classes/{class}/attendance', [ClassAttendanceController::class, 'store'])
    ->middleware('role:7');

Route::middleware('role:1,2,4')->group(function () {
    Route::post('classes/bulk-publish', [ClassController::class, 'bulkPublish']);
    Route::post('classes/{class}/publish', [ClassController::class, 'publish']);
});
