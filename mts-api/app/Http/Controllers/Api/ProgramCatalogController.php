<?php
namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\{ActivityType, DegreeProgram, Department, ProgramBatch, ProgramModule, Staff};
use App\Services\ProgramAccess;
use App\Support\{RolePolicy, UserEligibility};
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ProgramCatalogController extends Controller
{
    public function __construct(private ProgramAccess $access) {}
    public function index(Request $request, string $kind)
    {
        $data = $request->validate(['degree_program_id' => 'nullable|integer|min:1', 'search' => 'nullable|string|max:150', 'page' => 'sometimes|integer|min:1', 'per_page' => 'sometimes|integer|between:1,100', 'is_active' => 'sometimes|boolean']);
        [$model, $code, $name] = $this->definition($kind);
        $query = $kind === 'programmes' ? $this->access->programs($model::query(), $request->user())
            : $model::query()->whereIn('degree_program_id', $this->access->programs(DegreeProgram::query(), $request->user())->select('id'));
        if (! empty($data['degree_program_id']) && $kind !== 'programmes') $query->where('degree_program_id', $data['degree_program_id']);
        if (isset($data['is_active'])) $query->where('is_active', $data['is_active']);
        if (! empty($data['search'])) $query->where(fn ($q) => $q->where($code, 'like', '%'.$data['search'].'%')->orWhere($name, 'like', '%'.$data['search'].'%'));
        if ($kind !== 'programmes') $query->with('program');
        return response()->json($query->orderBy($code)->paginate($data['per_page'] ?? 25));
    }
    public function show(Request $request, int $id)
    {
        return response()->json(['data' => $this->access->programs(DegreeProgram::query(), $request->user())->findOrFail($id)]);
    }
    public function save(Request $request)
    {
        $kind = $request->route('kind');
        $id = $request->route('id') ? (int) $request->route('id') : null;
        [$model, $code, $name, $table] = $this->definition($kind);
        $request->merge([$code => strtoupper(trim((string) $request->input($code)))]);
        $item = $id ? $model::findOrFail($id) : new $model();
        $programId = $kind === 'programmes' ? $id : ($id ? $item->degree_program_id : (int) $request->input('degree_program_id'));
        abort_unless($kind === 'programmes' ? RolePolicy::isSuperAdmin($request->user()) : $this->access->catalogEdit($request->user(), (int) $programId), 403);
        $unique = Rule::unique($table, $code)->ignore($id);
        if ($kind !== 'programmes') $unique->where('degree_program_id', $programId);
        $rules = [$code => ['required', 'string', 'max:30', 'regex:/^[A-Za-z0-9][A-Za-z0-9._\/-]*$/', $unique],
            $name => ['required', 'string', 'max:150'], 'is_active' => ['required', 'boolean'], 'description' => ['nullable', 'string', 'max:5000']];
        if ($kind === 'batches') $rules[$name] = ['required', 'string', 'max:30'];
        if ($kind !== 'programmes') $rules['degree_program_id'] = ['required', 'integer', Rule::in([$programId]), Rule::exists('degree_programs', 'id')->where('is_mbbs', false)];
        else $rules['allocation_rule'] = ['sometimes', 'in:shared,full_per_lecturer'];
        $data = $request->validate($rules);
        if ($kind === 'programmes' && ! $item->is_mbbs) $data['allocation_rule'] = 'full_per_lecturer';
        if ($kind === 'programmes' && (($item->is_mbbs && strtoupper($data[$code]) !== $item->code) || (! $item->is_mbbs && strtoupper($data[$code]) === 'MBBS'))) {
            throw \Illuminate\Validation\ValidationException::withMessages(['code' => 'The MBBS identity is reserved for the existing timetable.']);
        }
        $data[$code] = strtoupper(trim($data[$code]));
        if ($kind === 'batches') unset($data['description']);
        $item->fill($data)->save();
        return response()->json(['success' => true, 'message' => 'Programme record saved.', 'data' => $item], $id ? 200 : 201);
    }
    public function options(Request $request)
    {
        $data = $request->validate(['staff_search' => 'nullable|string|max:150', 'staff_page' => 'sometimes|integer|min:1']);
        $programs = $this->access->programs(DegreeProgram::query(), $request->user())->orderBy('code')->get();
        $ids = $programs->pluck('id');
        $caps = $this->access->capabilities($request->user());
        $staff = Staff::with('department:id,name');
        if (! empty($caps['create'])) {
            app(\App\Services\StaffDirectory::class)->refresh();
            UserEligibility::staff($staff, 6);
        }
        else $staff->whereIn('id', \App\Models\ExternalSessionLecturer::whereHas('session', fn ($s) => $this->access->sessions($s, $request->user()))->select('staff_id'));
        foreach (preg_split('/\s+/', trim($data['staff_search'] ?? ''), -1, PREG_SPLIT_NO_EMPTY) as $term) {
            $staff->where(fn ($q) => $q->where('first_name', 'like', "%{$term}%")->orWhere('last_name', 'like', "%{$term}%")->orWhere('designation', 'like', "%{$term}%")->orWhere('staff_code', 'like', "%{$term}%"));
        }
        $people = $staff->orderBy('last_name')->orderBy('id')->skip((($data['staff_page'] ?? 1) - 1) * 50)->limit(51)
            ->get(['id', 'title', 'first_name', 'last_name', 'staff_code', 'department_id', 'designation']);
        return response()->json(['data' => ['programmes' => $programs,
            'modules' => ProgramModule::whereIn('degree_program_id', $ids)->orderBy('module_code')->get(),
            'batches' => ProgramBatch::whereIn('degree_program_id', $ids)->orderBy('batch_code')->get(),
            'activity_types' => ActivityType::where('is_active', true)->orderBy('name')->get(['id', 'name']),
            'lecturers' => $people->take(50)->values(), 'has_more_lecturers' => $people->count() > 50,
            'departments' => Department::whereIn('id', Staff::whereIn('id', \App\Models\ExternalSessionLecturer::whereHas('session', fn ($s) => $this->access->sessions($s, $request->user()))->select('staff_id'))->select('department_id'))->orderBy('name')->get(['id', 'name']),
            'capabilities' => $caps]]);
    }
    private function definition(string $kind): array
    {
        return match ($kind) {
            'programmes' => [DegreeProgram::class, 'code', 'name', 'degree_programs'],
            'modules' => [ProgramModule::class, 'module_code', 'module_name', 'program_modules'],
            'batches' => [ProgramBatch::class, 'batch_code', 'academic_year', 'program_batches'], default => abort(404),
        };
    }
}
