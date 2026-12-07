<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\{ClassModel, Laboratory};
use App\Services\LaboratoryAvailability;
use App\Support\RolePolicy;
use App\Support\ClassAccess;
use Illuminate\Http\Request;

class LaboratoryController extends Controller
{
    public function index(LaboratoryAvailability $availability)
    {
        return response()->json(['success' => true, 'data' => $availability->laboratories()->map->catalogue()]);
    }

    public function available(Request $request, LaboratoryAvailability $availability)
    {
        $data = $request->validate([
            'class_date' => ['required', 'date_format:Y-m-d'],
            'start_time' => ['required', 'date_format:H:i'],
            'end_time' => ['required', 'date_format:H:i', 'after:start_time'],
            'exclude_class_id' => ['nullable', 'integer', 'min:1'],
        ]);
        $reference = null;
        if (!empty($data['exclude_class_id'])) {
            $class = ClassModel::with('batchModule')->findOrFail($data['exclude_class_id']);
            $user = $request->user();
            abort_unless(ClassAccess::canEditClass($user, $class)
                && (RolePolicy::isAdmin($user) || (!in_array($class->status, ['conducted', 'cancelled'], true)
                    && $class->batchModule?->status !== 'completed')), 403,
                'You can only check editing availability for classes in modules assigned to you.');
            $reference = $class->lab_class_reference;
        }
        return response()->json(['success' => true, 'data' => $availability->available([
            'reservation_date' => $data['class_date'], 'start_time' => $data['start_time'].':00',
            'end_time' => $data['end_time'].':00',
        ], $reference), 'meta' => ['booking_hours' => [
            'start' => config('timetable.operating_start'),
            'end' => config('timetable.operating_end'),
            'timezone' => config('timetable.timezone'),
        ]]]);
    }

    public function calendar(Request $request, int $laboratory, LaboratoryAvailability $availability)
    {
        $data = $request->validate(['date' => ['required', 'date_format:Y-m-d'], 'view' => ['sometimes', 'in:day,week']]);
        return response()->json(['success' => true, 'data' => $availability->calendar(
            Laboratory::findOrFail($laboratory), $data['date'], $data['view'] ?? 'day', $request->user())]);
    }
}
