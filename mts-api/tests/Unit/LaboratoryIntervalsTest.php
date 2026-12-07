<?php

namespace Tests\Unit;

use App\Services\LaboratoryAvailability;
use PHPUnit\Framework\TestCase;

class LaboratoryIntervalsTest extends TestCase
{
    public function test_intervals_clip_overnight_edges_and_ignore_invalid_sessions(): void
    {
        $service = new LaboratoryAvailability;
        $bookings = [
            ['start_time' => '06:00:00', 'end_time' => '08:00:00'],
            ['start_time' => '08:00:00', 'end_time' => '09:00:00'],
            ['start_time' => '08:30:00', 'end_time' => '10:00:00'],
            ['start_time' => '16:00:00', 'end_time' => '18:00:00'],
            ['start_time' => '12:00:00', 'end_time' => '11:00:00'],
            ['start_time' => '13:00:00', 'end_time' => '13:00:00'],
        ];
        $this->assertSame([
            ['start_time' => '07:00:00', 'end_time' => '10:00:00', 'available' => false],
            ['start_time' => '10:00:00', 'end_time' => '16:00:00', 'available' => true],
            ['start_time' => '16:00:00', 'end_time' => '16:15:00', 'available' => false],
        ], $service->intervals($bookings, '07:00:00', '16:15:00'));
        $this->assertSame([], $service->intervals([], '18:00:00', '07:00:00'));
        $this->assertSame([['start_time' => '07:00:00', 'end_time' => '16:15:00', 'available' => true]],
            $service->intervals([], '07:00:00', '16:15:00'));
    }
}
