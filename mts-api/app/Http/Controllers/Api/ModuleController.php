<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Module;
use App\Support\ClassAccess;
use Illuminate\Http\Request;

class ModuleController extends Controller
{
    /*
    |--------------------------------------------------------------------------
    | List Modules
    |--------------------------------------------------------------------------
    */

    public function index(Request $request)
    {
        $query = Module::with(['phase', 'strand']);
        if (! in_array(ClassAccess::role($request->user()), ['Super Admin', 'System Admin', 'Dean'], true)) {
            $query->whereHas('batchModules', fn ($module) => ClassAccess::modules($module, $request->user()));
        }

        if ($request->filled('phase_id')) {
            $query->where('phase_id', $request->phase_id);
        }

        if (! $request->boolean('all')) {
            $query->where('is_active', true);
        }

        $modules = $query->orderBy('name')->get();

        return response()->json([
            'success' => true,
            'data' => $modules,
        ]);

    }

    /*
    |--------------------------------------------------------------------------
    | Create Module
    |--------------------------------------------------------------------------
    */

    public function store(Request $request)
    {
        $validated = $request->validate([
            'code' => 'required|string|max:20|unique:modules,code',
            'name' => 'required|string|max:150',
            'phase_id' => 'nullable|exists:phases,id',
            'strand_id' => 'nullable|exists:strands,id',
            'is_active' => 'boolean',
        ]);

        $module = Module::create($validated);

        return response()->json([
            'success' => true,
            'message' => 'Module created successfully',
            'data' => $module->load(['phase', 'strand']),
        ], 201);
    }

    /*
    |--------------------------------------------------------------------------
    | Show Module
    |--------------------------------------------------------------------------
    */

    public function show(Module $module)
    {
        $user = request()->user();
        abort_unless(in_array(ClassAccess::role($user), ['Super Admin', 'System Admin', 'Dean'], true)
            || $module->batchModules()->where(fn ($query) => ClassAccess::modules($query, $user))->exists(), 403, 'This module is not assigned to you.');

        return response()->json([
            'success' => true,
            'data' => $module->load(['phase', 'strand']),
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | Update Module
    |--------------------------------------------------------------------------
    */

    public function update(Request $request, Module $module)
    {
        $validated = $request->validate([
            'code' => 'sometimes|string|max:20|unique:modules,code,'.$module->id,
            'name' => 'sometimes|string|max:150',
            'phase_id' => 'nullable|exists:phases,id',
            'strand_id' => 'nullable|exists:strands,id',
            'is_active' => 'boolean',
        ]);

        $module->update($validated);

        return response()->json([
            'success' => true,
            'message' => 'Module updated successfully',
            'data' => $module->load(['phase', 'strand']),
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | Enable Module
    |--------------------------------------------------------------------------
    */

    public function enable(Module $module)
    {
        $module->update([
            'is_active' => true,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Module enabled successfully',
            'data' => $module->load(['phase', 'strand']),
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | Disable Module
    |--------------------------------------------------------------------------
    */

    public function disable(Module $module)
    {
        $module->update([
            'is_active' => false,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Module disabled successfully',
            'data' => $module->load(['phase', 'strand']),
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | Delete Module
    |--------------------------------------------------------------------------
    */

    public function destroy(Module $module)
    {
        abort_if($module->batchModules()->whereHas('classes', fn ($classes) => $classes->started())->exists(),
            422, 'Cannot delete a module containing classes that have started.');

        $module->delete();

        return response()->json([
            'success' => true,
            'message' => 'Module deleted successfully',
        ]);
    }
}
