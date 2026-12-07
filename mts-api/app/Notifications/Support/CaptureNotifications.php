<?php

namespace App\Notifications\Support;

use App\Notifications\Services\NotificationSettingsService;
use App\Notifications\Services\WorkflowNotifications;
use App\Notifications\Services\WorkflowSnapshot;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class CaptureNotifications
{
    public function handle(Request $request, Closure $next)
    {
        if ($request->isMethodSafe() || ! app(NotificationSettingsService::class)->installed()) {
            return $next($request);
        }
        $level = DB::transactionLevel();
        // This outer transaction includes the existing lab coordinator's nested transaction.
        // Both reservation finalization and notification dispatch wait for the real commit.
        DB::beginTransaction();
        try {
            $snapshots = app(WorkflowSnapshot::class);
            $context = $snapshots->context($request);
            if (! $context) {
                DB::rollBack();

                return $next($request);
            }
            $before = $this->read($context, $context['ids'], $request);
            $response = $next($request);
            if ($response->getStatusCode() >= 400) {
                DB::rollBack();

                return $response;
            }
            $ids = $context['ids'];
            if ($context['method'] === 'store' && $context['kind'] !== 'confirmation') {
                $data = $response instanceof JsonResponse ? $response->getData(true)['data'] ?? [] : [];
                $ids = isset($data['id']) ? [$data['id']] : array_column(is_array($data) ? $data : [], 'id');
            }
            $after = $this->read($context, $ids, $request);
            try {
                DB::transaction(fn () => app(WorkflowNotifications::class)->changed($context, $before, $after, $request));
            } catch (\Throwable $e) {
                Log::error('MTS notification capture failed; timetable action preserved.', ['exception_type' => get_class($e)]);
            }
            DB::commit();

            return $response;
        } catch (\Throwable $e) {
            if (DB::transactionLevel() > $level) {
                DB::rollBack($level);
            }
            throw $e;
        }
    }

    private function read(array $context, array $ids, Request $request): array
    {
        $service = app(WorkflowSnapshot::class);
        $result = [];
        foreach (array_unique($ids) as $id) {
            $snapshot = $context['kind'] === 'module' ? $service->module((int) $id) : $service->classRecord((int) $id);
            if ($snapshot) {
                if ($context['kind'] === 'confirmation') {
                    $snapshot['report'] = $service->report((int) $id, $request->user()->id);
                }
                $result[$id] = $snapshot;
            }
        }

        return $result;
    }
}
