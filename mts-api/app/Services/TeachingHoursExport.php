<?php

namespace App\Services;

use Dompdf\{Dompdf, Options as PdfOptions};
use OpenSpout\Common\Entity\{Cell, Row};
use OpenSpout\Common\Entity\Cell\StringCell;
use OpenSpout\Common\Entity\Style\Style;
use OpenSpout\Writer\XLSX\{Options, Writer};
use Illuminate\Support\Facades\File;
use Illuminate\Validation\ValidationException;

class TeachingHoursExport
{
    public function write(array $report, \Generator $sessions, string $format): string
    {
        $directory = storage_path('app/private/teaching-reports');
        File::ensureDirectoryExists($directory);
        $path = tempnam($directory, 'hours-');
        try {
            if ($format === 'xlsx') $this->xlsx($path, $report, $sessions);
            else $this->pdf($path, $report, $sessions);
            return $path;
        } catch (\Throwable $e) {
            @unlink($path);
            throw $e;
        }
    }

    private function moduleLabel(array $session): string
    {
        $phase = $session['phase']['name'] ?? $session['phase']['code'] ?? null;

        return $phase ? $session['module'].' · '.$phase : $session['module'];
    }

    private function xlsx(string $path, array $report, \Generator $sessions): void
    {
        $options = new Options();
        $options->setTempFolder(dirname($path));
        $options->setColumnWidthForRange(24, 1, 12);
        $writer = new Writer($options);
        $writer->openToFile($path);
        $bold = (new Style())->setFontBold()->setBackgroundColor('DBEAFE');
        try {
            $writer->getCurrentSheet()->setName('Teaching hours summary');
            foreach ($this->metadata($report) as $row) $writer->addRow($this->row($row));
            $writer->addRow($this->row(['Lecturer', 'Department', 'Completed classes', 'Teaching minutes', 'Teaching hours'], $bold));
            foreach ($report['all_lecturers'] as $lecturer) {
                $writer->addRow($this->row([$lecturer['name'], $lecturer['department'], $lecturer['held_classes'], $lecturer['held_minutes'], self::hours($lecturer['held_minutes'])]));
            }
            $writer->addRow($this->row(['Overall total', '', $report['completed_classes'], $report['summary']['held_minutes'], self::hours($report['summary']['held_minutes'])], $bold));
            if (! empty($report['programme_columns'])) {
                $writer->addNewSheetAndMakeItCurrent()->setName('Programme breakdown');
                $writer->addRow($this->row(['Lecturer', 'Department', ...array_map(fn ($code) => $code.' hours', $report['programme_columns']), 'Total minutes', 'Total hours'], $bold));
                foreach ($report['all_lecturers'] as $lecturer) $writer->addRow($this->row([$lecturer['name'], $lecturer['department'],
                    ...array_map(fn ($code) => self::hours($lecturer['programme_minutes'][$code] ?? 0), $report['programme_columns']), $lecturer['held_minutes'], self::hours($lecturer['held_minutes'])]));
                $writer->addRow($this->row(['Overall total', '', ...array_map(fn ($code) => self::hours($report['programme_totals'][$code] ?? 0), $report['programme_columns']), $report['summary']['held_minutes'], self::hours($report['summary']['held_minutes'])], $bold));
            }
            $writer->addNewSheetAndMakeItCurrent()->setName('Completed sessions');
            $writer->addRow($this->row(['Lecturer', 'Department', 'Programme', 'Module', 'Batch', 'Class/topic', 'Class date', 'Start time', 'End time', 'Teaching minutes', 'Teaching hours', 'Source'], $bold));
            foreach ($sessions as $session) {
                if ($session['state'] !== 'held') continue;
                $writer->addRow($this->row([$session['lecturer'], $session['department'], $session['programme'], $this->moduleLabel($session),
                    $session['batch'] === null ? '' : 'Batch '.$session['batch'], $session['topic'] ?? '', $session['date'],
                    $session['start_time'], $session['end_time'], $session['minutes'], self::hours($session['minutes']), $session['source']]));
            }
        } finally {
            $writer->close();
        }
    }

