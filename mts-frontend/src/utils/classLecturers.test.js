import test from 'node:test'
import assert from 'node:assert/strict'
import { selectedClassLecturers } from './classLecturers.js'

test('edit form displays every saved lecturer even when excluded from new selections', () => {
  const assigned = [{ id: 10, first_name: 'Existing' }, { id: 11, first_name: 'Inactive' }]
  const eligible = [{ id: 10, first_name: 'Updated name' }, { id: 12, first_name: 'New' }]
  assert.deepEqual(selectedClassLecturers(eligible, assigned, ['10', 11]), [eligible[0], assigned[1]])
  assert.deepEqual(selectedClassLecturers(eligible, assigned, [10, 10, 12]), eligible)
  assert.deepEqual(selectedClassLecturers([], assigned, [11]), [assigned[1]])
  assert.deepEqual(selectedClassLecturers(eligible, assigned, []), [])
})
