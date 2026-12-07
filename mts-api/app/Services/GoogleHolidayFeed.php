<?php

namespace App\Services;

use Carbon\CarbonImmutable;
use RuntimeException;

/** Reads Google's expanded all-day holiday feed; unsupported recurrence fails safely. */
class GoogleHolidayFeed
{
    public function parse(string $body, array $years): array
    {
        $body = preg_replace('/\r?\n[ \t]/', '', trim($body));
        $lines = preg_split('/\r\n|\n|\r/', $body);
        if (($lines[0] ?? '') !== 'BEGIN:VCALENDAR' || end($lines) !== 'END:VCALENDAR') {
            throw new RuntimeException('Google returned an invalid or incomplete holiday calendar.');
        }
        $event = null;
        $events = [];
        $found = false;
        foreach ($lines as $line) {
            if ($line === 'BEGIN:VEVENT') {
                if ($event !== null) throw new RuntimeException('Invalid nested holiday event.');
                $event = [];
                $found = true;
            } elseif ($line === 'END:VEVENT') {
                if ($event === null) throw new RuntimeException('Invalid holiday event.');
                foreach ($this->dates($event, $years) as $holiday) {
                    $events[$holiday['google_event_id'].'|'.$holiday['holiday_date']] = $holiday;
                }
                $event = null;
            } elseif ($event !== null && str_contains($line, ':')) {
                [$property, $value] = explode(':', $line, 2);
                $name = strtoupper(explode(';', $property, 2)[0]);
                if (in_array($name, ['RRULE', 'RDATE', 'EXDATE', 'RECURRENCE-ID'], true)) {
                    throw new RuntimeException('Google holiday feed contains unsupported recurring events. Existing holidays were preserved.');
                }
                $event[$name] = $value;
            }
        }
        if (!$found || $event !== null) throw new RuntimeException('Google returned an empty or incomplete holiday calendar.');
        return array_values($events);
    }

    private function dates(array $event, array $years): array
    {
        if (($event['STATUS'] ?? '') === 'CANCELLED') return [];
        $start = $this->date($event['DTSTART'] ?? '');
        $end = isset($event['DTEND']) ? $this->date($event['DTEND']) : $start->addDay();
        if ($end->lessThanOrEqualTo($start) || $start->diffInDays($end) > 31) {
            throw new RuntimeException('Google returned an invalid holiday date range.');
        }
        $id = $this->text($event['UID'] ?? '');
        $title = trim($this->text($event['SUMMARY'] ?? ''));
        if ($id === '' || mb_strlen($id) > 191 || $title === '') {
            throw new RuntimeException('Google returned a holiday without a valid identity or title.');
        }
        $rows = [];
        for ($day = $start; $day->lessThan($end); $day = $day->addDay()) {
            if (!in_array($day->year, $years, true)) continue;
            $rows[] = ['google_event_id' => $id, 'title' => mb_substr($title, 0, 150),
                'holiday_date' => $day->toDateString(), 'type' => 'public',
                'description' => mb_substr($this->text($event['DESCRIPTION'] ?? ''), 0, 10000) ?: null];
        }
        return $rows;
    }

    private function date(string $value): CarbonImmutable
    {
        if (!preg_match('/^\d{8}$/D', $value)) throw new RuntimeException('Expected an all-day Google holiday date.');
        $date = CarbonImmutable::createFromFormat('!Ymd', $value, 'UTC');
        if (!$date || $date->format('Ymd') !== $value) throw new RuntimeException('Invalid Google holiday date.');
        return $date;
    }

    private function text(string $value): string
    {
        return preg_replace_callback('/\\\\([nN,;\\\\])/', fn ($match) => in_array($match[1], ['n', 'N'], true) ? "\n" : $match[1], $value);
    }
}
