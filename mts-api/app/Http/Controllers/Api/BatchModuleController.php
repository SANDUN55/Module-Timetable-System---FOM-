<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BatchModule;
use App\Models\BatchRepresentative;
use App\Services\StaffProvisioning;
use App\Support\ClassAccess;
use App\Support\RolePolicy;
use App\Support\UserEligibility;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class BatchModuleController extends Controller
{
    public function syncManagers(Request $request, BatchModule $batchModule)
    {
        abort_unless(RolePolicy::isAdmin($request->user()) || $this->isAssignedConvener($request->user(), $batchModule), 403, 'Only administrators or the assigned convener can manage timetable managers.');
        $data = $request->validate([
            'manager_ids' => ['required', 'array', 'list', 'min:1', 'max:2'],
            'manager_ids.*' => ['required', 'integer', 'distinct', 'exists:staff,id',
                UserEligibility::staffRule(RolePolicy::TIMETABLE_MANAGER, [$batchModule->co_chair_id, $batchModule->second_manager_id])],
        ]);
        DB::transaction(function () use ($batchModule, $data) {
            $locked = BatchModule::lockForUpdate()->findOrFail($batchModule->id);
            $changes = ['co_chair_id' => $data['manager_ids'][0] ?? null, 'second_manager_id' => $data['manager_ids'][1] ?? null];
            app(StaffProvisioning::class)->assign($changes, $locked);
            $locked->update($changes);
        });

        return response()->json(['success' => true, 'message' => 'Timetable managers updated.', 'data' => $batchModule->fresh(['batch', 'module', 'chair'])]);
    }

    private function isAssignedConvener($user, BatchModule $batchModule): bool
    {
        return $user->hasRole('Module Chair')
            && $user->staff_id
            && $batchModule->hasChair($user->staff_id);
    }

    private function isOwner($user, BatchModule $batchModule): bool
    {
        return ClassAccess::modules(BatchModule::query(), $user)->whereKey($batchModule->id)->exists();
    }

    /*
    |--------------------------------------------------------------------------
    | LIST
    |--------------------------------------------------------------------------
    */
    public function index(Request $request)
    {
        $query = BatchModule::with([
            'batch',
            'module',
            'chair.department', 'deputyChair',
            'coChair',
            'representatives',
        ]);
        if ($request->boolean('manager_assignments')) {
            $query->select(['id', 'batch_id', 'module_id', 'co_chair_id', 'second_manager_id'])
                ->without(['chair', 'chair.department', 'deputyChair', 'representatives'])
                ->with(['batch:id,code,batch_number', 'module:id,name,code,phase_id',
                    'coChair:id,title,first_name,last_name,is_active', 'secondManager:id,title,first_name,last_name,is_active']);
        }
        if ($request->boolean('representative_assignments')) {
            $query->select(['id', 'batch_id', 'module_id'])
                ->without(['chair', 'chair.department', 'deputyChair', 'coChair', 'secondManager'])
                ->with(['batch:id,code,batch_number', 'module:id,name,code,phase_id',
                    'representatives:batch_representatives.id,batch_id,name,student_id,is_active']);
        }

        ClassAccess::modules($query, $request->user());

        if ($request->filled('batch_id')) {
            $query->where('batch_id', $request->batch_id);
        }

        if ($request->filled('module_id')) {
            $query->where('module_id', $request->module_id);
        }

        if ($request->filled('status')) {
            $query->where('status', strtolower(trim($request->status)));
        }

        $items = $query->orderByDesc('id')->get();
        if ($request->boolean('representative_assignments')) {
            $items->each(fn ($item) => $item->setAppends([]));
        }

        return response()->json([
            'success' => true,
            'data' => $items,
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | CREATE
    |--------------------------------------------------------------------------
    */
    public function store(Request $request)
    {
        $user = $request->user();

        if (! $this->canManageAssignments($user) && ! $user->hasRole('Module Chair')) {
            abort(403, 'Only an administrator or module convener can create a batch module.');
        }

        $this->restrictDeanFields($request);
        $validated = $request->validate([
            'batch_id' => ['required', 'integer', 'exists:batches,id'],
            'module_id' => ['required', 'integer', 'exists:modules,id'],
            'start_date' => ['required', 'date'],
            'end_date' => ['required', 'date', 'after_or_equal:start_date'],
            'chair_id' => ['required', 'integer', 'exists:staff,id', UserEligibility::staffRule(4)],
            'deputy_chair_id' => ['nullable', 'integer', 'exists:staff,id', UserEligibility::staffRule(4)],
            'co_chair_id' => ['required', 'integer', 'exists:staff,id', UserEligibility::staffRule(5)],
            'status' => ['nullable', 'in:draft,tentative,published,confirmed,completed'],
            'published_at' => ['nullable', 'date'],
            'confirmed_at' => ['nullable', 'date'],
            'representative_ids' => ['nullable', 'array', 'max:4'],
            'representative_ids.*' => ['integer', 'distinct', 'exists:batch_representatives,id', UserEligibility::representativeRule((int) ($request->input('batch_id') ?? (isset($batchModule) ? $batchModule->batch_id : 0)))],
        ]);

        if (! $this->canManageAssignments($user)) {
            if (! $user->staff_id) {
                abort(403, 'Your account must be linked to a staff record to create an assignment.');
            }
            $validated['chair_id'] = $user->staff_id;
            unset($validated['deputy_chair_id']);
        }

        $validated['status'] = $validated['status'] ?? 'draft';

        if ($validated['status'] === 'completed') {
            return response()->json([
                'success' => false,
                'message' => 'Cannot create a batch module with status completed. Use the complete endpoint.',
            ], 422);
        }

        $exists = BatchModule::where('batch_id', $validated['batch_id'])
            ->where('module_id', $validated['module_id'])
            ->exists();

        if ($exists) {
            return response()->json([
                'success' => false,
                'message' => 'This module is already assigned to this batch.',
            ], 422);
        }

        $repIds = array_values(array_unique($validated['representative_ids'] ?? []));
        unset($validated['representative_ids']);

        try {
            $batchModule = DB::transaction(function () use ($validated, $repIds) {
                app(StaffProvisioning::class)->assign($validated);
                $batchModule = BatchModule::create($validated);

                if (! empty($repIds)) {
                    $validIds = BatchRepresentative::query()
                        ->where('batch_id', $batchModule->batch_id)
                        ->whereIn('id', $repIds)
                        ->pluck('id')
                        ->all();

                    $batchModule->representatives()->sync($validIds);
                }

                return $batchModule;
            });

            return response()->json([
                'success' => true,
                'message' => 'Batch module created successfully.',
                'data' => $batchModule->load(['batch', 'module', 'chair', 'deputyChair', 'coChair', 'representatives']),
            ], 201);
        } catch (ValidationException $e) {
            throw $e;
        } catch (\Throwable $e) {
            report($e);
            return response()->json([
                'success' => false,
                'message' => 'Failed to create batch module.',
            ], 500);
        }
    }

    /*
    |--------------------------------------------------------------------------
    | SHOW
    |--------------------------------------------------------------------------
    */
    public function show(BatchModule $batchModule)
    {
        $user = request()->user();

        if (! $this->isOwner($user, $batchModule)) {
            abort(403, 'This batch module is not assigned to you.');
        }

        return response()->json([
            'success' => true,
            'data' => $batchModule->load(['batch', 'module', 'chair', 'deputyChair', 'coChair', 'representatives']),
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | UPDATE
    |--------------------------------------------------------------------------
    */
    public function update(Request $request, BatchModule $batchModule)
    {
        $user = $request->user();

        if (! $this->canManageAssignments($user) && ! $this->isAssignedConvener($user, $batchModule)) {
            abort(403, 'Only administrators or the assigned convener can edit this assignment.');
        }

        if (! $this->canManageAssignments($user) && $batchModule->status === 'completed') {
            return response()->json([
                'success' => false,
                'message' => 'Cannot edit a completed batch module. Classes can no longer be added or modified.',
            ], 422);
        }

        $this->restrictDeanFields($request);
        $validated = $request->validate([
            'batch_id' => [$this->canManageAssignments($user) ? 'sometimes' : 'prohibited', 'integer', 'exists:batches,id'],
            'module_id' => [$this->canManageAssignments($user) ? 'sometimes' : 'prohibited', 'integer', 'exists:modules,id'],
            'is_active' => [$this->canManageAssignments($user) ? 'sometimes' : 'prohibited', 'boolean'],
            'start_date' => ['nullable', 'date'],
            'end_date' => ['nullable', 'date', 'after_or_equal:start_date'],
            'chair_id' => ['sometimes', 'required', 'integer', 'exists:staff,id', UserEligibility::staffRule(4, [$batchModule->chair_id])],
            'deputy_chair_id' => ['sometimes', 'nullable', 'integer', 'exists:staff,id', UserEligibility::staffRule(4, [$batchModule->deputy_chair_id])],
            'co_chair_id' => ['sometimes', 'required', 'integer', 'exists:staff,id', UserEligibility::staffRule(5, [$batchModule->co_chair_id])],
            'status' => ['nullable', 'in:draft,tentative,published,confirmed'],
            'published_at' => ['nullable', 'date'],
            'confirmed_at' => ['nullable', 'date'],
            'representative_ids' => ['nullable', 'array', 'max:4'],
            'representative_ids.*' => ['integer', 'distinct', 'exists:batch_representatives,id', UserEligibility::representativeRule((int) ($request->input('batch_id') ?? (isset($batchModule) ? $batchModule->batch_id : 0)))],
        ]);

        if (! $this->canManageAssignments($user)) {
            unset($validated['chair_id'], $validated['deputy_chair_id']);
        }

        if (isset($validated['status']) && $validated['status'] === 'completed') {
            return response()->json([
                'success' => false,
                'message' => 'Use the complete endpoint to mark a batch module as completed.',
            ], 422);
        }

        if (isset($validated['batch_id']) && (int) $validated['batch_id'] !== (int) $batchModule->batch_id && $batchModule->representatives()->exists()) {
            throw ValidationException::withMessages(['batch_id' => 'Remove representative assignments before changing this module batch.']);
        }
        if (isset($validated['batch_id']) || isset($validated['module_id'])) {
            $batchId = $validated['batch_id'] ?? $batchModule->batch_id;
            $moduleId = $validated['module_id'] ?? $batchModule->module_id;

            $duplicate = BatchModule::where('batch_id', $batchId)
                ->where('module_id', $moduleId)
                ->where('id', '!=', $batchModule->id)
                ->exists();

            if ($duplicate) {
                return response()->json([
                    'success' => false,
                    'message' => 'This module is already assigned to this batch.',
                ], 422);
            }
        }

        $repIds = array_key_exists('representative_ids', $validated)
            ? array_values(array_unique($validated['representative_ids']))
            : null;
        unset($validated['representative_ids']);

        try {
            DB::transaction(function () use ($batchModule, $validated, $repIds) {
                $batchModule = BatchModule::lockForUpdate()->findOrFail($batchModule->id);
                app(StaffProvisioning::class)->assign($validated, $batchModule);
                $batchModule->update($validated);
                if ($batchModule->co_chair_id && (int) $batchModule->co_chair_id === (int) $batchModule->second_manager_id) {
                    $batchModule->update(['second_manager_id' => null]);
                }

                if ($repIds !== null) {
                    $validIds = BatchRepresentative::query()
                        ->where('batch_id', $batchModule->batch_id)
                        ->whereIn('id', $repIds)
                        ->pluck('id')
                        ->all();

                    $batchModule->representatives()->sync($validIds);
                }
            });

            return response()->json([
                'success' => true,
                'message' => 'Batch module updated successfully.',
                'data' => $batchModule->fresh()->load(['batch', 'module', 'chair', 'deputyChair', 'coChair', 'representatives']),
            ]);
        } catch (ValidationException $e) {
            throw $e;
        } catch (\Throwable $e) {
            report($e);
            return response()->json([
                'success' => false,
                'message' => 'Failed to update batch module.',
            ], 500);
        }
    }

    /*
    |--------------------------------------------------------------------------
    | DELETE
    |--------------------------------------------------------------------------
    */
    public function destroy(BatchModule $batchModule)
    {
        $user = request()->user();

        if (! $this->canManageAssignments($user) && ! $this->isAssignedConvener($user, $batchModule)) {
            abort(403, 'Only administrators or the assigned convener can delete this assignment.');
        }

        abort_if($batchModule->classes()->started()->exists(), 422, 'Cannot delete a batch module containing classes that have started.');

        try {
            DB::transaction(function () use ($batchModule) {
                $batchModule->representatives()->detach();
                $batchModule->delete();
            });

            return response()->json([
                'success' => true,
                'message' => 'Batch module and its related timetable classes were deleted successfully.',
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to delete batch module.',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    /*
    |--------------------------------------------------------------------------
    | PUBLISH
    |--------------------------------------------------------------------------
    */
    public function publish(Request $request, BatchModule $batchModule)
    {
        if ($batchModule->status === 'completed') {
            return response()->json([
                'success' => false,
                'message' => 'Cannot publish a completed batch module.',
            ], 422);
        }

        if (! in_array($batchModule->status, ['draft', 'tentative'])) {
            return response()->json([
                'success' => false,
                'message' => 'Only draft or tentative timetables can be published.',
            ], 422);
        }

        $batchModule->update([
            'status' => 'published',
            'published_at' => now(),
            'confirmed_at' => null,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Timetable published successfully.',
            'data' => $batchModule->fresh()->load(['batch', 'module', 'chair', 'deputyChair', 'coChair', 'representatives']),
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | CONFIRM
    |--------------------------------------------------------------------------
    */
    public function confirm(Request $request, BatchModule $batchModule)
    {
        if ($batchModule->status === 'completed') {
            return response()->json([
                'success' => false,
                'message' => 'Cannot confirm a completed batch module.',
            ], 422);
        }

        if ($batchModule->status !== 'published') {
            return response()->json([
                'success' => false,
                'message' => 'Only published timetables can be confirmed.',
            ], 422);
        }

        $batchModule->update([
            'status' => 'confirmed',
            'confirmed_at' => now(),
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Timetable confirmed successfully.',
            'data' => $batchModule->fresh()->load(['batch', 'module', 'chair', 'deputyChair', 'coChair', 'representatives']),
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | COMPLETE
    |--------------------------------------------------------------------------
    */
    public function complete(Request $request, BatchModule $batchModule)
    {
        if ($batchModule->status === 'completed') {
            return response()->json([
                'success' => false,
                'message' => 'This batch module is already completed.',
            ], 422);
        }

        if (! in_array($batchModule->status, ['confirmed', 'published'])) {
            return response()->json([
                'success' => false,
                'message' => 'Only confirmed (or published) batch modules can be marked as completed.',
            ], 422);
        }

        $batchModule->update([
            'status' => 'completed',
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Batch module marked as completed. No further changes or class additions are allowed.',
            'data' => $batchModule->fresh()->load(['batch', 'module', 'chair', 'deputyChair', 'coChair', 'representatives']),
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | GET REPRESENTATIVES
    |--------------------------------------------------------------------------
    */
    public function representatives(BatchModule $batchModule)
    {
        $user = request()->user();

        if (! $this->isOwner($user, $batchModule)) {
            abort(403, 'This batch module is not assigned to you.');
        }

        return response()->json([
            'success' => true,
            'data' => $batchModule->representatives()->with('batch')->get(),
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | SYNC REPRESENTATIVES
    | Body: { "representative_ids": [1, 2, 3] }
    |--------------------------------------------------------------------------
    */
    public function syncRepresentatives(Request $request, BatchModule $batchModule)
    {
        $user = $request->user();

        if (! $this->canManageAssignments($user) && ! $this->isAssignedConvener($user, $batchModule)) {
            abort(403, 'Only administrators or the assigned convener can assign representatives.');
        }

        $validated = $request->validate([
            'representative_ids' => ['present', 'array', 'max:4'],
            'representative_ids.*' => ['integer', 'distinct', 'exists:batch_representatives,id', UserEligibility::representativeRule((int) ($request->input('batch_id') ?? (isset($batchModule) ? $batchModule->batch_id : 0)))],
        ]);

        $uniqueRepresentativeIds = array_values(array_unique($validated['representative_ids']));

        $validIds = BatchRepresentative::query()
            ->where('batch_id', $batchModule->batch_id)
            ->whereIn('id', $uniqueRepresentativeIds)
            ->pluck('id')
            ->all();

        $invalid = array_diff($uniqueRepresentativeIds, $validIds);

        if (count($invalid) > 0) {
            return response()->json([
                'success' => false,
                'message' => 'Some representatives do not belong to this batch.',
                'invalid_ids' => array_values($invalid),
            ], 422);
        }

        $batchModule->representatives()->sync($uniqueRepresentativeIds);

        return response()->json([
            'success' => true,
            'message' => 'Representatives assigned to batch module successfully.',
            'data' => $batchModule->load([
                'batch',
                'module',
                'chair',
                'deputyChair',
                'coChair',
                'representatives',
            ]),
        ]);
    }
    private function canManageAssignments($user): bool
    {
        return RolePolicy::isAdmin($user) || (RolePolicy::allows($user, [RolePolicy::MANAGER])
            && RolePolicy::can($user, 'batch-modules.manage'));
    }

    private function restrictDeanFields(Request $request): void
    {
        if (!RolePolicy::allows($request->user(), [RolePolicy::MANAGER])) return;
        $request->validate(['published_at' => 'prohibited', 'confirmed_at' => 'prohibited',
            'status' => 'nullable|in:draft', 'representative_ids' => 'nullable|array|max:0']);
    }

}
