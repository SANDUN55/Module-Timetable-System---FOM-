<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/** Move identities without changing what an existing account's role means. */
final class CanonicalRoleSynchronizer
{
    public static function sync(): void
    {
        DB::transaction(function () {
            $existing = DB::table('roles')->orderBy('id')->get();
            $targets = [];
            $rows = [];
            $nextId = max(7, (int) $existing->max('id')) + 1;

            foreach ($existing as $role) {
                $canonicalId = $role->guard_name === 'web' ? RolePolicy::idForName($role->name) : null;
                $target = $canonicalId ?? ((int) $role->id > 7 ? (int) $role->id : $nextId++);
                $targets[$role->id] = $target;
                $rows[$target] = array_merge((array) $role, [
                    'id' => $target,
                    'name' => $canonicalId ? RolePolicy::NAMES[$canonicalId] : $role->name,
                ]);
            }

            foreach (RolePolicy::NAMES as $id => $name) {
                $rows[$id] = $rows[$id] ?? [
                    'id' => $id, 'name' => $name, 'guard_name' => 'web',
                    'created_at' => now(), 'updated_at' => now(),
                ];
            }

            $alreadyCanonical = $existing->count() === count($rows)
                && $existing->every(fn ($role) => $targets[$role->id] === (int) $role->id
                    && $rows[$role->id]['name'] === $role->name);
            if ($alreadyCanonical) {
                return;
            }

            // All foreign keys remain valid throughout the move; no checks are disabled.
            $stageId = max($nextId, max(array_keys($rows))) + 1;
            $prefix = '__rbac_' . Str::random(12) . '_';
            $staged = [];
            foreach ($existing as $role) {
                $temporary = array_merge((array) $role, ['id' => $stageId, 'name' => $prefix . $role->id]);
                DB::table('roles')->insert($temporary);
                self::moveReferences((int) $role->id, $stageId);
                $staged[$stageId] = $targets[$role->id];
                $stageId++;
            }
            if ($existing->isNotEmpty()) {
                DB::table('roles')->whereIn('id', $existing->pluck('id'))->delete();
            }

            foreach ($rows as $row) {
                DB::table('roles')->insert($row);
            }
            foreach ($staged as $temporary => $target) {
                self::moveReferences($temporary, $target);
            }
            if ($staged) {
                DB::table('roles')->whereIn('id', array_keys($staged))->delete();
            }
        });

        app(\Spatie\Permission\PermissionRegistrar::class)->forgetCachedPermissions();
    }

    private static function moveReferences(int $from, int $to): void
    {
        if (Schema::hasTable('users') && Schema::hasColumn('users', 'role_id')) {
            DB::table('users')->where('role_id', $from)->update(['role_id' => $to]);
        }
        foreach (['model_has_roles', 'role_has_permissions'] as $table) {
            $table = config("permission.table_names.{$table}", $table);
            if (!Schema::hasTable($table)) {
                continue;
            }
            foreach (DB::table($table)->where('role_id', $from)->get() as $record) {
                DB::table($table)->insertOrIgnore(array_merge((array) $record, ['role_id' => $to]));
            }
            DB::table($table)->where('role_id', $from)->delete();
        }
    }
}
