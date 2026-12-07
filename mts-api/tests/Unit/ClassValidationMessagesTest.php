<?php

namespace Tests\Unit;

use App\Support\ClassValidationRules;
use Illuminate\Support\Facades\Validator;
use Tests\TestCase;

class ClassValidationMessagesTest extends TestCase
{
    public function test_duplicate_lecturers_identify_the_visible_group_numbers(): void
    {
        $validator = Validator::make(['groups' => [
            ['staff_ids' => [11]], ['staff_ids' => [22]], ['staff_ids' => [22]],
        ]], ['groups.*.staff_ids.*' => ['distinct']], ClassValidationRules::createMessages([['staff_ids' => [11]], ['staff_ids' => [22]], ['staff_ids' => [22]]]));

        $this->assertTrue($validator->fails());
        $this->assertSame('Groups 2 and 3: Choose different lecturers.', $validator->errors()->first('groups.1.staff_ids.0'));
        $this->assertSame('Groups 2 and 3: Choose different lecturers.', $validator->errors()->first('groups.2.staff_ids.0'));
        $this->assertFalse($validator->errors()->has('groups.0.staff_ids.0'));
    }
}
