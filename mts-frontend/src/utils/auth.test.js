import test from 'node:test'
import assert from 'node:assert/strict'
import { getRoleId, getRoleIds, userHasRole, userHasRoleId } from './auth.js'
import { calendarPermissions } from './calendarEditing.js'

test('legacy primary role keeps its identity even when database IDs differ', () => {
  const user = { role: { id: 1, name: 'Timetable Manager' } }
  assert.equal(getRoleId(user), 5)
  assert.equal(userHasRole(user, 'System Admin'), false)
  assert.equal(userHasRoleId(user, 5), true)
})

test('assigned roles do not grant permissions outside the active role', () => {
  const user = { active_role: { name: 'Lecturer', canonical_id: 6 }, role: { name: 'Lecturer', canonical_id: 6 }, roles: [{ name: 'Lecturer', canonical_id: 6 }, { name: 'System Admin', canonical_id: 2 }] }
  assert.deepEqual(getRoleIds(user), [6, 2])
  assert.equal(getRoleId(user), 6)
  assert.equal(userHasRole(user, 'System Admin'), false)
  assert.equal(userHasRoleId(user, 6), true)
  assert.deepEqual(calendarPermissions(user), { create: false, manage: false, showDrafts: true })
  assert.equal(userHasRole(user, 'Super Admin'), false)
})

test('role selection is required for multi-role accounts and unassigned active roles are ignored', () => {
  const user = { roles: [{ name: 'Lecturer', canonical_id: 6 }, { name: 'Timetable Manager', canonical_id: 5 }], active_role: null }
  assert.equal(getRoleId(user), null)
  assert.equal(userHasRoleId(user, 5, 6), false)
  assert.equal(getRoleId({ ...user, active_role: { canonical_id: 2 } }), null)
  assert.equal(getRoleId({ ...user, active_role: { canonical_id: 5 } }), 5)
  assert.equal(userHasRole({ ...user, active_role: { canonical_id: 5 } }, 'Lecturer'), false)
  assert.equal(getRoleId({ roles: user.roles }), null)
})


test('Dean aliases retain existing role identity and display as Dean', async () => {
  const { getRoleName, roleLabel } = await import('./auth.js')
  for (const name of ['Manager','Role Manager','Dean']) {
    assert.equal(getRoleId({ role: { id: 41, name } }), 3)
    assert.equal(getRoleName({ role: { id: 41, name } }), 'Dean')
    assert.equal(roleLabel({ id: 41, name }), 'Dean')
  }
})

test('sensitive administration denies stale permissions to System Admin and Dean', async () => {
  const { hasPermission } = await import('./auth.js')
  const sensitive = ['users.view','users.create','roles.manage','staff.view','staff.manage','dean.manage','notifications.manage','email_settings.view']
  for (const name of ['System Admin','Role Manager']) {
    const user = { role: { name }, permissions: [...sensitive, 'batches.manage'] }
    for (const permission of sensitive) assert.equal(hasPermission(user,permission),false, name + ': ' + permission)
    assert.equal(hasPermission(user,'batches.manage'),true)
  }
  for (const permission of sensitive) assert.equal(hasPermission({ role: { name:'Super Admin' }, permissions:[] },permission),true)
})

test('permissions require the selected role and never combine secondary roles', async () => {
  const { hasPermission } = await import('./auth.js')
  const user = { roles: [{name:'Lecturer'},{name:'Super Admin'}], active_role: {name:'Lecturer'}, permissions:['classes.view'] }
  assert.equal(hasPermission(user,'users.create'),false)
  assert.equal(hasPermission(user,'classes.view'),true)
  assert.equal(hasPermission({...user,active_role:null},'classes.view'),false)
})
