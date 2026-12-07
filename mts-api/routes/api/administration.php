<?php

use App\Http\Controllers\Api\ActivityTypeController;
use App\Http\Controllers\Api\BatchController;
use App\Http\Controllers\Api\BatchModuleController;
use App\Http\Controllers\Api\BatchRepresentativeController;
use App\Http\Controllers\Api\ClassController;
use App\Http\Controllers\Api\DepartmentController;
use App\Http\Controllers\Api\HolidayController;
use App\Http\Controllers\Api\ModuleController;
use App\Http\Controllers\Api\PhaseController;
use App\Http\Controllers\Api\StaffController;
use App\Http\Controllers\Api\StrandController;
use App\Http\Controllers\Api\UserController;
use Illuminate\Support\Facades\Route;

Route::middleware('capability:users.view')->group(function () {
    Route::get('users', [UserController::class, 'index']);
    Route::get('roles', [UserController::class, 'roles']);
    Route::post('users', [UserController::class, 'store']);
    Route::post('users/assign-staff', [UserController::class, 'assignStaff']);
    Route::patch('users/{user}', [UserController::class, 'update']);
    Route::patch('users/{user}/roles', [UserController::class, 'updateRoles']);
    Route::patch('users/{user}/status', [UserController::class, 'status']);
    Route::patch('users/{user}/identity', [UserController::class, 'identity']);
    Route::post('users/{user}/reset-password', [UserController::class, 'resetPassword']);
});
Route::middleware('capability:dean.manage')->group(function () {
    Route::get('dean', [\App\Http\Controllers\Api\DeanController::class, 'index']);
    Route::post('dean', [\App\Http\Controllers\Api\DeanController::class, 'store']);
    Route::put('dean', [\App\Http\Controllers\Api\DeanController::class, 'update']);
    Route::delete('dean', [\App\Http\Controllers\Api\DeanController::class, 'destroy']);
});
Route::middleware('capability:staff.manage')->group(function () {
    Route::get('staff', [StaffController::class, 'index']);
    Route::get('staff/{staff}', [StaffController::class, 'show']);
    Route::post('staff', [StaffController::class, 'store']);
    Route::put('staff/{staff}', [StaffController::class, 'update']);
    Route::patch('staff/{staff}', [StaffController::class, 'update']);
    Route::delete('staff/{staff}', [StaffController::class, 'destroy']);
});
foreach (['batches' => [BatchController::class, 'batch'], 'phases' => [PhaseController::class, 'phase'],
    'strands' => [StrandController::class, 'strand'], 'batch-modules' => [BatchModuleController::class, 'batch_module']] as $path => [$controller, $parameter]) {
    Route::middleware(['role:1,2,3', 'capability:'.$path.'.manage'])->group(function () use ($path, $controller, $parameter) {
        if (in_array($path, ['phases', 'strands'], true)) {
            Route::get($path, [$controller, 'index']);
            Route::get("{$path}/{{$parameter}}", [$controller, 'show']);
        }
        Route::post($path, [$controller, 'store']);
        if ($path !== 'batch-modules') {
            Route::put("{$path}/{{$parameter}}", [$controller, 'update']);
            Route::patch("{$path}/{{$parameter}}", [$controller, 'update']);
        }
        Route::delete("{$path}/{{$parameter}}", [$controller, 'destroy']);
    });
}
Route::middleware(['role:1,2,3', 'capability:batches.manage'])->group(function () {
    Route::get('batches-next-number', [BatchController::class, 'nextNumber']);
    foreach (['upgrade', 'complete'] as $action) Route::post("batches/{batch}/{$action}", [BatchController::class, $action]);
});
Route::middleware('role:1,2')->group(function () {
    Route::get('departments/{department}', [DepartmentController::class, 'show']);
    Route::get('batch-representatives/{batch_representative}', [BatchRepresentativeController::class, 'show']);
    foreach (['activity-types' => [ActivityTypeController::class, 'activity_type'],
        'batch-representatives' => [BatchRepresentativeController::class, 'batch_representative'],
        'departments' => [DepartmentController::class, 'department'], 'holidays' => [HolidayController::class, 'holiday'],
        'modules' => [ModuleController::class, 'module']] as $path => [$controller, $parameter]) {
        Route::post($path, [$controller, 'store']);
        Route::put("{$path}/{{$parameter}}", [$controller, 'update']);
        Route::patch("{$path}/{{$parameter}}", [$controller, 'update']);
        Route::delete("{$path}/{{$parameter}}", [$controller, 'destroy']);
    }
    foreach (['publish', 'confirm', 'complete'] as $action) Route::post("batch-modules/{batch_module}/{$action}", [BatchModuleController::class, $action]);
    foreach (['reschedule', 'confirm', 'cancel', 'restore'] as $action) Route::post("classes/{class}/{$action}", [ClassController::class, $action]);
    Route::post('holidays/import', [HolidayController::class, 'import']);
    Route::patch('modules/{module}/disable', [ModuleController::class, 'disable']);
    Route::patch('modules/{module}/enable', [ModuleController::class, 'enable']);
});