    private function pdf(string $path, array $report, \Generator $sessions): void
    {
        $completed = [];
        foreach ($sessions as $session) {
            if ($session['state'] !== 'held') continue;
            $session['module'] = $this->moduleLabel($session);
            $completed[] = $session;
            if (count($completed) > 2000) throw ValidationException::withMessages(['format' => 'For more than 2,000 completed sessions, use Excel or select a shorter reporting period.']);
        }
        if (count($report['all_lecturers']) > 2000) throw ValidationException::withMessages(['format' => 'For more than 2,000 lecturers, use Excel or narrow the filters.']);
        $options = new PdfOptions();
        $options->setIsRemoteEnabled(false);
        $options->setIsPhpEnabled(false);
        $options->setIsJavascriptEnabled(false);
        $options->setTempDir(dirname($path));
        $options->setFontCache(dirname($path));
        $options->setDefaultFont('DejaVu Sans');
        $pdf = new Dompdf($options);
        $pdf->loadHtml(view('reports.teaching-hours', ['report' => $report, 'sessions' => $completed, 'hours' => self::hours(...)])->render());
        $pdf->setPaper('A4', 'landscape');
        $pdf->addInfo('Title', $report['title']);
        $pdf->addInfo('Author', config('timetable.university_name').' - '.$report['faculty_name']);
        $pdf->addInfo('Subject', 'Teaching hours report: '.$report['from'].' to '.$report['to']);
        $pdf->render();
        $university = config('timetable.university_name');
        $faculty = $report['faculty_name'];
        $pdf->getCanvas()->page_script(function (int $page, int $pages, $canvas, $fonts) use ($university, $faculty) {
            $font = $fonts->getFont('DejaVu Sans');
            $bold = $fonts->getFont('DejaVu Sans', 'bold');
            $width = $canvas->get_width();
            $height = $canvas->get_height();
            $canvas->image(resource_path('images/faculty-crest.jpg'), 32, 20, 43, 43);
            $canvas->text(86, 23, $university, $bold, 12, [.48, 0, .10]);
            $canvas->text(86, 43, $faculty, $font, 9, [.41, .33, .37]);
            $system = 'Module Timetable System';
            $subtitle = 'Teaching hours & academic reporting';
            $canvas->text($width - 32 - $fonts->getTextWidth($system, $bold, 9), 26, $system, $bold, 9, [.22, .17, .22]);
            $canvas->text($width - 32 - $fonts->getTextWidth($subtitle, $font, 8), 43, $subtitle, $font, 8, [.47, .39, .45]);
            $canvas->line(32, 70, $width - 32, 70, [.70, .54, .24], .6);
            $canvas->line(32, 80, $width - 32, 80, [.48, 0, .10], 1.5);
            $canvas->line(32, $height - 39, $width - 32, $height - 39, [.86, .83, .85], .5);
            $canvas->text(32, $height - 29, 'Module Timetable System | Teaching hours', $font, 7.5, [.43, .38, .42]);
            $label = 'Page '.$page.' of '.$pages;
            $canvas->text($width - 32 - $fonts->getTextWidth($label, $font, 7.5), $height - 29, $label, $font, 7.5, [.43, .38, .42]);
        });
        file_put_contents($path, $pdf->output());
    }

    private function metadata(array $report): array
    {
        return [[$report['faculty_name']], [$report['title']], ['Generated', $report['generated_at']],
            ['Reporting period', $report['from'].' to '.$report['to']], ['Timezone', $report['timezone']],
            ['Applied filters', $report['applied_filters'] ? collect($report['applied_filters'])->map(fn ($value, $key) => $key.': '.$value)->implode('; ') : 'All lecturers and academic records'],
            ['Calculation', 'MBBS: existing completed and unanimously confirmed held rule. Programme teaching: approved and individually verified allocations only. Legacy manual sessions retain their explicit Super Admin confirmation. Totals use integer minutes.'],
            []];
    }

    /** Explicit strings prevent untrusted topics/names becoming spreadsheet formulas. */
    private function row(array $values, ?Style $style = null): Row
    {
        return new Row(array_map(fn ($value) => is_string($value) ? new StringCell($value, null) : Cell::fromValue($value), $values), $style);
    }

    public static function hours(int $minutes): string
    {
        $hundredths = intdiv($minutes * 100 + 30, 60);
        return intdiv($hundredths, 100).'.'.str_pad((string) ($hundredths % 100), 2, '0', STR_PAD_LEFT);
    }
}
