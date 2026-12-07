<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>{{ $report['title'] }}</title>
    <style>
        @page { margin: 94pt 32pt 50pt; }
        body { margin: 0; font-family: 'DejaVu Sans', sans-serif; font-size: 8.5pt; line-height: 1.2; color: #382b37; }
        table { width: 100%; border-collapse: collapse; table-layout: fixed; }
        .report-kind { margin: 0 0 4pt; font-size: 8pt; font-weight: bold; letter-spacing: 1pt; text-transform: uppercase; color: #93566e; }
        h1 { margin: 0 0 9pt; font-size: 20pt; line-height: 1.2; font-weight: bold; letter-spacing: -.4pt; color: #7a0019; }
        .metadata td { padding: 0 0 4pt; vertical-align: top; font-size: 8pt; }
        .metadata .right { text-align: right; }
        .label { color: #786373; }
        .filters { margin: 4pt 0 12pt; padding: 7pt 10pt; background: #f8f5f7; border-left: 2pt solid #b48a3c; font-size: 8pt; word-wrap: break-word; }
        .filter { margin-right: 10pt; }
        .metrics { margin: 0 0 14pt; }
        .metrics td { width: 33.33%; padding: 7pt 10pt; border: .6pt solid #e9e0e5; background: #fdfafb; vertical-align: top; }
        .metrics .metric-label { display: block; color: #786373; font-size: 7pt; text-transform: uppercase; letter-spacing: .5pt; }
        .metrics strong { display: block; color: #7a0019; font-size: 19pt; line-height: 1.15; margin: 2pt 0 1pt; }
        .metrics small { display: block; font-size: 6.5pt; color: #786373; }
        h2 { margin: 16pt 0 5pt; font-size: 11pt; font-weight: bold; color: #382b37; page-break-after: avoid; }
        .section-note { margin: 0 0 7pt; color: #786373; font-size: 7.5pt; page-break-after: avoid; }
        .data-table { margin-bottom: 10pt; }
        .keep-together { page-break-inside: avoid; }
        .data-table thead { display: table-header-group; }
        .data-table th { padding: 5pt 6pt; border-bottom: 1pt solid #b48a3c; background: #7a0019; color: #fff; font-weight: bold; text-align: left; font-size: 7.5pt; line-height: 1.35; }
        .data-table td { padding: 5pt 6pt; border-bottom: .5pt solid #e9e0e5; vertical-align: top; word-wrap: break-word; }
        .data-table tbody tr:nth-child(even) { background: #faf8f9; }
        .data-table tr { page-break-inside: avoid; }
        .data-table thead tr { page-break-after: avoid; }
        .data-table tr.total { page-break-before: avoid; }
        .data-table .number { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
        .data-table th.number { white-space: normal; word-wrap: break-word; }
        .data-table .index { color: #786373; font-size: 7pt; text-align: center; }
        .data-table .total td { font-weight: bold; color: #7a0019; border-top: 1pt solid #d6bbc5; border-bottom: 1pt solid #d6bbc5; background: #f7eef1; }
        .data-table .secondary { display: block; margin-top: 2pt; color: #786373; font-size: 7.2pt; }
        .data-table .hours { font-size: 10pt; font-weight: bold; color: #7a0019; }
        .data-table .empty { padding: 14pt 10pt; color: #786373; text-align: center; }
        .programme-caption { margin: 8pt 0 4pt; font-size: 8pt; font-weight: bold; color: #786373; page-break-after: avoid; }
        .calculation-note { margin-top: 10pt; padding: 6pt 8pt; border: .5pt solid #e9e0e5; background: #faf8f9; font-size: 7pt; line-height: 1.25; color: #786373; page-break-inside: avoid; }
    </style>
</head>
<body>
@php
    $date = fn ($value) => \Carbon\CarbonImmutable::parse($value)->format('d M Y');
    $generated = \Carbon\CarbonImmutable::parse($report['generated_at'])->setTimezone($report['timezone']);
    $kind = match ($report['report_type'] ?? 'summary') {
        'individual' => 'Individual lecturer report',
        'combined' => 'Combined programme report',
        default => 'Faculty summary report',
    };
    $programmeGroups = array_chunk($report['programme_columns'] ?? [], 4);
@endphp

<p class="report-kind">{{ $kind }}</p>
<h1>{{ $report['title'] }}</h1>
<table class="metadata"><tr>
    <td><span class="label">Reporting period</span><br><strong>{{ $date($report['from']) }} &ndash; {{ $date($report['to']) }}</strong></td>
    <td class="right"><span class="label">Generated</span><br>{{ $generated->format('d M Y, h:i A') }} &middot; {{ $report['timezone'] }}</td>
</tr></table>
<div class="filters"><strong>Applied filters:</strong>
    @forelse($report['applied_filters'] as $label => $value)
        <span class="filter">{{ ucfirst(str_replace('_', ' ', $label)) }}: {{ $value }}</span>
    @empty
        All lecturers and academic records in the reporting period.
    @endforelse
</div>

<table class="metrics"><tr>
    <td><span class="metric-label">Completed teaching hours</span><strong>{{ $hours($report['summary']['held_minutes']) }}</strong><small>{{ number_format($report['summary']['held_minutes']) }} credited minutes</small></td>
    <td><span class="metric-label">Completed sessions</span><strong>{{ number_format($report['completed_classes']) }}</strong><small>Distinct teaching sessions</small></td>
    <td><span class="metric-label">Lecturers</span><strong>{{ number_format(count($report['all_lecturers'])) }}</strong><small>Included in this report</small></td>
</tr></table>

<div class="{{ count($report['all_lecturers']) <= 5 ? 'keep-together' : '' }}">
<h2>Lecturer totals</h2>
<table class="data-table">
    <thead><tr><th style="width:4%">#</th><th style="width:29%">Lecturer</th><th style="width:28%">Department</th><th class="number" style="width:15%">Sessions</th><th class="number" style="width:12%">Minutes</th><th class="number" style="width:12%">Hours</th></tr></thead>
    <tbody>
    @forelse($report['all_lecturers'] as $lecturer)
        <tr><td class="index">{{ $loop->iteration }}</td><td><strong>{{ $lecturer['name'] }}</strong></td><td>{{ $lecturer['department'] }}</td><td class="number">{{ number_format($lecturer['held_classes']) }}</td><td class="number">{{ number_format($lecturer['held_minutes']) }}</td><td class="number">{{ $hours($lecturer['held_minutes']) }}</td></tr>
    @empty
        <tr><td colspan="6" class="empty">No lecturers match the selected filters.</td></tr>
    @endforelse
        <tr class="total"><td colspan="3">Overall total</td><td class="number">{{ number_format($report['completed_classes']) }}</td><td class="number">{{ number_format($report['summary']['held_minutes']) }}</td><td class="number">{{ $hours($report['summary']['held_minutes']) }}</td></tr>
    </tbody>
</table>
</div>

@if($programmeGroups)
    @foreach($programmeGroups as $codes)
        <div class="{{ count($report['all_lecturers']) <= 5 ? 'keep-together' : '' }}">
        <h2>Programme breakdown{{ $loop->first ? '' : ' (continued)' }}</h2>
        @if($loop->first && count($programmeGroups) > 1)<p class="section-note">Completed hours by degree programme. Total hours includes all programmes in this report.</p>@endif
        @if(count($programmeGroups) > 1)<p class="programme-caption">{{ implode(' / ', $codes) }}</p>@endif
        <table class="data-table">
            <thead><tr><th style="width:34%">Lecturer</th>@foreach($codes as $code)<th class="number" style="width:{{ 52 / count($codes) }}%">{{ $code }}<br>hours</th>@endforeach<th class="number" style="width:14%">Total<br>hours</th></tr></thead>
            <tbody>
            @forelse($report['all_lecturers'] as $lecturer)
                <tr><td><strong>{{ $lecturer['name'] }}</strong></td>@foreach($codes as $code)<td class="number">{{ $hours($lecturer['programme_minutes'][$code] ?? 0) }}</td>@endforeach<td class="number">{{ $hours($lecturer['held_minutes']) }}</td></tr>
            @empty
                <tr><td colspan="{{ count($codes) + 2 }}" class="empty">No lecturer allocations match the selected filters.</td></tr>
            @endforelse
                <tr class="total"><td>Overall total</td>@foreach($codes as $code)<td class="number">{{ $hours($report['programme_totals'][$code] ?? 0) }}</td>@endforeach<td class="number">{{ $hours($report['summary']['held_minutes']) }}</td></tr>
            </tbody>
        </table>
        </div>
    @endforeach
@endif

<div class="{{ count($sessions) <= 3 ? 'keep-together' : '' }}">
<h2>Completed teaching sessions</h2>
<p class="section-note">Each row shows one lecturer's teaching credit for a completed session.</p>
<table class="data-table">
    <thead><tr><th style="width:4%">#</th><th style="width:21%">Lecturer / department</th><th style="width:22%">Programme / module</th><th style="width:25%">Class / topic</th><th style="width:17%">Date / time</th><th class="number" style="width:11%">Credited<br>hours</th></tr></thead>
    <tbody>
    @forelse($sessions as $session)
        <tr>
            <td class="index">{{ $loop->iteration }}</td>
            <td><strong>{{ $session['lecturer'] }}</strong><span class="secondary">{{ $session['department'] }}</span></td>
            <td><strong>{{ $session['programme'] }}</strong><br>{{ $session['module'] }}@if($session['batch'] !== null)<span class="secondary">Batch {{ $session['batch'] }}</span>@endif<span class="secondary">{{ match ($session['source'] ?? 'timetable') { 'external' => 'Programme teaching', 'manual' => 'Manual teaching entry', default => 'MBBS timetable' } }}</span></td>
            <td>{{ $session['topic'] }}</td>
            <td><strong>{{ $date($session['date']) }}</strong><span class="secondary">{{ $session['start_time'] }} &ndash; {{ $session['end_time'] }}</span></td>
            <td class="number"><span class="hours">{{ $hours($session['minutes']) }}</span><span class="secondary">{{ number_format($session['minutes']) }} min</span></td>
        </tr>
    @empty
        <tr><td colspan="6" class="empty">No completed teaching sessions match the reporting period and filters.</td></tr>
    @endforelse
    </tbody>
</table>

<div class="calculation-note"><strong>Basis of calculation.</strong> MBBS teaching counts completed sessions unanimously confirmed as held. Other programme teaching counts approved, individually verified lecturer credits. Legacy manual entries retain their recorded Super Admin confirmation. Hours are displayed to two decimal places; totals are calculated from whole minutes.</div>
</div>
</body>
</html>
