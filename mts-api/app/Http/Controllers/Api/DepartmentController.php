<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Department;
use Illuminate\Http\Request;

class DepartmentController extends Controller
{
    /**
     * Display all departments.
     */
    public function index()
    {
        app(\App\Services\StaffDirectory::class)->refresh();
        $modelData = Department::when(config('staff_directory.enabled') && !app()->environment('testing'), fn ($query) => $query->whereNotNull('directory_source_id'))->orderBy('name', 'asc')->get();

        return response()->json([
            'success' => true,
            'data' => $modelData,

            'table_count' => $modelData->count(),
            'model_count' => $modelData->count(),

            'table_data' => $modelData,
            'model_data' => $modelData,
        ]);
    }

    /**
     * Store a new department.
     */
    public function store(Request $request)
    {
        abort_if(config('staff_directory.enabled') && !app()->environment('testing'), 422, 'Add departments in the staffmed directory.');
        $validated = $request->validate([
            'code' => 'required|string|max:20|unique:departments,code',
            'name' => 'required|string|max:150',
            'is_active' => 'sometimes|boolean',
        ]);

        $validated['is_active'] = $validated['is_active'] ?? true;

        $department = Department::create($validated);

        return response()->json([
            'success' => true,
            'message' => 'Department created successfully',
            'data' => $department,
        ], 201);
    }

    /**
     * Display a specific department.
     */
    public function show(Department $department)
    {
        $department->load([
            'staff',
            'laboratories',
        ]);

        return response()->json([
            'success' => true,
            'data' => $department,
        ]);
    }

    /**
     * Update a department.
     */
    public function update(Request $request, Department $department)
    {
        abort_if($department->directory_source_id !== null, 422, 'Update this department in the staffmed directory.');
        $validated = $request->validate([
            'code' => 'sometimes|required|string|max:20|unique:departments,code,' . $department->id,
            'name' => 'sometimes|required|string|max:150',
            'is_active' => 'sometimes|boolean',
        ]);

        $department->update($validated);

        return response()->json([
            'success' => true,
            'message' => 'Department updated successfully',
            'data' => $department->fresh(),
        ]);
    }

    /**
     * Delete a department.
     */
    public function destroy(Department $department)
    {
        abort_if($department->directory_source_id !== null, 422, 'Remove this department in the staffmed directory.');
        $department->delete();

        return response()->json([
            'success' => true,
            'message' => 'Department deleted successfully',
        ]);
    }
}
