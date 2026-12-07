<?php
namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\{ProgramUserAssignment, User};
use App\Support\RolePolicy;
use Illuminate\Http\Request;

class ProgramAssignmentController extends Controller
{
    public function index(Request $request)
    {
        abort_unless(RolePolicy::isSuperAdmin($request->user()), 403);
        $data = $request->validate(['degree_program_id' => 'nullable|integer|min:1', 'page' => 'sometimes|integer|min:1']);
        $query = ProgramUserAssignment::with(['program', 'user:id,name,username,is_active', 'role:id,name']);
        if (! empty($data['degree_program_id'])) $query->where('degree_program_id', $data['degree_program_id']);
        return response()->json($query->orderByDesc('id')->paginate(25));
    }
    public function options(Request $request)
    {
        abort_unless(RolePolicy::isSuperAdmin($request->user()), 403);
        $data = $request->validate(['search' => 'nullable|string|max:150', 'page' => 'sometimes|integer|min:1']);
        $query = User::with(['role', 'roles'])->where('is_active', true);
        if (! empty($data['search'])) $query->where(fn ($q) => $q->where('name', 'like', '%'.$data['search'].'%')->orWhere('username', 'like', '%'.$data['search'].'%'));
        $result = $query->orderBy('name')->paginate(50);
        $result->getCollection()->transform(fn ($user) => ['id' => $user->id, 'name' => $user->name, 'username' => $user->username,
            'roles' => $user->assignedRoles()->filter(fn ($r) => in_array(RolePolicy::idForName($r->name), [2, 4, 5], true))->map(fn ($r) => ['id' => $r->id, 'name' => $r->name, 'canonical_id' => RolePolicy::idForName($r->name)])->values()]);
        return response()->json($result);
    }
    public function save(Request $request)
    {
        abort_unless(RolePolicy::isSuperAdmin($request->user()), 403);
        $data = $request->validate(['degree_program_id' => 'required|integer|exists:degree_programs,id',
            'user_id' => 'required|integer|exists:users,id', 'role_id' => 'required|integer|exists:roles,id',
            'role_type' => 'required|in:manager,coordinator', 'is_active' => 'required|boolean']);
        if (! $data['is_active']) {
            $assignment = ProgramUserAssignment::where(collect($data)->only(['degree_program_id', 'user_id', 'role_type'])->all())->firstOrFail();
            $assignment->update(['is_active' => false, 'assigned_by' => $request->user()->id]);
            return response()->json(['success' => true, 'message' => 'Programme responsibility deactivated.', 'data' => $assignment]);
        }
        $account = User::with(['role', 'roles'])->findOrFail($data['user_id']);
        $role = $account->assignedRoles()->firstWhere('id', (int) $data['role_id']);
        $wanted = $data['role_type'] === 'manager' ? [2, 5] : [2, 4];
        if (! $account->is_active || ! $role || ! in_array(RolePolicy::idForName($role->name), $wanted, true)) {
            throw \Illuminate\Validation\ValidationException::withMessages(['role_id' => 'Use an active account with Timetable Manager (manager), Module Chair (coordinator), or System Admin responsibility.']);
        }
        $assignment = ProgramUserAssignment::updateOrCreate(collect($data)->only(['degree_program_id', 'user_id', 'role_type'])->all(), [...$data, 'assigned_by' => $request->user()->id]);
        return response()->json(['success' => true, 'message' => 'Programme responsibility saved. Switch to the assigned role to use it.', 'data' => $assignment]);
    }
}
