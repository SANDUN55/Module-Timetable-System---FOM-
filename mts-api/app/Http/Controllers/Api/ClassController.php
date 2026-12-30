<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BatchModule;
use App\Models\ClassModel;
use App\Services\ClassRescheduleAvailability;
use App\Services\StaffProvisioning;
use App\Support\ClassAccess;
use App\Support\ClassValidationRules;
use App\Support\RolePolicy;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ClassController extends Controller
{
    private function ensureClassNotStarted(ClassModel $class): void
    {
        abort_if($class->hasStarted(), 422, 'Classes cannot be changed or deleted after their start time.');
    }

    private function isAssignedManager($user, ?BatchModule $batchModule): bool
    {
        return $batchModule
            && $user->staff_id
            && $batchModule->hasManager($user->staff_id);
    }

    /*
    |--------------------------------------------------------------------------
    | INDEX
    |--------------------------------------------------------------------------
    */
    public function index(Request $request)
    {
        $query = ClassModel::with(ClassModel::TIMETABLE_RELATIONS);

        $user = $request->user();
        ClassAccess::classes($query, $user);

        if ($request->filled('batch_module_id')) {
            $query->where('batch_module_id', $request->batch_module_id);
        }

        if ($request->filled('status')) {
            $status = $request->status === 'tentative'
                ? 'scheduled'
                : $request->status;

            $query->where('status', $status);
        }

        $query->with(['attendanceReports' => fn ($reports) => $reports->where('reported_by', $user->id)]);
        $classes = $query
            ->orderBy('class_date')
            ->orderBy('start_time')
            ->get();

        $classes->each(function ($class) use ($user) {
            $class->setAttribute('can_report_attendance', $class->attendanceReports->isEmpty() && $user->hasRole('Batch Representative')
                && $class->batchModule->representatives()->where('user_id', $user->id)->where('batch_representatives.is_active', true)->exists()
                && in_array($class->status, ['published', 'conducted'], true) && $class->attendanceEndsAt()?->lte(now()));
            $class->setAttribute('attendance_report', $class->attendanceReports->first());
            $class->unsetRelation('attendanceReports');
        });

        return response()->json([
            'success' => true,
            'data' => $classes,
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | STORE
    |--------------------------------------------------------------------------
    | New classes always start as DRAFT.
    | Flow: draft → confirm → scheduled → publish → published
    |--------------------------------------------------------------------------
    */
    public function store(Request $request)
    {
        $user = $request->user();

        $validated = $request->validate(ClassValidationRules::create(), ClassValidationRules::createMessages((array) $request->input('groups', [])), [
            'groups.*.group_name' => 'group :position name',
            'groups.*.class_date' => 'group :position date',
            'groups.*.start_time' => 'group :position start time',
            'groups.*.end_time' => 'group :position end time',
            'groups.*.laboratory_id' => 'group :position venue',
            'groups.*.staff_ids' => 'group :position lecturer selection',
            'groups.*.staff_ids.*' => 'group :position lecturer',
        ]);

        $batchModule = BatchModule::find($validated['batch_module_id']);

        if (! $batchModule) {
            return response()->json([
                'success' => false,
                'message' => 'Batch module not found.',
            ], 404);
        }

        if (! RolePolicy::isAdmin($user) && $batchModule->status === 'completed') {
            return response()->json([
                'success' => false,
                'message' => 'Cannot add classes to a completed batch module.',
            ], 422);
        }

        if (! RolePolicy::isAdmin($user) && $user->hasRole('Timetable Manager')
            && ! $this->isAssignedManager($user, $batchModule)) {
            return response()->json([
                'success' => false,
                'message' => 'You can only add classes to batch modules assigned to you.',
            ], 403);
        }
        if (! RolePolicy::isAdmin($user) && ! $user->hasRole('Timetable Manager')) {
            return response()->json(['success' => false, 'message' => 'You cannot create classes.'], 403);
        }

        $repCount = $batchModule->representatives()
            ->where('batch_representatives.is_active', true)
            ->whereHas('user', fn ($user) => $user->where('is_active', true))
            ->distinct()->count('batch_representatives.user_id');
        if ($repCount < 2) {
            return response()->json(['success' => false,
                'message' => 'Assign at least two active student representatives to this batch module before creating a class.'], 422);
        }

        $validated['status'] = 'draft';
        $validated['created_by'] = $user->id;
        $validated['updated_by'] = $user->id;
        if (array_key_exists('groups', $validated)) {
            $groups = $validated['groups'];
            $common = collect($validated)->only([
                'batch_module_id', 'activity_type_id', 'topic', 'status', 'created_by', 'updated_by',
            ])->all();
            $classes = DB::transaction(function () use ($groups, $common) {
                app(StaffProvisioning::class)->lecturers(collect($groups)->pluck('staff_ids')->flatten()->filter()->unique()->all());
                return collect($groups)->map(function ($group) use ($common) {
                    $staffIds = $group['staff_ids'] ?? [];
                    unset($group['staff_ids']);
                    $class = ClassModel::create(array_merge($common, $group));
                    $class->staff()->sync($staffIds);

                    return $class->load(ClassModel::TIMETABLE_RELATIONS);
                });
            });

            return response()->json([
                'success' => true,
                'message' => 'Group classes added as drafts.',
                'data' => $classes,
            ], 201);
        }
        $staffIds = $validated['staff_ids'] ?? [];
        unset($validated['staff_ids']);

        $class = DB::transaction(function () use ($validated, $staffIds) {
            app(StaffProvisioning::class)->lecturers($staffIds);
            $class = ClassModel::create($validated);
            $class->staff()->sync($staffIds);

            return $class;
        });

        $class->load(ClassModel::TIMETABLE_RELATIONS);

        return response()->json([
            'success' => true,
            'message' => 'Class added to the tentative class list as a draft.',
            'data' => $class,
        ], 201);
    }

    /*
    |--------------------------------------------------------------------------
    | SHOW
    |--------------------------------------------------------------------------
    */
    public function show(ClassModel $class)
    {
        abort_unless(ClassAccess::classes(ClassModel::query(), request()->user())->whereKey($class->id)->exists(), 403, 'You cannot view this class.');

        $class->load(ClassModel::TIMETABLE_RELATIONS);

        return response()->json([
            'success' => true,
            'data' => $class,
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | UPDATE
    |--------------------------------------------------------------------------
    | Drafts can be recovered; finished non-draft classes remain read-only.
    |--------------------------------------------------------------------------
    */
    public function update(Request $request, ClassModel $class)
    {
        if (! ClassAccess::canEditClass($request->user(), $class)) {
            return response()->json([
                'success' => false,
                'message' => 'You can only edit classes in modules assigned to you.',
            ], 403);
        }

        $this->ensureClassNotStarted($class);

        if (! RolePolicy::isAdmin($request->user()) && in_array($class->status, ['conducted', 'cancelled'], true)) {
            return response()->json([
                'success' => false,
                'message' => 'Conducted or cancelled classes cannot be edited.',
            ], 422);
        }

        $class->loadMissing('batchModule');

        if (! RolePolicy::isAdmin($request->user()) && $class->batchModule && $class->batchModule->status === 'completed') {
            return response()->json([
                'success' => false,
                'message' => 'Cannot edit classes on a completed batch module.',
            ], 422);
        }

        $request->mergeIfMissing(['topic' => $class->topic]);
        $validated = $request->validate(ClassValidationRules::update($class->staff()->pluck('staff.id')->all()));
        $staffIds = $validated['staff_ids'] ?? null;
        unset($validated['staff_ids']);
        $validated['updated_by'] = $request->user()->id;

        DB::transaction(function () use ($class, $validated, $staffIds) {
            $class->update($validated);
            if ($staffIds !== null) {
                app(StaffProvisioning::class)->lecturers(array_diff($staffIds, $class->staff()->pluck('staff.id')->all()));
                $class->staff()->sync($staffIds);
            }
        });

        $class->load(ClassModel::TIMETABLE_RELATIONS);

        return response()->json([
            'success' => true,
            'message' => 'Class updated successfully.',
            'data' => $class,
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | CONFIRM
    |--------------------------------------------------------------------------
    | draft → scheduled
    |--------------------------------------------------------------------------
    */
    public function confirm(ClassModel $class)
    {
        $user = request()->user();
        $class->loadMissing('batchModule');
        abort_unless(
            RolePolicy::isAdmin($user),
            403,
            'Only administrators can confirm this class.'
        );

        $this->ensureClassNotStarted($class);

        if ($class->status !== 'draft') {
            return response()->json([
                'success' => false,
                'message' => 'Only draft classes can be confirmed.',
            ], 422);
        }

        $class->loadMissing('batchModule');

        if ($class->batchModule && $class->batchModule->status === 'completed') {
            return response()->json([
                'success' => false,
                'message' => 'Cannot confirm classes on a completed batch module.',
            ], 422);
        }

        $class->status = 'scheduled';
        $class->updated_by = request()->user()->id;
        $class->save();

        $class->load(ClassModel::TIMETABLE_RELATIONS);

        return response()->json([
            'success' => true,
            'message' => 'Class confirmed. You can now publish it to the timetable.',
            'data' => $class,
        ]);
    }

    public function reschedule(Request $request, ClassModel $class)
    {
        $user = $request->user();

        if (! RolePolicy::isAdmin($user)) {
            return response()->json([
                'success' => false,
                'message' => 'You can only reschedule classes in modules assigned to you.',
            ], 403);
        }

        $this->ensureClassNotStarted($class);

        if (in_array($class->status, ['conducted', 'cancelled'], true)) {
            return response()->json([
                'success' => false,
                'message' => 'Conducted or cancelled classes cannot be rescheduled.',
            ], 422);
        }

        $validated = $request->validate([
            'class_date' => ClassValidationRules::date('required'),
            'start_time' => ['required', 'date_format:H:i'],
            'end_time' => ['required', 'date_format:H:i', 'after:start_time'],
            'venue' => ['nullable', 'string', 'max:255'],
            'laboratory_id' => ['nullable', 'integer', 'min:1'],
            'group_name' => ['nullable', 'string', 'max:255'],
            'reason' => ['nullable', 'string', 'max:1000'],
            'calendar_move' => ['sometimes', 'boolean'],
            'calendar_scope_id' => ['nullable', 'integer', 'exists:batch_module,id'],
            'calendar_original' => ['sometimes', 'array:class_date,start_time,end_time,laboratory_id', 'required_array_keys:class_date,start_time,end_time'],
            'calendar_original.class_date' => ['required_with:calendar_original', 'date_format:Y-m-d'],
            'calendar_original.start_time' => ['required_with:calendar_original', 'date_format:H:i'],
            'calendar_original.end_time' => ['required_with:calendar_original', 'date_format:H:i'],
            'calendar_original.laboratory_id' => ['nullable', 'integer', 'min:1'],
        ]);

        $reason = $validated['reason'] ?? null;
        $calendarMove = $validated['calendar_move'] ?? false;
        $calendarScope = $validated['calendar_scope_id'] ?? null;
        $original = $validated['calendar_original'] ?? null;
        unset($validated['reason'], $validated['calendar_move'], $validated['calendar_scope_id'], $validated['calendar_original']);
        if ($calendarMove && $calendarScope && (int) $calendarScope !== (int) $class->batch_module_id) {
            abort(422, 'This class does not belong to the selected calendar module.');
        }

        if ($original !== null && !app(ClassRescheduleAvailability::class)->unchanged($class, $original)) {
            return response()->json(['success' => false, 'code' => 'CLASS_SCHEDULE_CHANGED',
                'message' => 'This class was changed by another user. Its latest saved time is now shown. Review it before moving again.',
                'data' => $class->load(ClassModel::TIMETABLE_RELATIONS)], 409);
        }

        $oldValues = $class->only(['class_date', 'start_time', 'end_time', 'venue', 'laboratory_id', 'group_name']);
        $class->loadMissing('batchModule');

        if (! RolePolicy::isAdmin($user) && $class->batchModule?->status === 'completed') {
            return response()->json([
                'success' => false,
                'message' => 'Cannot reschedule classes on a completed batch module.',
            ], 422);
        }

        DB::transaction(function () use ($class, $validated, $oldValues, $reason, $user, $calendarMove, $calendarScope) {
            $availability = app(ClassRescheduleAvailability::class);
            if ($availability->unchanged($class, $validated)) {
                return;
            }
            $availability->assertAvailable($class, $validated);
            if ($calendarMove) {
                $occupied = ClassModel::query()->whereKeyNot($class->id)
                    ->whereDate('class_date', $validated['class_date'])
                    ->whereIn('status', ['draft', 'scheduled', 'published', 'conducted'])
                    ->where('start_time', '<', $validated['end_time'])
                    ->where('end_time', '>', $validated['start_time'])
                    ->when($calendarScope, fn ($query) => $query->where('batch_module_id', $calendarScope))
                    ->lockForUpdate()->first();
                if ($occupied) {
                    abort(422, 'This time slot is no longer empty. Choose another slot.');
                }
            }
            $class->fill($validated);
            $class->updated_by = $user->id;
            $class->save();

            $class->histories()->create([
                'action' => 'rescheduled',
                'old_values' => $oldValues,
                'new_values' => $class->only(['class_date', 'start_time', 'end_time', 'venue', 'laboratory_id', 'group_name']),
                'changed_by' => $user->id,
                'reason' => $reason,
            ]);
        });

        return response()->json([
            'success' => true,
            'message' => 'Class rescheduled successfully.',
            'data' => $class->fresh()->load(ClassModel::TIMETABLE_RELATIONS),
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | PUBLISH
    |--------------------------------------------------------------------------
    | scheduled → published
    | Only published classes appear on the timetable.
    |--------------------------------------------------------------------------
    */
    public function bulkPublish(Request $request)
    {
        abort_unless(RolePolicy::isAdmin($request->user()) || $request->user()->hasRole('Module Chair'), 403);
        $data = $request->validate(['class_ids' => ['required', 'array', 'min:1', 'max:500'],
            'class_ids.*' => ['required', 'integer', 'distinct', 'exists:classes,id']]);
        $ids = DB::transaction(function () use ($data, $request) {
            $classes = ClassModel::with('batchModule')->whereIn('id', $data['class_ids'])->orderBy('id')->lockForUpdate()->get();
            abort_unless($classes->count() === count($data['class_ids']), 422, 'Some selected classes no longer exist. Refresh and try again.');
            foreach ($classes as $class) {
                abort_unless(ClassAccess::canPublishClass($request->user(), $class), 403,
                    'You can only publish classes for batch modules assigned to you as module chair.');
                $this->ensureClassNotStarted($class);
                abort_if(! RolePolicy::isAdmin($request->user()) && $class->batchModule?->status === 'completed', 422,
                    'Cannot publish classes on a completed batch module.');
                abort_unless(in_array($class->status, ['draft', 'scheduled', 'postponed'], true), 422,
                    'Some selected classes are no longer awaiting publication. Refresh and try again.');
            }
            foreach ($classes as $class) {
                $oldStatus = $class->status;
                $class->update(['status' => 'published', 'updated_by' => $request->user()->id]);
                $class->histories()->create(['action' => 'published', 'old_values' => ['status' => $oldStatus],
                    'new_values' => ['status' => 'published'], 'changed_by' => $request->user()->id]);
            }

            return $classes->pluck('id');
        });

        return response()->json(['success' => true, 'message' => $ids->count().' classes published.', 'data' => ['published_ids' => $ids]]);
    }

    public function publish(ClassModel $class)
    {
        $user = request()->user();
        $class->loadMissing('batchModule');

        if (! ClassAccess::canPublishClass($user, $class)) {
            return response()->json([
                'success' => false,
                'message' => 'Only administrators or the assigned module chair can publish this class.',
            ], 403);
        }

        $this->ensureClassNotStarted($class);

        if (! RolePolicy::isAdmin($user) && ! in_array($class->status, ['draft', 'scheduled', 'postponed'], true)) {
            return response()->json([
                'success' => false,
                'message' => 'Only draft, scheduled, or postponed classes can be published.',
            ], 422);
        }

        if (! RolePolicy::isAdmin($user) && $class->batchModule && $class->batchModule->status === 'completed') {
            return response()->json([
                'success' => false,
                'message' => 'Cannot publish classes on a completed batch module.',
            ], 422);
        }

        $class->status = 'published';
        $class->updated_by = $user->id;
        $class->save();

        $class->load(ClassModel::TIMETABLE_RELATIONS);

        return response()->json([
            'success' => true,
            'message' => 'Class published. It is now visible on the timetable.',
            'data' => $class,
        ]);
    }

    /*
    |--------------------------------------------------------------------------
    | DESTROY
    |--------------------------------------------------------------------------
    | Drafts can be deleted even after their planned time has passed.
    |--------------------------------------------------------------------------
    */
    public function postpone(Request $request, ClassModel $class)
    {
        $user = $request->user();
        $class->loadMissing('batchModule');

        if (! ClassAccess::canEditClass($user, $class)) {
            return response()->json([
                'success' => false,
                'message' => 'You can only postpone classes in modules assigned to you.',
            ], 403);
        }

        $this->ensureClassNotStarted($class);

        if (in_array($class->status, ['conducted', 'cancelled'], true)) {
            return response()->json([
                'success' => false,
                'message' => 'Conducted or cancelled classes cannot be postponed.',
            ], 422);
        }

        if (! RolePolicy::isAdmin($user) && $class->batchModule?->status === 'completed') {
            return response()->json(['success' => false, 'message' => 'Cannot postpone classes on a completed batch module.'], 422);
        }

        $class->update([
            'status' => 'postponed',
            'updated_by' => $user->id,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Class postponed. It is no longer shown on the published calendar.',
            'data' => $class->fresh()->load(ClassModel::TIMETABLE_RELATIONS),
        ]);
    }

    public function destroy(ClassModel $class)
    {
        $user = request()->user();
        if (! ClassAccess::canEditClass($user, $class)) {
            return response()->json([
                'success' => false,
                'message' => 'You cannot delete this class.',
            ], 403);
        }

        $this->ensureClassNotStarted($class);

        if (! RolePolicy::isAdmin($user) && in_array($class->status, ['conducted', 'cancelled'], true)) {
            return response()->json([
                'success' => false,
                'message' => 'Conducted or cancelled classes cannot be deleted.',
            ], 422);
        }

        $class->loadMissing('batchModule');

        if (! RolePolicy::isAdmin($user) && $class->batchModule && $class->batchModule->status === 'completed') {
            return response()->json([
                'success' => false,
                'message' => 'Cannot delete classes on a completed batch module.',
            ], 422);
        }

        $class->delete();

        return response()->json([
            'success' => true,
            'message' => 'Class deleted successfully.',
        ]);
    }

    public function cancel(Request $request, ClassModel $class)
    {
        abort_unless(RolePolicy::isAdmin($request->user()), 403);
        $this->ensureClassNotStarted($class);
        abort_if($class->status === 'conducted', 422, 'Conducted classes cannot be cancelled.');
        $data = $request->validate(['reason' => ['nullable', 'string', 'max:1000']]);
        $oldStatus = $class->status;
        $class->update(['status' => 'cancelled', 'updated_by' => $request->user()->id]);
        if ($oldStatus !== 'cancelled') {
            $class->histories()->create(['action' => 'cancelled',
                'old_values' => ['status' => $oldStatus], 'new_values' => ['status' => 'cancelled'],
                'changed_by' => $request->user()->id, 'reason' => $data['reason'] ?? null]);
        }

        return response()->json(['success' => true, 'message' => 'Class cancelled and laboratory reservation released.', 'data' => $class]);
    }

    public function restore(Request $request, ClassModel $class)
    {
        abort_unless(RolePolicy::isAdmin($request->user()), 403);
        $this->ensureClassNotStarted($class);
        abort_unless(in_array($class->status, ['cancelled', 'postponed'], true), 422, 'Only cancelled or postponed classes may be restored.');
        $oldStatus = $class->status;
        $class->update(['status' => 'draft', 'updated_by' => $request->user()->id]);
        $class->histories()->create(['action' => 'restored', 'old_values' => ['status' => $oldStatus],
            'new_values' => ['status' => 'draft'], 'changed_by' => $request->user()->id]);

        return response()->json(['success' => true, 'message' => 'Class restored as a draft and laboratory reserved.', 'data' => $class]);
    }
}
