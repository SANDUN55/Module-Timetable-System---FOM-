import assert from 'node:assert/strict'
import test from 'node:test'
import { moduleLabel, withPhase } from './moduleLabel.js'

test('module labels use the phase of the selected module', () => {
  const module = { code: 'CL1', name: 'Clinical Skills', phase: { code: 'P2', name: 'Phase II' } }
  assert.equal(moduleLabel(module), 'CL1 – Clinical Skills · Phase II')
  assert.equal(withPhase('Batch 38', module), 'Batch 38 · Phase II')
  assert.equal(withPhase('CL1', { phase: { code: 'P2' } }), 'CL1 · P2')
})

test('a missing phase keeps existing labels intact', () => {
  assert.equal(moduleLabel({ id: 7, phase: null }), 'Module #7')
  assert.equal(moduleLabel({ name: 'Clinical Skills' }), 'Clinical Skills')
  assert.equal(withPhase('Batch 38', null), 'Batch 38')
})
