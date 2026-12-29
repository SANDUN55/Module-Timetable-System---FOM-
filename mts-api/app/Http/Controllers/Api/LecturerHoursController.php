<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\{TeachingHoursExport, TeachingHoursReport};
use App\Support\RolePolicy;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class LecturerHoursController extends Controller
{
    public function index(Request $request, TeachingHoursReport $report)
    {
        $data = $this->filters($request);
        $result = $report->build($request->user(), $data);
        unset($result['all_lecturers']);
        if (($data['view'] ?? '') === 'overview') {
            return response()->json(['data' => array_intersect_key($result, array_flip(['period', 'summary', 'months']))]);
        }
        return response()->json(['data' => $result]);
    }

    public function options(Request $request, TeachingHoursReport $report)
    {
        $fresh = app(\App\Services\StaffDirectory::class)->refresh();
        return response()->json(['data' => $report->options($request->user()), 'directory_stale' => !$fresh]);
    }

    public function export(Request $request, TeachingHoursReport $report, TeachingHoursExport $export)
    {
        abort_unless(RolePolicy::can($request->user(), 'lecturer-hours.export'), 403);
        $filters = $this->filters($request);
        $data = $request->validate(['format' => ['required', 'in:pdf,xlsx'], 'report' => ['required', 'in:summary,individual']]);
        if ($data['report'] === 'individual' && empty($filters['lecturer_id'])) {
            throw ValidationException::withMessages(['lecturer_id' => 'Select a lecturer for an individual report.']);
        }
        $path = DB::transaction(function () use ($request, $report, $export, $filters, $data) {
            $result = $report->build($request->user(), $filters, true);
            $result['title'] = $data['report'] === 'individual' ? 'Individual Lecturer Detailed Report' : 'Faculty Teaching Hours Summary';
            $result['report_type'] = $data['report'];
            return $export->write($result, $report->sessions($request->user(), $filters), $data['format']);
        });
        return response()->download($path, 'teaching-hours-'.$data['report'].'.'.$data['format'], [
            'Content-Type' => $data['format'] === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff',
        ])->deleteFileAfterSend(true);
    }

    private function filters(Request $request): array
    {
        $data = $request->validate([
            'period' => ['sometimes', 'in:month,quarter,year'], 'lecturer_id' => ['nullable', 'integer', 'min:1'],
            'department_id' => ['nullable', 'integer', 'min:1'], 'batch_id' => ['nullable', 'integer', 'min:1'],
            'phase_id' => ['nullable', 'integer', 'min:1'], 'strand_id' => ['nullable', 'integer', 'min:1'],
            'module_id' => ['nullable', 'integer', 'min:1'], 'academic_year' => ['nullable', 'string', 'max:30'],
            'from' => ['nullable', 'date_format:Y-m-d'], 'to' => ['nullable', 'date_format:Y-m-d'],
            'programme' => ['nullable', 'string', 'max:100'], 'search' => ['nullable', 'string', 'max:150'],
            'sort' => ['sometimes', 'in:name,department,held_minutes,held_classes'], 'direction' => ['sometimes', 'in:asc,desc'],
            'page' => ['sometimes', 'integer', 'min:1'], 'per_page' => ['sometimes', 'integer', 'between:1,100'],
            'session_page' => ['sometimes', 'integer', 'between:1,1000'], 'view' => ['sometimes', 'in:overview,report,faculty'],
        ]);
        [$from, $to] = app(TeachingHoursReport::class)->range($data);
        if ($from > $to) throw ValidationException::withMessages(['to' => 'The end date must be on or after the start date.']);
        if (\Carbon\CarbonImmutable::parse($from)->diffInYears(\Carbon\CarbonImmutable::parse($to)) > 10) {
            throw ValidationException::withMessages(['to' => 'Select a reporting period of ten years or less.']);
        }
        return $data;
    }
}
