<?php

namespace App\Providers;

use Illuminate\Support\ServiceProvider;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->register(\App\Notifications\NotificationServiceProvider::class);
        $this->app->scoped(\App\Services\LabBookingCoordinator::class);
        $this->app->scoped(\App\Services\LegacyLabReservations::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        \App\Models\ClassModel::observe(\App\Observers\LabClassObserver::class);
        \App\Models\BatchModule::deleting(function ($module) {
            app(\App\Services\LabBookingCoordinator::class)->cascade($module->classes()->withTrashed());
        });
        \App\Models\Batch::deleting(function ($batch) {
            app(\App\Services\LabBookingCoordinator::class)->cascade(\App\Models\ClassModel::withTrashed()
                ->whereHas('batchModule', fn ($query) => $query->where('batch_id', $batch->id)));
        });
        \App\Models\Module::deleting(function ($module) {
            app(\App\Services\LabBookingCoordinator::class)->cascade(\App\Models\ClassModel::withTrashed()
                ->whereHas('batchModule', fn ($query) => $query->where('module_id', $module->id)));
        });
        RateLimiter::for('login', fn (Request $request) => Limit::perMinute(10)
            ->by(hash('sha256', mb_strtolower(trim((string) $request->input('username', '')))) . '|' . $request->ip()));
        RateLimiter::for('password-change', fn (Request $request) => Limit::perMinute(6)
            ->by($request->user()->id . '|' . $request->ip()));
        RateLimiter::for('notification-admin', fn (Request $request) => Limit::perMinute(6)->by($request->user()->id));
    }
}
