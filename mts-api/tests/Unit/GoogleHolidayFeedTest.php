<?php

namespace Tests\Unit;

use App\Services\GoogleHolidayFeed;
use PHPUnit\Framework\TestCase;

class GoogleHolidayFeedTest extends TestCase
{
    public function test_folded_and_escaped_text_and_exclusive_end_dates(): void
    {
        $body = "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:multiday\r\nDTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270102\r\nSUMMARY:New Year\\,\r\n holiday\r\nDESCRIPTION:Line one\\nLine two\\; notes\\\\end\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";
        $rows = (new GoogleHolidayFeed)->parse($body, [2026, 2027]);
        $this->assertSame(['2026-12-31', '2027-01-01'], array_column($rows, 'holiday_date'));
        $this->assertSame('New Year,holiday', $rows[0]['title']);
        $this->assertSame("Line one\nLine two; notes\\end", $rows[0]['description']);
    }

    public function test_unsupported_recurring_feed_fails_instead_of_importing_incorrect_dates(): void
    {
        $this->expectException(\RuntimeException::class);
        (new GoogleHolidayFeed)->parse("BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:repeat\nDTSTART;VALUE=DATE:20260101\nSUMMARY:Repeat\nRRULE:FREQ=YEARLY\nEND:VEVENT\nEND:VCALENDAR", [2026]);
    }

    public function test_invalid_dates_fail_instead_of_being_normalized_into_a_different_month(): void
    {
        $this->expectException(\RuntimeException::class);
        (new GoogleHolidayFeed)->parse("BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:bad\nDTSTART;VALUE=DATE:20260230\nSUMMARY:Invalid\nEND:VEVENT\nEND:VCALENDAR", [2026]);
    }
}
