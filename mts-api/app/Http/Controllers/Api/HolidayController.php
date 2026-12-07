<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Holiday;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class HolidayController extends Controller
{
    public function index(Request $request)
    {
        $query = Holiday::query();

        if ($request->filled('year')) {
            $query->whereYear('holiday_date', $request->year);
        }

        if ($request->filled('type')) {
            $query->where('type', $request->type);
        }

        $holidays = $query->orderBy('holiday_date')->get();

        return response()->json([
            'success' => true,
            'data' => $holidays,
            'sync' => app(\App\Services\GoogleHolidaySync::class)->status(),
        ]);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'title' => 'required|string|max:150',
            'holiday_date' => 'required|date',
            'type' => 'required|in:public,faculty',
            'description' => 'nullable|string',
        ]);

        $holiday = Holiday::create($validated);

        return response()->json([
            'success' => true,
            'message' => 'Holiday created successfully',
            'data' => $holiday,
        ], 201);
    }

    public function import(Request $request)
    {
        $validated = $request->validate([
            'holidays' => ['required', 'array', 'min:1', 'max:1000'],
            'holidays.*.title' => ['required', 'string', 'max:150'],
            'holidays.*.holiday_date' => ['required', 'date'],
            'holidays.*.type' => ['nullable', 'in:public,faculty'],
            'holidays.*.description' => ['nullable', 'string'],
        ]);

        $result = DB::transaction(function () use ($validated) {
            $created = 0;
            $skipped = 0;

            foreach ($validated['holidays'] as $holidayData) {
                $title = trim($holidayData['title']);
                $holidayDate = date('Y-m-d', strtotime($holidayData['holiday_date']));

                $exists = Holiday::query()
                    ->whereDate('holiday_date', $holidayDate)
                    ->whereRaw('LOWER(title) = ?', [mb_strtolower($title)])
                    ->exists();

                if ($exists) {
                    $skipped++;
                    continue;
                }

                Holiday::create([
                    'title' => $title,
                    'holiday_date' => $holidayDate,
                    'type' => $holidayData['type'] ?? 'public',
                    'description' => $holidayData['description'] ?? null,
                ]);

                $created++;
            }

            return compact('created', 'skipped');
        });

        return response()->json([
            'success' => true,
            'message' => "Imported {$result['created']} holidays; skipped {$result['skipped']} duplicates.",
            'data' => $result,
        ]);
    }

    public function show(Holiday $holiday)
    {
        return response()->json([
            'success' => true,
            'data' => $holiday,
        ]);
    }

    public function update(Request $request, Holiday $holiday)
    {
        $this->ensureManualHoliday($holiday);
        $validated = $request->validate([
            'title' => 'sometimes|string|max:150',
            'holiday_date' => 'sometimes|date',
            'type' => 'sometimes|in:public,faculty',
            'description' => 'nullable|string',
        ]);

        $holiday->update($validated);

        return response()->json([
            'success' => true,
            'message' => 'Holiday updated successfully',
            'data' => $holiday,
        ]);
    }

    public function destroy(Holiday $holiday)
    {
        $this->ensureManualHoliday($holiday);
        $holiday->delete();

        return response()->json([
            'success' => true,
            'message' => 'Holiday deleted successfully',
        ]);
    }

    private function ensureManualHoliday(Holiday $holiday): void
    {
        if ($holiday->google_calendar_id !== null) {
            throw \Illuminate\Validation\ValidationException::withMessages([
                'holiday' => 'This holiday is managed automatically by Google Calendar. Add a separate faculty holiday for local changes.',
            ]);
        }
    }
}
