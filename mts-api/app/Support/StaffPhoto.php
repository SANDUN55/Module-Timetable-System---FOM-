<?php
namespace App\Support;

class StaffPhoto
{
    public static function url(?string $image): ?string
    {
        $image = trim($image ?? '');
        if (!filter_var($image, FILTER_VALIDATE_URL)) return null;
        $parts = parse_url($image);
        if (($parts['scheme'] ?? '') !== 'https') return null;
        if (strtolower($parts['host'] ?? '') === 'drive.google.com') {
            parse_str($parts['query'] ?? '', $query);
            $id = $query['id'] ?? null;
            if (!$id && preg_match('~/file/d/([A-Za-z0-9_-]+)~', $parts['path'] ?? '', $matches)) $id = $matches[1];
            if (!is_string($id) || !preg_match('/^[A-Za-z0-9_-]+$/', $id)) return null;
            return 'https://drive.google.com/thumbnail?id=' . $id . '&sz=w400';
        }
        return $image;
    }
}
