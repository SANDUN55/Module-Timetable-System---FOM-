<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    protected function assignTestRep(\App\Models\BatchModule $module): \App\Models\BatchRepresentative
    {
        $user = \App\Models\User::create(['username' => 'rep-'.\Illuminate\Support\Str::uuid(),
            'name' => 'Test representative', 'password' => 'test-password', 'role_id' => 7, 'is_active' => true]);
        $rep = \App\Models\BatchRepresentative::create(['batch_id' => $module->batch_id,
            'user_id' => $user->id, 'name' => $user->name, 'is_active' => true]);
        $module->representatives()->attach($rep->id);
        return $rep;
    }

    protected function assignTestReps(\App\Models\BatchModule $module): void
    {
        $this->assignTestRep($module);
        $this->assignTestRep($module);
    }
}
