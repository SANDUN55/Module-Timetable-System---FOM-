<?php
namespace Tests\Unit;
use App\Support\StaffPhoto;
use PHPUnit\Framework\TestCase;

class StaffPhotoTest extends TestCase
{
    public function test_drive_links_are_converted_and_missing_images_stay_null(): void
    {
        $expected = 'https://drive.google.com/thumbnail?id=abc_123-Z&sz=w400';
        $this->assertSame($expected, StaffPhoto::url('https://drive.google.com/file/d/abc_123-Z/view?usp=sharing'));
        $this->assertSame($expected, StaffPhoto::url('https://drive.google.com/thumbnail?sz=w2000&id=abc_123-Z'));
        $this->assertSame('https://example.com/photo.jpg', StaffPhoto::url('https://example.com/photo.jpg'));
        foreach ([null, '', 'photo.jpg', 'javascript:alert(1)', 'https://drive.google.com/file/d/', 'https://drive.google.com/open?id[]=bad'] as $value) $this->assertNull(StaffPhoto::url($value));
    }
}
