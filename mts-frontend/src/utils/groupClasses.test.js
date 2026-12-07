import test from 'node:test'
import assert from 'node:assert/strict'
import { groupSession, updateGroupField } from './groupClasses.js'

const schedule = { class_date: '2026-10-24', start_time: '09:00', end_time: '10:00' }

test('new groups inherit the first group schedule without copying its venue or lecturer', () => {
  const first = { ...groupSession(1, schedule), laboratory_id: 2, venue: 'Lab 2', staff_ids: [5] }
  const second = groupSession(2, first)
  for (const field of Object.keys(schedule)) assert.equal(second[field], first[field])
  assert.equal(second.laboratory_id, '')
  assert.deepEqual(second.staff_ids, [])
})

test('entering the first schedule populates all existing groups', () => {
  let groups = [groupSession(1), groupSession(2), groupSession(3)]
  for (const [field, value] of Object.entries(schedule)) groups = updateGroupField(groups, 0, field, value)
  for (const group of groups) for (const field of Object.keys(schedule)) assert.equal(group[field], schedule[field])
})

test('custom group fields stay independent while other fields keep following the first group', () => {
  let groups = [groupSession(1, schedule), groupSession(2, schedule), groupSession(3, schedule)]
  groups = updateGroupField(groups, 1, 'start_time', '11:00')
  groups = updateGroupField(groups, 1, 'end_time', '12:00')
  groups = updateGroupField(groups, 0, 'start_time', '08:00')
  groups = updateGroupField(groups, 0, 'end_time', '09:00')
  groups = updateGroupField(groups, 0, 'class_date', '2026-10-25')
  assert.equal(groups[1].start_time, '11:00')
  assert.equal(groups[1].end_time, '12:00')
  assert.equal(groups[1].class_date, '2026-10-25')
  assert.equal(groups[2].start_time, '08:00')
  assert.equal(groups[2].end_time, '09:00')
})
