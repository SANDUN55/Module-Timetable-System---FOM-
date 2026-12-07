<?php

namespace Tests\Unit;

use App\Models\Role;
use App\Models\User;
use App\Support\RolePolicy;
use PHPUnit\Framework\TestCase;

class RolePolicyTest extends TestCase
{
    private function user(string $name, int $databaseId, bool $active = true): User
    {
        $user = new User(['name' => 'Policy Test', 'is_active' => $active]);
        $role = new Role(['name' => $name]);
        $role->id = $databaseId;
        $user->setRelation('role', $role);

        return $user;
    }

    public function test_legacy_database_ids_never_grant_a_different_role(): void
    {
        $systemAdmin = $this->user('System Admin', 1);
        $timetableManager = $this->user('Timetable Manager', 3);
        $lecturer = $this->user('Lecturer', 5);
        $legacyRep = $this->user('Student Representative', 6);

        $this->assertSame(2, RolePolicy::roleId($systemAdmin));
        $this->assertFalse(RolePolicy::allows($systemAdmin, [1]));
        $this->assertTrue(RolePolicy::isAdmin($systemAdmin));
        $this->assertSame(5, RolePolicy::roleId($timetableManager));
        $this->assertFalse(RolePolicy::allows($timetableManager, [1, 2, 3]));
        $this->assertSame(6, RolePolicy::roleId($lecturer));
        $this->assertSame(7, RolePolicy::roleId($legacyRep));
        $this->assertTrue($legacyRep->hasRole('Batch Representative'));
        $this->assertFalse(RolePolicy::allows($this->user('Viewer', 1), [1, 2]));
    }

    public function test_portals_follow_role_identity_and_inactive_accounts_have_no_access(): void
    {
        foreach (RolePolicy::NAMES as $id => $name) {
            $user = $this->user($name, $id);
            $this->assertSame($id === 6, RolePolicy::acceptsPortal($user, 'staff'));
            $this->assertSame($id === 7, RolePolicy::acceptsPortal($user, 'student'));
            $this->assertSame($id <= 5, RolePolicy::acceptsPortal($user, 'convener'));
        }
        $this->assertFalse(RolePolicy::allows($this->user('Super Admin', 1, false), [1, 2]));
        $this->assertFalse(RolePolicy::acceptsPortal($this->user('Lecturer', 6, false), 'staff'));
    }
}
