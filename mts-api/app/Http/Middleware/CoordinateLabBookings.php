<?php

namespace App\Http\Middleware;

use App\Http\Controllers\Api\{BatchController, BatchModuleController, ClassController, ClassRescheduleRequestController, ModuleController};
use App\Models\ClassModel;
use App\Services\{ClassRescheduleAvailability, LabBookingCoordinator};
use Closure;
use Illuminate\Http\Request;

class CoordinateLabBookings
{
    public function handle(Request $request, Closure $next)
    {
        $controller = $request->route()->getControllerClass();
        $method = $request->route()->getActionMethod();
        $needsCoordination = $controller === ClassController::class
            || ($controller === ClassRescheduleRequestController::class && $method === 'review')
            || (in_array($controller, [BatchController::class, BatchModuleController::class, ModuleController::class], true) && $method === 'destroy');
        if ($request->isMethodSafe() || !$needsCoordination) return $next($request);

        return app(LabBookingCoordinator::class)->run(function () use ($request, $next, $controller, $method) {
            $class = $request->route('class');
            if ($controller === ClassController::class && $method === 'reschedule' && $class instanceof ClassModel) {
                app(ClassRescheduleAvailability::class)->lockResources($class);
            } elseif ($controller === ClassRescheduleRequestController::class && $request->input('decision') === 'approved') {
                $record = $request->route('reschedule_request');
                app(ClassRescheduleAvailability::class)->lockResources(ClassModel::findOrFail($record->class_id));
            }
            if ($class instanceof ClassModel) {
                // Conditions and edits must use the latest row, including when
                // route model binding happened before another writer committed.
                $request->route()->setParameter('class', ClassModel::whereKey($class->id)->lockForUpdate()->firstOrFail());
            }
            return $next($request);
        });
    }
}
