<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Staff;
use App\Models\Department;
use App\Services\StaffDirectory;
use Illuminate\Http\Request;

class StaffController extends Controller
{
    /** Minimal academic selector, with no contacts, account metadata or directory refresh. */
    public function options(Request $request)
    {
        $data = $request->validate(['eligibility' => 'nullable|in:lecturer,chair,manager,staff',
            'search' => 'nullable|string|max:255', 'page' => 'sometimes|integer|min:1',
            'department_id' => 'nullable|integer|exists:departments,id']);
        $query = Staff::query()->where('is_active', true)->with('department:id,name');
        $role = ['lecturer' => 6, 'chair' => 4, 'manager' => 5][$data['eligibility'] ?? 'lecturer'] ?? null;
        if ($role) \App\Support\UserEligibility::staff($query, $role);
        else $query->whereHas('user', fn ($q) => $q->where(fn ($q) => \App\Support\UserEligibility::accounts($q, 4)
            ->orWhere(fn ($q) => \App\Support\UserEligibility::accounts($q, 5))));
        if (!empty($data['department_id'])) $query->where('department_id', $data['department_id']);
        foreach (preg_split('/\s+/', trim($data['search'] ?? ''), -1, PREG_SPLIT_NO_EMPTY) as $term) {
            $query->where(fn ($q) => $q->where('first_name', 'like', "%{$term}%")->orWhere('last_name', 'like', "%{$term}%")
                ->orWhere('staff_code', 'like', "%{$term}%")->orWhereHas('department', fn ($q) => $q->where('name', 'like', "%{$term}%")));
        }
        $query->with(['user' => fn ($q) => $q->select('id', 'staff_id', 'role_id')->with(['role:id,name', 'roles:id,name'])]);
        $people = $query->orderBy('last_name')->orderBy('first_name')->orderBy('id')->skip((($data['page'] ?? 1) - 1) * 100)->limit(101)
            ->get(['id', 'title', 'first_name', 'last_name', 'staff_code', 'department_id', 'designation', 'photo_url', 'is_active']);
        $rows = $people->take(100)->map(function ($person) {
            $person->setAttribute('eligible_roles', $person->user ? \App\Support\RolePolicy::roleIds($person->user) : []);
            return $person->unsetRelation('user');
        })->values();
        return response()->json(['success' => true, 'data' => $rows, 'has_more' => $people->count() > 100]);
    }

