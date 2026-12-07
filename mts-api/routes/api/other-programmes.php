<?php
use App\Http\Controllers\Api\{ProgramCatalogController, ProgramAssignmentController, ExternalTeachingSessionController, CombinedTeachingHoursController};
use Illuminate\Support\Facades\Route;

Route::middleware('capability:other-programmes.view')->group(function () {
    Route::get('other-programmes/options', [ProgramCatalogController::class, 'options']);
    Route::get('other-programmes/overview', [ExternalTeachingSessionController::class, 'overview']);
    foreach (['degree-programs' => 'programmes', 'program-modules' => 'modules', 'program-batches' => 'batches'] as $path => $kind) {
        Route::get($path, [ProgramCatalogController::class, 'index'])->defaults('kind', $kind);
        Route::post($path, [ProgramCatalogController::class, 'save'])->defaults('kind', $kind);
        Route::put($path.'/{id}', [ProgramCatalogController::class, 'save'])->defaults('kind', $kind)->whereNumber('id');
    }
    Route::get('degree-programs/{id}', [ProgramCatalogController::class, 'show'])->whereNumber('id');
    Route::get('program-assignments/options', [ProgramAssignmentController::class, 'options']);
    Route::get('program-assignments', [ProgramAssignmentController::class, 'index']);
    Route::post('program-assignments', [ProgramAssignmentController::class, 'save']);
    Route::get('external-teaching-sessions', [ExternalTeachingSessionController::class, 'index']);
    Route::post('external-teaching-sessions/check', [ExternalTeachingSessionController::class, 'check']);
    Route::post('external-teaching-sessions', [ExternalTeachingSessionController::class, 'store']);
    Route::get('external-teaching-sessions/{id}', [ExternalTeachingSessionController::class, 'show'])->whereNumber('id');
    Route::put('external-teaching-sessions/{id}', [ExternalTeachingSessionController::class, 'update'])->whereNumber('id');
    Route::delete('external-teaching-sessions/{id}', [ExternalTeachingSessionController::class, 'action'])->defaults('action', 'delete')->whereNumber('id');
    Route::post('external-teaching-sessions/{id}/{action}', [ExternalTeachingSessionController::class, 'action'])
        ->whereNumber('id')->whereIn('action', ['submit', 'verify', 'approve', 'reject', 'return-to-draft', 'correct', 'cancel']);
    Route::get('teaching-hours/combined', [CombinedTeachingHoursController::class, 'index']);
    Route::get('teaching-hours/lecturers/{id}', [CombinedTeachingHoursController::class, 'index'])->whereNumber('id');
    Route::get('teaching-hours/export', [CombinedTeachingHoursController::class, 'export']);
});
