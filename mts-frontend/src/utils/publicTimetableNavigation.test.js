import assert from 'node:assert/strict'
import test from 'node:test'
import { isPublicNavigationActive, timetableSidebarSections } from './publicTimetableNavigation.js'

test('sidebar lists every available batch and module with distinct calendar scopes', () => {
  const sections = timetableSidebarSections({ loading: false, error: '',
    batches: [{ id: 5, batch_number: 33, code: 'B33' }, { id: 6, batch_number: 34 }],
    batch_modules: [{ id: 9, batch: { batch_number: 33 }, module: { name: 'Anatomy' } }],
  })
  assert.equal(sections[0].items.length, 2)
  assert.equal(sections[0].items[0].label, 'Batch 33')
  assert.equal(sections[0].items[0].path, '/public/calendar?batch_id=5')
  assert.equal(sections[1].items[0].path, '/public/calendar?batch_module_id=9')
  assert.equal(sections[1].items[0].label, 'Batch 33 — Anatomy')
  assert.equal(sections[0].collapsible, true)
  assert.equal(sections[1].collapsible, true)
})

test('selection follows the actual query and cannot confuse batch IDs with module IDs', () => {
  const batch = '/public/calendar?batch_id=5'
  const module = '/public/calendar?batch_module_id=5'
  assert.equal(isPublicNavigationActive(batch, '/public/calendar', '?batch_id=5', ''), true)
  assert.equal(isPublicNavigationActive(module, '/public/calendar', '?batch_id=5', ''), false)
  assert.equal(isPublicNavigationActive(module, '/public/calendar', '?batch_module_id=5&view=week', ''), true)
  assert.equal(isPublicNavigationActive(batch, '/public/calendar', '?batch_id=6', ''), false)
  assert.equal(isPublicNavigationActive(batch, '/public/calendar', '?batch_id=5&batch_module_id=5', ''), false)
  assert.equal(isPublicNavigationActive('/#upcoming-title', '/', '', '#upcoming-title'), true)
})

test('sidebar distinguishes loading, empty and failed directories', () => {
  const empty = { batches: [], batch_modules: [], loading: false, error: '' }
  assert.equal(timetableSidebarSections({ ...empty, loading: true })[0].description, 'Loading timetables…')
  assert.equal(timetableSidebarSections(empty)[0].description, 'No active batches available.')
  assert.equal(timetableSidebarSections({ ...empty, error: 'offline' })[1].description, 'Timetables could not be loaded. Reload to try again.')
})