    public function index(Request $request)
    {
        if ($request->boolean('meta_only')) {
            abort_unless(\App\Support\RolePolicy::isAdmin($request->user()), 403, 'Staff directory access is restricted to administrators.');
            return response()->json(['success' => true, 'data' => [], 'directory_managed' => (bool) config('staff_directory.enabled')]);
        }
        app(StaffDirectory::class)->refresh();
        $directoryManaged = (bool) config('staff_directory.enabled');
        $request->validate(['eligibility' => 'nullable|in:lecturer,chair,manager,staff', 'search' => 'nullable|string|max:255', 'page' => 'sometimes|integer|min:1']);
        $eligibility = $request->input('eligibility', $request->boolean('lecturers_only') || !\App\Support\RolePolicy::isAdmin($request->user()) ? 'lecturer' : null);
        $base = Staff::query();
        // Operational assignments depend on registered account roles, not directory metadata.
        // Directory browsing still limits external records to designated staff, while including local profiles.
        if ($directoryManaged && !$eligibility) {
            $designatedIds = app(StaffDirectory::class)->designatedStaffIds();
            $base->where(fn ($query) => $query->whereNull('directory_source_id')
                ->orWhereIn('directory_source_id', $designatedIds));
        }
        if ($eligibility) {
            $role = ['lecturer' => 6, 'chair' => 4, 'manager' => 5][$eligibility] ?? null;
            if ($role) \App\Support\UserEligibility::staff($base, $role);
            else $base->where('is_active', true)->whereHas('user', fn ($q) => $q
                ->where(fn ($q) => \App\Support\UserEligibility::accounts($q, 4)->orWhere(fn ($q) => \App\Support\UserEligibility::accounts($q, 5))));
        }
        abort_unless(\App\Support\RolePolicy::isAdmin($request->user()) || $eligibility, 403, 'Staff directory access is restricted to administrators.');
        if ($request->filled('department_id')) {
            $request->validate(['department_id' => ['integer', 'exists:departments,id']]);
            $base->where('department_id', $request->department_id);
        }
        $departmentOrder = Department::select('name')->whereColumn('departments.id', 'staff.department_id');
        if (\App\Support\ClassAccess::role($request->user()) === 'Timetable Manager') {
            return response()->json(['success' => true, 'data' => $base->with('department')->where('is_active', true)
                ->orderBy($departmentOrder)->orderBy('last_name')->get(['id', 'title', 'first_name', 'last_name', 'staff_code', 'department_id', 'designation', 'photo_url', 'is_active'])]);
        }
        if ($request->boolean('picker')) {
            if ($request->boolean('unregistered_only')) $base->whereDoesntHave('user');
            $data = $request->validate(['search' => 'nullable|string|max:255', 'page' => 'sometimes|integer|min:1']);
            $query = $base->with(['user' => fn ($query) => $query->select('id', 'username', 'staff_id', 'role_id', 'user_auth', 'is_active')->with(['role', 'roles'])])
                ->select(['id', 'title', 'first_name', 'last_name', 'staff_code', 'email', 'designation', 'photo_url', 'is_active', 'directory_source_id'])
                ->when($request->boolean('include_department'), fn ($query) => $query->addSelect('department_id')->with('department'))
                ->where('is_active', true);
            foreach (preg_split('/\s+/', trim($data['search'] ?? ''), -1, PREG_SPLIT_NO_EMPTY) as $term) {
                $query->where(function ($query) use ($term) {
                    $query->where('first_name', 'like', "%{$term}%")
                        ->orWhere('last_name', 'like', "%{$term}%")
                        ->orWhere('staff_code', 'like', "%{$term}%")
                        ->orWhere('email', 'like', "%{$term}%")
                        ->orWhereHas('department', fn ($department) => $department->where('name', 'like', "%{$term}%"));
                });
            }
            $people = $query->orderBy($departmentOrder)->orderBy('last_name')->orderBy('first_name')->orderBy('id')->skip((($data['page'] ?? 1) - 1) * 25)->limit(26)->get();
            return response()->json(['success' => true, 'data' => $people->take(25)->values(), 'has_more' => $people->count() > 25]);
        }

        $query = $base->with([
            'department',
            'user' => fn ($userQuery) => $userQuery
                ->select('id', 'staff_id', 'role_id', 'is_active')
                ->with(['role:id,name', 'roles:id,name']),
        ]);

        if ($request->filled('department_id')) {
            $query->where('department_id', $request->department_id);
        }

        if ($request->filled('staff_type')) {
            $query->where('staff_type', $request->staff_type);
        }

        if ($request->filled('search')) {
            foreach (preg_split('/\s+/', trim($request->search), -1, PREG_SPLIT_NO_EMPTY) as $term) {
                $query->where(function ($q) use ($term) {
                    $like = "%{$term}%";
                    $q->where('first_name', 'like', $like)
                      ->orWhere('last_name', 'like', $like)
                      ->orWhere('staff_code', 'like', $like)
                      ->orWhere('email', 'like', $like)
                      ->orWhere('designation', 'like', $like)
                      ->orWhere('staff_type', 'like', $like)
                      ->orWhereHas('department', fn ($department) => $department->where('name', 'like', $like));
                });
            }
        }

        if ($request->boolean('active_only', true)) {
            $query->where('is_active', true);
        }

        $page = max(1, (int) $request->input('page', 1));
        $people = $query->orderBy(Department::select('name')->whereColumn('departments.id', 'staff.department_id'))
            ->orderBy('last_name')->orderBy('first_name')->skip(($page - 1) * 50)->limit(51)->get();
        $hasMore = $people->count() > 50;
        $staff = $people->take(50);

        $staff->each(function (Staff $member) {
            $member->setAttribute(
                'is_timetable_manager',
                $member->user?->hasRole('Timetable Manager') ?? false
            );
            $member->setAttribute('eligible_roles', $member->user ? \App\Support\RolePolicy::roleIds($member->user) : []);
            $member->unsetRelation('user');
        });

        return response()->json([
            'success' => true,
            'data' => $staff,
            'directory_managed' => $directoryManaged,
            'has_more' => $hasMore,
        ]);
    }

    public function store(Request $request)
    {
        abort_if(config('staff_directory.enabled') && !app()->environment('testing'), 422, 'Add staff members in the staffmed directory.');
        $validated = $request->validate([
            'staff_code'     => 'nullable|string|max:30|unique:staff,staff_code',
            'title'          => 'nullable|string|max:20',
            'first_name'     => 'required|string|max:100',
            'last_name'      => 'required|string|max:100',
            'email'          => 'nullable|email|max:150',
            'department_id'  => 'nullable|exists:departments,id',
            'staff_type'     => 'required|in:permanent,visiting,temporary',
            'is_active'      => 'boolean',
        ]);

        $staff = Staff::create($validated);

        return response()->json([
            'success' => true,
            'message' => 'Staff created successfully',
            'data' => $staff->load('department'),
        ], 201);
    }

    public function show(Staff $staff)
    {
        return response()->json([
            'success' => true,
            'data' => $staff->load('department'),
        ]);
    }

    public function update(Request $request, Staff $staff)
    {
        abort_if($staff->directory_source_id !== null, 422, 'Update this staff member in the staffmed directory.');
        $validated = $request->validate([
            'staff_code'     => 'nullable|string|max:30|unique:staff,staff_code,' . $staff->id,
            'title'          => 'nullable|string|max:20',
            'first_name'     => 'sometimes|string|max:100',
            'last_name'      => 'sometimes|string|max:100',
            'email'          => 'nullable|email|max:150',
            'department_id'  => 'nullable|exists:departments,id',
            'staff_type'     => 'sometimes|in:permanent,visiting,temporary',
            'is_active'      => 'boolean',
        ]);

        $staff->update($validated);

        return response()->json([
            'success' => true,
            'message' => 'Staff updated successfully',
            'data' => $staff->load('department'),
        ]);
    }

    public function destroy(Staff $staff)
    {
        abort_if($staff->directory_source_id !== null, 422, 'Remove this staff member in the staffmed directory.');
        $staff->delete();

        return response()->json([
            'success' => true,
            'message' => 'Staff deleted successfully',
        ]);
    }
}
