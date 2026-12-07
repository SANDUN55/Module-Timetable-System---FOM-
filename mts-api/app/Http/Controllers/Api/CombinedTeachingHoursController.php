<?php
namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\{DegreeProgram, ExternalTeachingSession};
use App\Services\{CombinedTeachingHoursReport, ProgramAccess, TeachingHoursExport, TeachingHoursReport};
use App\Support\RolePolicy;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\{Rule, ValidationException};

class CombinedTeachingHoursController extends Controller
{
    private function filters(Request $request, ?int $id = null): array
    {
        abort_unless(RolePolicy::can($request->user(), 'external-teaching.report') && (app(ProgramAccess::class)->capabilities($request->user())['view'] ?? false), 403);
        $data = $request->validate([
            'from' => 'nullable|date_format:Y-m-d', 'to' => 'nullable|date_format:Y-m-d', 'month' => 'nullable|date_format:Y-m',
            'lecturer_id' => 'nullable|integer|min:1', 'department_id' => 'nullable|integer|min:1', 'degree_program_id' => 'nullable|integer|min:1',
            'program_module_id' => 'nullable|integer|min:1', 'program_batch_id' => 'nullable|integer|min:1', 'activity_type_id' => 'nullable|integer|min:1',
            'academic_year' => 'nullable|string|max:30', 'approval_status' => ['nullable', Rule::in(ExternalTeachingSession::STATUSES)],
            'search' => 'nullable|string|max:150', 'page' => 'sometimes|integer|min:1', 'per_page' => 'sometimes|integer|between:1,100',
            'session_page' => 'sometimes|integer|between:1,1000', 'sort' => 'sometimes|in:name,department,held_minutes,held_classes', 'direction' => 'sometimes|in:asc,desc',
        ]);
        if ($id) $data['lecturer_id'] = $id;
        if (RolePolicy::allows($request->user(), [6])) {
            abort_if(! empty($data['lecturer_id']) && (int) $data['lecturer_id'] !== (int) $request->user()->staff_id, 403);
            $data['lecturer_id'] = $request->user()->staff_id ?: 0;
        }
        if (! empty($data['month'])) {
            $month = CarbonImmutable::createFromFormat('!Y-m', $data['month']);
            $data['from'] = $month->startOfMonth()->format('Y-m-d'); $data['to'] = $month->endOfMonth()->format('Y-m-d');
        }
        if (! empty($data['degree_program_id'])) {
            $program = app(ProgramAccess::class)->programs(DegreeProgram::query(), $request->user())->findOrFail($data['degree_program_id']);
            $data['programme'] = $program->code;
            if ($program->is_mbbs) unset($data['degree_program_id']);
        }
        [$from, $to] = app(TeachingHoursReport::class)->range($data);
        if ($from > $to || CarbonImmutable::parse($from)->diffInYears(CarbonImmutable::parse($to)) > 10) throw ValidationException::withMessages(['to' => 'Select a valid reporting range of ten years or less.']);
        return array_filter($data, fn ($value) => $value !== null && $value !== '');
    }
    public function index(Request $request, CombinedTeachingHoursReport $report, ?int $id = null)
    {
        $data = $report->build($request->user(), $this->filters($request, $id));
        unset($data['all_lecturers']);
        return response()->json(['data' => $data]);
    }
    public function export(Request $request, CombinedTeachingHoursReport $report, TeachingHoursReport $source, TeachingHoursExport $export)
    {
        $filters = $this->filters($request);
        $data = $request->validate(['format' => 'required|in:pdf,xlsx']);
        $path = DB::transaction(fn () => $export->write($report->build($request->user(), $filters, true), $source->sessions($request->user(), $filters), $data['format']));
        return response()->download($path, 'combined-teaching-hours.'.$data['format'], ['Content-Type' => $data['format'] === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Cache-Control' => 'private, no-store'])->deleteFileAfterSend(true);
    }
}
