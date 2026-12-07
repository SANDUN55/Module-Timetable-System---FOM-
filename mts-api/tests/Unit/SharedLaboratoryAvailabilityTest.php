<?php

namespace Tests\Unit;

use App\Models\Laboratory;
use App\Services\LaboratoryAvailability;
use Mockery;
use PHPUnit\Framework\TestCase;

class SharedLaboratoryAvailabilityTest extends TestCase
{
    protected function tearDown(): void
    {
        Mockery::close();
        parent::tearDown();
    }

    public function test_availability_excludes_labs_reserved_in_the_existing_shared_table(): void
    {
        $query = Mockery::mock();
        $query->shouldReceive('where')->once()->with('res_date', '2026-11-06')->andReturnSelf();
        $query->shouldReceive('where')->once()->with('st_tm', '<', '10:00:00')->andReturnSelf();
        $query->shouldReceive('where')->once()->with('en_time', '>', '09:00:00')->andReturnSelf();
        $query->shouldReceive('pluck')->once()->with('lab_code')->andReturn(collect([12]));
        $service = Mockery::mock(LaboratoryAvailability::class)->makePartial();
        $service->shouldReceive('legacy')->once()->with('own-class')->andReturn($query);
        $busy = (new Laboratory)->forceFill(['lab_code' => 12]);
        $free = (new Laboratory)->forceFill(['lab_code' => 13]);
        $service->shouldReceive('laboratories')->once()->andReturn(collect([$busy, $free]));
        $service->shouldReceive('allows')->andReturnTrue();
        $result = $service->available(['reservation_date' => '2026-11-06', 'start_time' => '09:00:00', 'end_time' => '10:00:00'], 'own-class');
        $this->assertCount(1, $result);
        $this->assertSame($free->catalogue(), $result[0]);
    }

    public function test_save_conflict_check_uses_shared_reservations_and_excludes_own_reference(): void
    {
        $query = Mockery::mock();
        foreach ([['lab_code', 12], ['res_date', '2026-11-06'], ['st_tm', '<', '10:00:00'], ['en_time', '>', '09:00:00']] as $arguments) {
            $query->shouldReceive('where')->once()->with(...$arguments)->andReturnSelf();
        }
        $query->shouldReceive('exists')->once()->andReturnTrue();
        $service = Mockery::mock(LaboratoryAvailability::class)->makePartial();
        $service->shouldReceive('legacy')->once()->with('own-class')->andReturn($query);
        $this->assertTrue($service->conflicts(12, ['reservation_date' => '2026-11-06', 'start_time' => '09:00:00', 'end_time' => '10:00:00'], 'own-class', true));
    }
}

