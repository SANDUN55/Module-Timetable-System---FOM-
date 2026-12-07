<?php
namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\ExternalTeachingSessionRequest;
use App\Http\Resources\ExternalTeachingSessionResource;
use App\Models\{DegreeProgram, ExternalTeachingSession, TeachingApprovalLog};
use App\Services\{ExternalTeachingHours, ExternalTeachingWorkflow, ProgramAccess};
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ExternalTeachingSessionController extends Controller
{
    public function __construct(private ProgramAccess $access, private ExternalTeachingWorkflow $workflow) {}
    private function loaded(ExternalTeachingSession $session): ExternalTeachingSession
    {
        return $session->load(['program', 'module', 'batch', 'activityType', 'allocations.staff.department'])->loadCount(['logs as submission_count' => fn ($q) => $q->where('action', 'submit')]);
    }
    public function index(Request $request)
    {
        $data = $request->validate(['search' => 'nullable|string|max:150', 'status' => ['nullable', Rule::in(ExternalTeachingSession::STATUSES)],
            'degree_program_id' => 'nullable|integer|min:1', 'program_module_id' => 'nullable|integer|min:1', 'program_batch_id' => 'nullable|integer|min:1',
            'lecturer_id' => 'nullable|integer|min:1', 'from' => 'nullable|date_format:Y-m-d', 'to' => 'nullable|date_format:Y-m-d',
            'page' => 'sometimes|integer|min:1', 'per_page' => 'sometimes|integer|between:1,100', 'queue' => 'nullable|in:approval,verification']);
        $query = $this->access->sessions(ExternalTeachingSession::query(), $request->user());
        foreach (['status', 'degree_program_id', 'program_module_id', 'program_batch_id'] as $key) if (! empty($data[$key])) $query->where($key, $data[$key]);
        if (! empty($data['from'])) $query->whereDate('teaching_date', '>=', $data['from']);
        if (! empty($data['to'])) $query->whereDate('teaching_date', '<=', $data['to']);
        if (! empty($data['lecturer_id'])) $query->whereHas('allocations', fn ($q) => $q->where('staff_id', $data['lecturer_id']));
        if (! empty($data['search'])) $query->where(fn ($q) => $q->where('topic', 'like', '%'.$data['search'].'%')
            ->orWhereHas('module', fn ($m) => $m->where('module_name', 'like', '%'.$data['search'].'%')->orWhere('module_code', 'like', '%'.$data['search'].'%')));
        if (($data['queue'] ?? '') === 'approval') {
            abort_unless($this->access->capabilities($request->user())['approve'] ?? false, 403);
            if (! \App\Support\RolePolicy::isSuperAdmin($request->user())) $query->whereIn('degree_program_id', $this->access->assignmentIds($request->user(), 'coordinator'));
            $query->whereIn('status', ['submitted', 'lecturer_verified']);
        }
        if (($data['queue'] ?? '') === 'verification') {
            abort_unless($this->access->capabilities($request->user())['verify'] ?? false, 403);
            $query->where('status', 'submitted')->whereHas('allocations', fn ($q) => $q->where('staff_id', $request->user()->staff_id)->where('verification_status', 'pending'));
        }
        return ExternalTeachingSessionResource::collection($query->with(['program', 'module', 'batch', 'activityType', 'allocations.staff.department'])->withCount(['logs as submission_count' => fn ($q) => $q->where('action', 'submit')])->orderByDesc('teaching_date')->orderByDesc('id')->paginate($data['per_page'] ?? 20));
    }
    public function show(Request $request, int $id)
    {
        $session = $this->loaded($this->access->find($request->user(), $id));
        return response()->json(['data' => new ExternalTeachingSessionResource($session),
            'history' => $session->logs()->with('actor:id,name')->get()]);
    }
    public function store(ExternalTeachingSessionRequest $request)
    {
        return response()->json(['success' => true, 'message' => 'Teaching session saved as a draft.', 'data' => new ExternalTeachingSessionResource($this->loaded($this->workflow->save($request->user(), $request->validated())))], 201);
    }
    public function update(ExternalTeachingSessionRequest $request, int $id)
    {
        return response()->json(['success' => true, 'message' => 'Draft updated. Verification is required after submission.', 'data' => new ExternalTeachingSessionResource($this->loaded($this->workflow->save($request->user(), $request->validated(), $id)))]);
    }
    public function action(Request $request, int $id, string $action)
    {
        $data = $request->validate(['revision' => 'required|integer|min:1', 'reason' => 'nullable|string|max:2000']);
        $session = $this->workflow->act($request->user(), $id, $action, $data);
        return response()->json(['success' => true, 'message' => 'Teaching record updated.', 'data' => $action === 'delete' ? null : new ExternalTeachingSessionResource($this->loaded($session))]);
    }
    public function check(ExternalTeachingSessionRequest $request, ExternalTeachingHours $hours)
    {
        $data = $request->validated();
        abort_unless($this->access->manages($request->user(), (int) $data['degree_program_id']), 403);
        $minutes = $hours->minutes($data['start_time'], $data['end_time'], $data['break_minutes'] ?? 0);
        $data['allocations'] = $hours->fullAllocations($data['allocations'], $minutes);
        return response()->json(['data' => ['duration_minutes' => $minutes, 'warnings' => $hours->conflicts($data)]]);
    }
    public function overview(Request $request)
    {
        $query = $this->access->sessions(ExternalTeachingSession::query(), $request->user());
        $statuses = (clone $query)->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status');
        $approved = \App\Models\ExternalSessionLecturer::whereHas('session', fn ($s) => $s->whereIn('id', (clone $query)->where('status', 'approved')->select('external_teaching_sessions.id')))
            ->where('verification_status', 'verified');
        if (\App\Support\RolePolicy::allows($request->user(), [6])) $approved->where('staff_id', $request->user()->staff_id ?: 0);
        return response()->json(['data' => ['total_programmes' => $this->access->programs(DegreeProgram::query(), $request->user())->where('is_mbbs', false)->count(),
            'total_sessions' => (clone $query)->count(), 'status_counts' => $statuses, 'approved_minutes' => (int) $approved->sum('credited_minutes'),
            'recent_activity' => TeachingApprovalLog::whereIn('external_teaching_session_id', (clone $query)->select('external_teaching_sessions.id'))->with('actor:id,name')->latest('id')->limit(12)->get(),
            'capabilities' => $this->access->capabilities($request->user())]]);
    }
}
