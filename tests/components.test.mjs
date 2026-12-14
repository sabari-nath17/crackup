// M9: Component library unit tests
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import {
  addComponent,
  setComponent,
  removeComponent,
  instanceKey,
  emptyIntent,
} from '../src/intent.ts'

test('addComponent allocates a CMP code', () => {
  const intent = emptyIntent()
  const [comp, next] = addComponent(intent, {
    source: 'registry:test-01',
    category: 'display',
    name: 'Test Card',
  })

  assert.equal(comp.code, 'CMP-001')
  assert.equal(comp.source, 'registry:test-01')
  assert.equal(comp.category, 'display')
  assert.equal(comp.name, 'Test Card')
  assert.equal(next.seq.CMP, 1)
  assert.equal(next.components.length, 1)
})

test('addComponent increments sequence', () => {
  let intent = emptyIntent()
  const [c1, next1] = addComponent(intent, { source: 'a', category: 'display', name: 'A' })
  const [c2, next2] = addComponent(next1, { source: 'b', category: 'inputs', name: 'B' })

  assert.equal(c1.code, 'CMP-001')
  assert.equal(c2.code, 'CMP-002')
  assert.equal(next2.seq.CMP, 2)
  assert.equal(next2.components.length, 2)
})

test('setComponent updates fields', () => {
  const intent = emptyIntent()
  const [comp, next] = addComponent(intent, {
    source: 'test',
    category: 'display',
    name: 'Original',
  })

  const updated = setComponent(next, comp.id, { name: 'Updated' })
  const found = updated.components.find((c) => c.id === comp.id)

  assert.equal(found.name, 'Updated')
  assert.equal(found.code, 'CMP-001') // Code immutable
  assert.equal(found.source, 'test') // Other fields preserved
})

test('setComponent preserves code and ID', () => {
  const intent = emptyIntent()
  const [comp, next] = addComponent(intent, { source: 'test', category: 'display', name: 'Test' })

  // Try to change code (should be ignored)
  const updated = setComponent(next, comp.id, { code: 'CMP-999', name: 'Changed' })
  const found = updated.components.find((c) => c.id === comp.id)

  assert.equal(found.code, 'CMP-001') // Code unchanged
  assert.equal(found.name, 'Changed') // Name changed
})

test('removeComponent removes the component', () => {
  const intent = emptyIntent()
  const [comp, next] = addComponent(intent, { source: 'test', category: 'display', name: 'Test' })

  assert.equal(next.components.length, 1)

  const updated = removeComponent(next, comp.id)
  assert.equal(updated.components.length, 0)
})

test('removeComponent returns unchanged intent if ID not found', () => {
  const intent = emptyIntent()
  const [comp, next] = addComponent(intent, { source: 'test', category: 'display', name: 'Test' })

  const updated = removeComponent(next, 'nonexistent')
  assert.equal(updated, next) // Same reference
})

test('instanceKey generates consistent keys', () => {
  const key1 = instanceKey('screen-1', [0.1, 0.2, 0.3, 0.4])
  const key2 = instanceKey('screen-1', [0.1, 0.2, 0.3, 0.4])
  const key3 = instanceKey('screen-2', [0.1, 0.2, 0.3, 0.4])

  assert.equal(key1, key2) // Same screen and region
  assert.notEqual(key1, key3) // Different screen
  assert.ok(key1.includes('screen-1'))
  assert.ok(key1.includes('0.1,0.2,0.3,0.4'))
})

test('component defaults', () => {
  const intent = emptyIntent()
  const [comp] = addComponent(intent, {
    source: 'test',
    category: 'display',
    name: 'Test',
  })

  assert.equal(comp.props, '{}')
  assert.equal(comp.overrides, '{}')
  assert.deepEqual(comp.states, {})
  assert.deepEqual(comp.motion, [])
  assert.deepEqual(comp.instances, [])
  assert.deepEqual(comp.instanceOverrides, {})
  assert.ok(comp.created > 0)
  assert.ok(comp.updated > 0)
})

test('component with custom props and states', () => {
  const intent = emptyIntent()
  const [comp] = addComponent(intent, {
    source: 'test',
    category: 'display',
    name: 'Test',
    props: '{"label":"Hello"}',
    overrides: '{"label":"World"}',
    states: { hover: { instruction: 'Show tooltip' } },
    motion: [{
      trigger: 'click',
      from: 'default',
      to: 'expanded',
      animation: 'scale',
      durationMs: 200,
      easing: 'ease-out',
      interruption: 'reverse',
      reducedMotion: true,
    }],
    instances: [{ screen: 'scr-1', region: [0, 0, 1, 1] }],
  })

  assert.equal(comp.props, '{"label":"Hello"}')
  assert.equal(comp.overrides, '{"label":"World"}')
  assert.ok(comp.states.hover)
  assert.equal(comp.states.hover.instruction, 'Show tooltip')
  assert.equal(comp.motion.length, 1)
  assert.equal(comp.motion[0].trigger, 'click')
  assert.equal(comp.instances.length, 1)
  assert.equal(comp.instances[0].screen, 'scr-1')
})
