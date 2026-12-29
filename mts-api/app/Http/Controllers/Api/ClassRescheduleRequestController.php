<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ClassModel;
use App\Models\ClassRescheduleRequest;
use App\Models\Role;
use App\Models\User;
use App\Services\RescheduleRequestCleanup;
use App\Services\ClassRescheduleAvailability;
use App\Support\RolePolicy;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ClassRescheduleRequestController extends Controller
{
    private function snapshot(ClassModel $class): array
    {
        return ['class_date' => $class->class_date?->format('Y-m-d'),
            'start_time' => substr($class->start_time ?? '', 0, 5),
            'end_time' => substr($class->end_time ?? '', 0, 5), 'venue' => $class->venue ?? '',
            ...($class->laboratory_id ? ['laboratory_id' => (int) $class->laboratory_id] : [])];
    }

    private function eligible(ClassModel $class): void
    {
        abort_unless(in_array($class->status, ['draft', 'scheduled', 'published'], true)
            && $class->batchModule?->status !== 'completed', 422, 'Only draft, scheduled or published classes in open modules can be requested.');
        abort_unless($class->class_date && $class->start_time
            && Carbon::parse($class->class_date->format('Y-m-d').' '.$class->start_time, config('timetable.timezone'))->isFuture(),
            422, 'This class has already started.');
    }

    private function chairRequests(User $user)
    {
        return ClassRescheduleRequest::query()
            ->where('requested_by', '!=', $user->id)
            ->whereHas('classRecord.batchModule', fn ($module) => $module->where('chair_id', $user->staff_id ?: 0));
    }

    private function pendingNotifications(User $user)
    {
        if (! RolePolicy::isAdmin($user)) {
            return $this->chairRequests($user)->where('status', 'pending');
        }

        // Keep routine reviews out of the admin bell, including for multi-role chairs.
        $chairRoles = Role::all(['id', 'name'])
            ->filter(fn ($role) => RolePolicy::idForName($role->name) === RolePolicy::MODULE_CHAIR)
            ->modelKeys();

        return ClassRescheduleRequest::where('status', 'pending')->whereHas('classRecord')
            ->whereDoesntHave('classRecord.batchModule.chair.user', function ($accounts) use ($chairRoles) {
                $accounts->where('users.is_active', true)
                    ->whereColumn('users.id', '!=', 'class_reschedule_requests.requested_by')
                    ->where(fn ($roles) => $roles->whereIn('users.role_id', $chairRoles)
                        ->orWhereHas('roles', fn ($role) => $role->whereIn('roles.id', $chairRoles)));
            });
    }

    private function seenKey(User $user): string
    {
        return RolePolicy::isAdmin($user) ? 'reschedule_notifications_seen' : 'chair_reschedule_notifications_seen';
    }

    public function index(Request $request)
    {
        app(RescheduleRequestCleanup::class)->expirePassedRequests();
        $user = $request->user();
        $query = RolePolicy::roleId($user) === RolePolicy::MODULE_CHAIR
            ? $this->chairRequests($user)
            : ClassRescheduleRequest::query();
        $query->with(['classRecord.batchModule.module', 'classRecord.batchModule.batch', 'requester']);
        if (RolePolicy::roleId($user) === RolePolicy::LECTURER) {
            $query->where('requested_by', $request->user()->id);
        }

        return response()->json(['data' => $query->latest()->get()]);
    }

    public function notifications(Request $request)
    {
        app(RescheduleRequestCleanup::class)->expirePassedRequests();
        if (RolePolicy::roleId($request->user()) === RolePolicy::LECTURER) {
            $query = ClassRescheduleRequest::where('requested_by', $request->user()->id)
                ->whereIn('status', ['approved', 'rejected', 'expired']);
            $readIds = DB::table('user_preferences')->where('user_id', $request->user()->id)
                ->where('key', 'like', 'reschedule_result_read:%')->pluck('value')->map(fn ($id) => (int) $id)->all();
            $unreadIds = (clone $query)->whereNotIn('id', $readIds)->pluck('id');
            $items = (clone $query)->with(['classRecord:id,topic,batch_module_id',
                'classRecord.batchModule:id,module_id', 'classRecord.batchModule.module:id,name,phase_id'])
                ->orderByDesc('updated_at')->orderByDesc('id')->limit(5)->get(['id', 'class_id', 'status', 'review_note', 'updated_at', 'created_at']);
            $items->each(fn ($item) => $item->setAttribute('is_unread', $unreadIds->contains($item->id)));

            return response()->json(['data' => ['count' => (clone $query)->count(), 'unread_count' => $unreadIds->count(),
                'unread_ids' => $unreadIds, 'requests' => $items, 'latest_id' => 0, 'seen_id' => 0]]);
        }
        $pending = $this->pendingNotifications($request->user());
        $seen = (int) DB::table('user_preferences')->where('user_id', $request->user()->id)
            ->where('key', $this->seenKey($request->user()))->value('value');

        return response()->json(['data' => [
            'count' => (clone $pending)->count(),
            'unread_count' => (clone $pending)->where('id', '>', $seen)->count(),
            'seen_id' => $seen,
            'latest_id' => (int) (clone $pending)->max('id'),
            'requests' => $pending->with(['classRecord:id,topic,batch_module_id',
                'classRecord.batchModule:id,module_id', 'classRecord.batchModule.module:id,name,phase_id', 'requester'])
                ->latest()->limit(5)->get(['id', 'class_id', 'requested_by', 'created_at']),
        ]]);
    }

    public function markNotificationsRead(Request $request)
    {
        if (RolePolicy::roleId($request->user()) === RolePolicy::LECTURER) {
            $data = $request->validate(['request_ids' => ['required', 'array'], 'request_ids.*' => ['integer']]);
            $ids = ClassRescheduleRequest::where('requested_by', $request->user()->id)
                ->whereIn('status', ['approved', 'rejected', 'expired'])->whereIn('id', $data['request_ids'])->pluck('id');
            foreach ($ids as $id) {
                DB::table('user_preferences')->updateOrInsert(['user_id' => $request->user()->id, 'key' => 'reschedule_result_read:'.$id],
                    ['value' => (string) $id, 'created_at' => now(), 'updated_at' => now()]);
            }

            return response()->json(['success' => true]);
        }
        $data = $request->validate(['through_id' => ['required', 'integer', 'min:0']]);
        DB::transaction(function () use ($request, $data) {
            User::whereKey($request->user()->id)->lockForUpdate()->firstOrFail();
            $query = DB::table('user_preferences')->where('user_id', $request->user()->id)->where('key', $this->seenKey($request->user()));
            $seen = max((int) $query->value('value'), min($data['through_id'], (int) $this->pendingNotifications($request->user())->max('id')));
            DB::table('user_preferences')->updateOrInsert(['user_id' => $request->user()->id, 'key' => $this->seenKey($request->user())],
                ['value' => (string) $seen, 'updated_at' => now(), 'created_at' => now()]);
        });

        return response()->json(['success' => true]);
    }

    public function store(Request $request, ClassModel $class)
    {
        abort_unless($request->user()->staff_id && $class->staff()->where('staff.id', $request->user()->staff_id)->exists(), 403);
        app(RescheduleRequestCleanup::class)->expirePassedRequests();
        $data = $request->validate([
            'class_date' => ['required', 'date_format:Y-m-d'],
            'start_time' => ['required', 'date_format:H:i'],
            'end_time' => ['required', 'date_format:H:i', 'after:start_time'],
            'venue' => ['nullable', 'string', 'max:255'],
            'reason' => ['required', 'string', 'max:1000'],
        ]);
        abort_unless(trim($data['reason']) !== '', 422, 'A reason is required.');
        abort_unless(Carbon::parse($data['class_date'].' '.$data['start_time'], config('timetable.timezone'))->isFuture(), 422, 'Choose a future time.');
        $record = DB::transaction(function () use ($request, $class, $data) {
            $class = ClassModel::whereKey($class->id)->lockForUpdate()->firstOrFail();
            $this->eligible($class);
            abort_if(ClassRescheduleRequest::where('class_id', $class->id)->where('status', 'pending')->exists(), 422, 'This class already has a pending request.');
            $proposed = collect($data)->except('reason')->all();
            $proposed['venue'] = $proposed['venue'] ?? ($class->laboratory_id ? $class->venue : '');
            if ($class->laboratory_id) {
                if ($proposed['venue'] !== $class->venue) {
                    throw ValidationException::withMessages([
                        'venue' => 'This class uses a laboratory. Ask an administrator to change its laboratory in Edit Class.',
                    ]);
                }
                $proposed['laboratory_id'] = (int) $class->laboratory_id;
            }
            abort_if($proposed == $this->snapshot($class), 422, 'Change the date, time or venue before submitting.');

            return ClassRescheduleRequest::create(['class_id' => $class->id, 'requested_by' => $request->user()->id,
                'original' => $this->snapshot($class), 'proposed' => $proposed, 'reason' => trim($data['reason'])]);
        });

        return response()->json(['data' => $record->refresh(), 'message' => 'Request submitted. The timetable stays unchanged until approval.'], 201);
    }

    public function review(Request $request, ClassRescheduleRequest $rescheduleRequest)
    {
        app(RescheduleRequestCleanup::class)->expirePassedRequests();
        $data = $request->validate(['decision' => ['required', 'in:approved,rejected'],
            'review_note' => ['required_if:decision,rejected', 'nullable', 'string', 'max:1000']]);
        abort_if($data['decision'] === 'rejected' && trim($data['review_note'] ?? '') === '', 422, 'Give a reason for rejection.');
        DB::transaction(function () use ($request, $rescheduleRequest, $data) {
            $class = ClassModel::whereKey($rescheduleRequest->class_id)->lockForUpdate()->firstOrFail();
            $record = ClassRescheduleRequest::whereKey($rescheduleRequest->id)->lockForUpdate()->firstOrFail();
            $user = $request->user();
            if (! RolePolicy::isAdmin($user)) {
                $assignment = $class->batchModule()->lockForUpdate()->firstOrFail();
                abort_unless(RolePolicy::roleId($user) === RolePolicy::MODULE_CHAIR
                    && $user->staff_id && (int) $assignment->chair_id === (int) $user->staff_id
                    && (int) $record->requested_by !== (int) $user->id, 403);
            }
            abort_unless($record->status === 'pending', 422, 'This request has already been reviewed.');
            if ($data['decision'] === 'approved') {
                $this->eligible($class);
                abort_unless($record->original == $this->snapshot($class), 422, 'The class changed since this request. Reject it and ask for a new request.');
                abort_unless($class->staff()->where('staff.id', User::find($record->requested_by)?->staff_id)->exists(), 422, 'The requester is no longer assigned to this class.');
                $p = $record->proposed;
                abort_if($class->laboratory_id && ($p['venue'] ?? '') !== $class->venue, 422,
                    'This class uses a laboratory. Change its laboratory in Edit Class before requesting another venue.');
                abort_unless(Carbon::parse($p['class_date'].' '.$p['start_time'], config('timetable.timezone'))->isFuture(), 422, 'The proposed time has passed.');
                app(ClassRescheduleAvailability::class)->assertAvailable($class, $p);
                $class->update([...$p, 'updated_by' => $request->user()->id]);
                $class->histories()->create(['action' => 'rescheduled', 'old_values' => $record->original,
                    'new_values' => $p, 'changed_by' => $request->user()->id, 'reason' => $record->reason]);
            }
            $record->update(['review_note' => $data['review_note'] ?? null, 'status' => $data['decision'], 'reviewed_by' => $request->user()->id, 'reviewed_at' => now()]);
        });

        return response()->json(['message' => 'Request '.$data['decision'].'.']);
    }
}
