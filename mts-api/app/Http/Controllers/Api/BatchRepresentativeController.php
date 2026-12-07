<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BatchRepresentative;
use Illuminate\Http\Request;

class BatchRepresentativeController extends Controller
{
    public function index(Request $request)
    {
        $query = BatchRepresentative::with('batch');
        if ($request->boolean('picker') || $request->boolean('eligible_only')) {
            \App\Support\UserEligibility::representatives($query);
        }
        if ($request->boolean('picker')) {
            $request->validate(['batch_id' => 'required|integer|exists:batches,id']);
            $query->without('batch')->select(['id', 'batch_id', 'name', 'student_id', 'is_active']);
        }

        if ($request->filled('batch_id')) {
            $query->where('batch_id', $request->batch_id);
        }

        if ($request->boolean('active_only')) {
            $query->where('is_active', true);
        }

        $items = $query->orderBy('name')->get();

        return response()->json([
            'success' => true,
            'data' => $items,
        ]);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'batch_id'   => 'required|exists:batches,id',
            'user_id'    => 'required|integer|exists:users,id',
            'name'       => 'required|string|max:150',
            'email'      => 'nullable|email|max:150',
            'phone'      => 'nullable|string|max:30',
            'student_id' => 'nullable|string|max:50|unique:batch_representatives,student_id',
            'is_active'  => 'boolean',
        ]);

        $this->validateAccount($validated['user_id']);
        $validated['is_active'] = $validated['is_active'] ?? true;

        $rep = BatchRepresentative::create($validated);

        return response()->json([
            'success' => true,
            'message' => 'Batch representative assigned successfully',
            'data' => $rep->load('batch'),
        ], 201);
    }

    public function show(BatchRepresentative $batchRepresentative)
    {
        return response()->json([
            'success' => true,
            'data' => $batchRepresentative->load('batch'),
        ]);
    }

    public function update(Request $request, BatchRepresentative $batchRepresentative)
    {
        $validated = $request->validate([
            'batch_id'   => 'sometimes|exists:batches,id',
            'user_id'    => 'nullable|exists:users,id',
            'name'       => 'sometimes|string|max:150',
            'email'      => 'nullable|email|max:150',
            'phone'      => 'nullable|string|max:30',
            'student_id' => 'nullable|string|max:50',
            'is_active'  => 'boolean',
        ]);

        if (array_key_exists('user_id', $validated) || array_key_exists('batch_id', $validated) || ($validated['is_active'] ?? false)) {
            $this->validateAccount($validated['user_id'] ?? $batchRepresentative->user_id, $batchRepresentative);
        }
        if (isset($validated['batch_id']) && (int) $validated['batch_id'] !== (int) $batchRepresentative->batch_id && $batchRepresentative->batchModules()->exists()) {
            throw \Illuminate\Validation\ValidationException::withMessages(['batch_id' => 'Remove module assignments before changing this representative batch.']);
        }
        $batchRepresentative->update($validated);

        return response()->json([
            'success' => true,
            'message' => 'Batch representative updated successfully',
            'data' => $batchRepresentative->load('batch'),
        ]);
    }

    private function validateAccount(?int $id, ?BatchRepresentative $representative = null): void
    {
        $eligible = $id && \App\Support\UserEligibility::accounts(\App\Models\User::query(), 7)->whereKey($id)->exists();
        $duplicate = $id && BatchRepresentative::where('user_id', $id)->when($representative, fn ($q) => $q->where('id', '!=', $representative->id))->exists();
        if (!$eligible || $duplicate) {
            throw \Illuminate\Validation\ValidationException::withMessages(['user_id' => 'Choose an active registered Student Representative without an existing batch assignment.']);
        }
    }

    public function destroy(BatchRepresentative $batchRepresentative)
    {
        $batchRepresentative->delete();

        return response()->json([
            'success' => true,
            'message' => 'Batch representative removed successfully',
        ]);
    }
}
