<?php

namespace App\Services;

use App\Models\ClassRescheduleRequest;
use Carbon\CarbonImmutable;

class RescheduleRequestCleanup
{
    public function expirePassedRequests(): int
    {
        $now = CarbonImmutable::now(config('timetable.timezone'));
        $expired = 0;
        ClassRescheduleRequest::where('status', 'pending')->orderBy('id')->chunkById(200, function ($requests) use ($now, &$expired) {
            foreach ($requests as $request) {
                foreach (['original' => 'The original class has started.', 'proposed' => 'The proposed time has passed.'] as $field => $reason) {
                    $slot = $request->{$field};
                    if (empty($slot['class_date']) || empty($slot['start_time'])) continue;
                    $start = CarbonImmutable::parse($slot['class_date'].' '.$slot['start_time'], config('timetable.timezone'));
                    if ($start->gt($now)) continue;
                    // Conditional update preserves decisions made by a concurrent reviewer.
                    $expired += ClassRescheduleRequest::whereKey($request->id)->where('status', 'pending')
                        ->update(['status' => 'expired', 'review_note' => $reason, 'updated_at' => $now]);
                    break;
                }
            }
        });
        return $expired;
    }
}
