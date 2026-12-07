<?php

namespace Tests\Feature;

use App\Services\TeachingHoursExport;
use Illuminate\Validation\ValidationException;
use Tests\Fixtures\TeachingHoursPdfFixture;
use Tests\TestCase;

class TeachingHoursPdfTest extends TestCase
{
    public function test_all_report_types_produce_branded_landscape_pdfs_with_metadata(): void
    {
        foreach (['summary', 'individual', 'combined'] as $type) {
            [$report, $sessions] = TeachingHoursPdfFixture::make($type);
            $path = app(TeachingHoursExport::class)->write($report, (function () use ($sessions) { yield from $sessions; })(), 'pdf');
            try {
                $pdf = file_get_contents($path);
                $this->assertStringStartsWith('%PDF-', $pdf);
                $this->assertTrue(str_contains($pdf, mb_convert_encoding($report['title'], 'UTF-16BE', 'UTF-8')), 'The PDF metadata must contain the report title.');
                $this->assertTrue(str_contains($pdf, mb_convert_encoding('University of Kelaniya', 'UTF-16BE', 'UTF-8')), 'The PDF author must identify the university.');
                $this->assertStringContainsString('/Subtype /Image', $pdf);
                $this->assertMatchesRegularExpression('/\/MediaBox\s*\[\s*0(?:\.0+)?\s+0(?:\.0+)?\s+841\.8\d*\s+595\.2\d*\s*\]/', $pdf);
            } finally { @unlink($path); }
        }
    }

    public function test_long_reports_paginate_and_wide_programme_breakdowns_keep_every_total(): void
    {
        [$report, $sessions] = TeachingHoursPdfFixture::make('combined', 60, 8);
        $report['all_lecturers'][0]['name'] = 'Dr. '.str_repeat('Long lecturer name ', 5);
        $sessions[0]['topic'] = '<script>alert("unsafe")</script> & '.str_repeat('Long clinical topic ', 10);
        $html = view('reports.teaching-hours', ['report' => $report, 'sessions' => $sessions, 'hours' => TeachingHoursExport::hours(...), 'crest' => ''])->render();
        $this->assertStringContainsString('&lt;script&gt;', $html);
        $this->assertStringNotContainsString('<script>', $html);
        foreach ($report['programme_columns'] as $code) $this->assertStringContainsString($code, $html);
        $this->assertStringContainsString('90.00', $html);
        $path = app(TeachingHoursExport::class)->write($report, (function () use ($sessions) { yield from $sessions; })(), 'pdf');
        try {
            $this->assertGreaterThan(2, preg_match_all('/\/Type\s*\/Page\b/', file_get_contents($path)));
        } finally { @unlink($path); }
    }

    public function test_empty_reports_render_clear_empty_states(): void
    {
        [$report, $sessions] = TeachingHoursPdfFixture::make('combined', 0);
        $html = view('reports.teaching-hours', ['report' => $report, 'sessions' => $sessions, 'hours' => TeachingHoursExport::hours(...), 'crest' => ''])->render();
        $this->assertStringContainsString('No lecturers match', $html);
        $this->assertStringContainsString('No completed teaching sessions match', $html);
        $path = app(TeachingHoursExport::class)->write($report, (function () { yield from []; })(), 'pdf');
        try { $this->assertStringStartsWith('%PDF-', file_get_contents($path)); }
        finally { @unlink($path); }
    }

    public function test_pdf_session_limit_is_preserved(): void
    {
        [$report, $sessions] = TeachingHoursPdfFixture::make('combined', 2001);
        $this->expectException(ValidationException::class);
        app(TeachingHoursExport::class)->write($report, (function () use ($sessions) { yield from $sessions; })(), 'pdf');
    }
}
