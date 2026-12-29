import test from 'node:test'
import assert from 'node:assert/strict'
import { canEditClass } from './classPermissions.js'

const roles = [4, 5, 6].map((id) => ({ id, canonical_id: id }))
const account = (id) => ({ staff: { id: 11 }, roles, active_role: roles.find((role) => role.id === id) })
const lesson = (assignment, status = 'draft') => ({ status, batch_module: { status: 'draft', ...assignment } })

test('chairs can edit only classes in their assigned batch modules using the login API staff identity', () => {
  assert.equal(canEditClass(account(4), lesson({ chair_id: 11 })), true)
  assert.equal(canEditClass(account(4), lesson({ chair_id: 12, deputy_chair_id: 11 })), true)
  assert.equal(canEditClass(account(4), lesson({ chair_id: '11' })), true)
  assert.equal(canEditClass(account(4), lesson({ chair_id: 12, co_chair_id: 11 })), false)
  assert.equal(canEditClass({ ...account(4), staff: null }, lesson({ chair_id: 11 })), false)
})

test('primary and second timetable managers can edit their own assignments', () => {
  assert.equal(canEditClass(account(5), lesson({ co_chair_id: 11 })), true)
  assert.equal(canEditClass(account(5), lesson({ co_chair_id: 12, second_manager_id: '11' })), true)
  assert.equal(canEditClass(account(5), lesson({ chair_id: 11, co_chair_id: 12 })), false)
})

test('locked classes and completed modules stay locked for chairs and managers', () => {
  for (const id of [4, 5]) {
    const assignment = { chair_id: 11, co_chair_id: 11 }
    for (const status of ['conducted', 'cancelled']) assert.equal(canEditClass(account(id), lesson(assignment, status)), false)
    assert.equal(canEditClass(account(id), lesson({ ...assignment, status: 'completed' })), false)
    for (const status of ['draft', 'scheduled', 'published', 'postponed']) assert.equal(canEditClass(account(id), lesson(assignment, status)), true)
  }
  const admin = { role: { canonical_id: 2 } }
  assert.equal(canEditClass(admin, lesson({ status: 'completed' }, 'conducted')), false)
  assert.equal(canEditClass(admin, lesson({ status: 'completed' })), true)
})

test('every editing role is denied changes to non-draft classes on past dates', () => {
  for (const id of [1, 2, 4, 5]) {
    const actor = [1, 2].includes(id) ? { role: { canonical_id: id } } : account(id)
    for (const status of ['scheduled', 'published', 'postponed', 'conducted', 'cancelled']) {
      const item = { ...lesson({ chair_id: 11, co_chair_id: 11 }, status), class_date: '2000-01-01' }
      assert.equal(canEditClass(actor, item), false)
    }
  }
})

test('past drafts cannot be changed by any role', () => {
  const item = { ...lesson({ chair_id: 11, co_chair_id: 11 }), class_date: '2000-01-01', end_time: '10:00' }
  for (const id of [1, 2, 4, 5]) {
    const actor = [1, 2].includes(id) ? { role: { canonical_id: id } } : account(id)
    assert.equal(canEditClass(actor, item), false)
  }
  assert.equal(canEditClass(account(6), item), false)
  assert.equal(canEditClass(account(4), { ...item, batch_module: { chair_id: 12 } }), false)
  assert.equal(canEditClass(account(5), { ...item, batch_module: { co_chair_id: 12 } }), false)
  assert.equal(canEditClass(account(4), { ...item, batch_module: { chair_id: 11, status: 'completed' } }), false)
})

test('switching roles never combines chair, manager, and lecturer assignments', () => {
  const chairClass = lesson({ chair_id: 11, co_chair_id: 12 })
  const managerClass = lesson({ chair_id: 12, second_manager_id: 11 })
  assert.equal(canEditClass(account(4), chairClass), true)
  assert.equal(canEditClass(account(4), managerClass), false)
  assert.equal(canEditClass(account(5), chairClass), false)
  assert.equal(canEditClass(account(5), managerClass), true)
  assert.equal(canEditClass(account(6), chairClass), false)
  assert.equal(canEditClass(account(6), managerClass), false)
  assert.equal(canEditClass({ ...account(4), active_role: null }, chairClass), false)
})
