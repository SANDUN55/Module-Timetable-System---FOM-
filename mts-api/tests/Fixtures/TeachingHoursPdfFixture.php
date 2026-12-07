<?php

namespace Tests\Fixtures;

/** Synthetic report data; no operational teaching records are read. */
final class TeachingHoursPdfFixture
{
    public static function make(string $type = 'combined', int $rows = 2, int $programmes = 2): array
    {
        $codes = array_slice(['MBBS', 'DDES', 'BSc-Health', 'MSc-Rehab', 'PGDip-Clinical', 'BSc-Nursing', 'MSc-Research', 'PGCert-Teaching'], 0, $programmes);
        $lecturers = [
            ['id' => 1, 'name' => 'Dr. Amina Perera', 'department' => 'Augmentative and Alternative Communication', 'held_classes' => 0, 'held_minutes' => 0, 'programme_minutes' => []],
            ['id' => 2, 'name' => 'Dr. Bimal Silva', 'department' => 'Anatomy', 'held_classes' => 0, 'held_minutes' => 0, 'programme_minutes' => []],
        ];
        if ($type === 'individual') $lecturers = array_slice($lecturers, 0, 1);
        $totals = array_fill_keys($codes, 0);
        $sessions = [];
        for ($i = 0; $i < $rows; $i++) {
            $person = $i % count($lecturers);
            $code = $codes[$i % count($codes)];
            $lecturers[$person]['held_classes']++;
            $lecturers[$person]['held_minutes'] += 90;
            $lecturers[$person]['programme_minutes'][$code] = ($lecturers[$person]['programme_minutes'][$code] ?? 0) + 90;
            $totals[$code] += 90;
            $sessions[] = ['id' => $i + 1, 'lecturer_id' => $person + 1, 'lecturer' => $lecturers[$person]['name'], 'department' => $lecturers[$person]['department'],
                'programme' => $code, 'module' => $i % 2 ? 'Applied clinical anatomy' : 'Clinical communication and inclusive care', 'batch' => '2026/2027',
                'topic' => $i % 2 ? 'Applied anatomy for clinical practice' : 'Clinical assessment and augmentative communication planning for multidisciplinary rehabilitation',
                'date' => sprintf('2026-11-%02d', 1 + $i % 24), 'start_time' => '09:00', 'end_time' => '10:30', 'minutes' => 90,
                'source' => $code === 'MBBS' ? 'timetable' : 'external', 'state' => 'held'];
        }
        return [[
            'title' => match ($type) { 'individual' => 'Individual Lecturer Detailed Report', 'combined' => 'Combined MBBS and Programme Teaching Hours', default => 'Faculty Teaching Hours Summary' },
            'report_type' => $type, 'faculty_name' => 'Faculty of Medicine', 'generated_at' => '2026-11-10T15:30:00+05:30',
            'from' => '2026-11-01', 'to' => '2026-11-30', 'timezone' => 'Asia/Colombo',
            'applied_filters' => $type === 'individual' ? ['lecturer' => $lecturers[0]['name']] : [],
            'summary' => ['held_minutes' => $rows * 90], 'completed_classes' => $rows, 'all_lecturers' => $rows ? $lecturers : [],
            'programme_columns' => $type === 'combined' ? $codes : [], 'programme_totals' => $totals,
        ], $sessions];
    }
}
