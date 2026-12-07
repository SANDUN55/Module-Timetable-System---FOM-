<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Batch;
use App\Support\ClassAccess;
use Illuminate\Http\Request;

class BatchController extends Controller
{
    /*
    |--------------------------------------------------------------------------
    | List Batches
    |--------------------------------------------------------------------------
    */

    public function index(Request $request)
    {
        $query = Batch::query();
        if (!in_array(ClassAccess::role($request->user()), ['Super Admin', 'System Admin', 'Dean'], true)) {
            $query->whereHas('batchModules', fn ($module) => ClassAccess::modules($module, $request->user()));
        }
        $batches = $query->orderByDesc('academic_year')
            ->orderBy('batch_number')
            ->get();

        return response()->json([
            'success' => true,
            'data' => $batches,
        ]);
    }


    /*
    |--------------------------------------------------------------------------
    | Get Next Batch Number
    |--------------------------------------------------------------------------
    */

    public function nextNumber()
    {
        $nextNumber = ((int) Batch::max('batch_number')) + 1;

        return response()->json([
            'success' => true,
            'data' => [
                'next_number' => $nextNumber,
            ],
        ]);
    }


    /*
    |--------------------------------------------------------------------------
    | Create Batch
    |--------------------------------------------------------------------------
    */

    public function store(Request $request)
    {
        $validated = $request->validate([
            'code' => 'required|string|max:10|unique:batches,code',

            'batch_number' => 'required|integer|min:1',

            'academic_year' => 'required|string|max:20',

            'current_year' => 'nullable|integer|min:1|max:6',

            'is_active' => 'boolean',

            'is_completed' => 'boolean',
        ]);

        $batch = Batch::create($validated);

        return response()->json([
            'success' => true,
            'message' => 'Batch created successfully',
            'data' => $batch,
        ], 201);
    }


    /*
    |--------------------------------------------------------------------------
    | Show Batch
    |--------------------------------------------------------------------------
    */

    public function show(Batch $batch)
    {
        $user = request()->user();
        abort_unless(in_array(ClassAccess::role($user), ['Super Admin', 'System Admin', 'Dean'], true)
            || $batch->batchModules()->where(fn ($query) => ClassAccess::modules($query, $user))->exists(), 403, 'This batch is not assigned to you.');
        return response()->json([
            'success' => true,
            'data' => in_array(ClassAccess::role($user), ['Super Admin', 'System Admin', 'Dean'], true) ? $batch->load('modules')
                : $batch->setRelation('modules', \App\Models\Module::whereHas('batchModules', fn ($query) => ClassAccess::modules($query, $user)->where('batch_id', $batch->id))->get()),
        ]);
    }


    /*
    |--------------------------------------------------------------------------
    | Update Batch
    |--------------------------------------------------------------------------
    */

    public function update(Request $request, Batch $batch)
    {
        /*
        | Completed batches cannot be edited
        */

        if ($batch->is_completed) {
            return response()->json([
                'success' => false,
                'message' => 'This batch is completed and cannot be edited.',
            ], 422);
        }

        $validated = $request->validate([
            'code' => 'sometimes|string|max:10|unique:batches,code,' . $batch->id,

            'batch_number' => 'sometimes|integer|min:1',

            'academic_year' => 'sometimes|string|max:20',

            'current_year' => 'nullable|integer|min:1|max:6',

            'is_active' => 'boolean',
        ]);

        $batch->update($validated);

        return response()->json([
            'success' => true,
            'message' => 'Batch updated successfully',
            'data' => $batch->fresh(),
        ]);
    }


    /*
    |--------------------------------------------------------------------------
    | Upgrade Batch
    |--------------------------------------------------------------------------
    */

    public function upgrade(Batch $batch)
    {
        /*
        | Completed batches cannot be upgraded
        */

        if ($batch->is_completed) {
            return response()->json([
                'success' => false,
                'message' => 'This batch is completed and cannot be upgraded.',
            ], 422);
        }

        /*
        | Maximum year is Year 5
        */

        if ($batch->current_year >= 5) {
            return response()->json([
                'success' => false,
                'message' => 'This batch is already in Year 5 and cannot be upgraded further.',
            ], 422);
        }

        /*
        | Upgrade current year
        */

        $batch->current_year = $batch->current_year + 1;

        $batch->save();

        return response()->json([
            'success' => true,
            'message' => 'Batch upgraded successfully.',
            'data' => $batch->fresh(),
        ]);
    }


    /*
    |--------------------------------------------------------------------------
    | Complete Batch
    |--------------------------------------------------------------------------
    */

    public function complete(Batch $batch)
    {
        /*
        | Already completed
        */

        if ($batch->is_completed) {
            return response()->json([
                'success' => false,
                'message' => 'This batch is already completed.',
            ], 422);
        }

        /*
        | Mark batch as completed
        */

        $batch->is_completed = true;

        /*
        | Completed batches are automatically inactive
        */

        $batch->is_active = false;

        $batch->save();

        return response()->json([
            'success' => true,
            'message' => 'Batch completed successfully.',
            'data' => $batch->fresh(),
        ]);
    }


    /*
    |--------------------------------------------------------------------------
    | Delete Batch
    |--------------------------------------------------------------------------
    */

    public function destroy(Batch $batch)
    {
        /*
        | Completed batches cannot be deleted
        */

        if ($batch->is_completed) {
            return response()->json([
                'success' => false,
                'message' => 'This batch is completed and cannot be deleted.',
            ], 422);
        }

        abort_if($batch->batchModules()->whereHas('classes', fn ($classes) => $classes->started())->exists(),
            422, 'Cannot delete a batch containing classes that have started.');

        $batch->delete();

        return response()->json([
            'success' => true,
            'message' => 'Batch deleted successfully',
        ]);
    }
}
