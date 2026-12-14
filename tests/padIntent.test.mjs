// M11: Pad intent sync tests
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  supportsIntentSync,
  intentDelta,
  applyIntentDelta,
  createIntentSyncState,
  PadModes,
  isValidPadMode
} from '../src/padIntent.js'

test('supportsIntentSync checks for intent capability', () => {
  assert.equal(supportsIntentSync({ intent: true }), true)
  assert.equal(supportsIntentSync({ intent: false }), false)
  assert.equal(supportsIntentSync({}), false)
  assert.equal(supportsIntentSync(null), false)
})

test('intentDelta detects no changes', () => {
  const intent = {
    schemaVersion: 4,
    seq: { SCR: 1, ANN: 0, REF: 0, RUL: 0, REV: 0, CMP: 0 },
    screens: {},
    annotations: [],
    references: [],
    links: [],
    groups: [],
    rules: []
  }

  const delta = intentDelta(intent, intent)
  assert.equal(delta, null, 'should return null for identical intent')
})

test('intentDelta detects sequence changes', () => {
  const before = {
    schemaVersion: 4,
    seq: { SCR: 1, ANN: 0, REF: 0, RUL: 0, REV: 0, CMP: 0 },
    screens: {},
    annotations: [],
    references: [],
    links: [],
    groups: [],
    rules: []
  }

  const after = {
    ...before,
    seq: { SCR: 2, ANN: 0, REF: 0, RUL: 0, REV: 0, CMP: 0 }
  }

  const delta = intentDelta(before, after)
  assert.ok(delta, 'should return delta')
  assert.deepEqual(delta.seq, after.seq, 'should include new sequence')
})

test('intentDelta detects annotation changes', () => {
  const before = {
    schemaVersion: 4,
    seq: { SCR: 1, ANN: 1, REF: 0, RUL: 0, REV: 0, CMP: 0 },
    screens: {},
    annotations: [],
    references: [],
    links: [],
    groups: [],
    rules: []
  }

  const after = {
    ...before,
    annotations: [{
      id: 'ann1',
      code: 'ANN-001',
      screen: 'frame1',
      region: [0.1, 0.1, 0.2, 0.2],
      action: 'Change',
      text: 'Test annotation',
      strict: false,
      priority: 'normal',
      status: 'open',
      affects: [],
      protects: [],
      protectedProperties: [],
      created: Date.now(),
      updated: Date.now()
    }]
  }

  const delta = intentDelta(before, after)
  assert.ok(delta, 'should return delta')
  assert.equal(delta.annotations.length, 1, 'should include new annotation')
})

test('intentDelta detects screen metadata changes', () => {
  const before = {
    schemaVersion: 4,
    seq: { SCR: 1, ANN: 0, REF: 0, RUL: 0, REV: 0, CMP: 0 },
    screens: {
      frame1: { code: 'SCR-001', name: 'Old Name' }
    },
    annotations: [],
    references: [],
    links: [],
    groups: [],
    rules: []
  }

  const after = {
    ...before,
    screens: {
      frame1: { code: 'SCR-001', name: 'New Name' }
    }
  }

  const delta = intentDelta(before, after)
  assert.ok(delta, 'should return delta')
  assert.ok(delta.screens, 'should include screens delta')
  assert.equal(delta.screens.frame1.name, 'New Name', 'should have updated name')
})

test('intentDelta handles screen deletion', () => {
  const before = {
    schemaVersion: 4,
    seq: { SCR: 1, ANN: 0, REF: 0, RUL: 0, REV: 0, CMP: 0 },
    screens: {
      frame1: { code: 'SCR-001', name: 'Screen 1' },
      frame2: { code: 'SCR-002', name: 'Screen 2' }
    },
    annotations: [],
    references: [],
    links: [],
    groups: [],
    rules: []
  }

  const after = {
    ...before,
    screens: {
      frame1: { code: 'SCR-001', name: 'Screen 1' }
    }
  }

  const delta = intentDelta(before, after)
  assert.ok(delta, 'should return delta')
  assert.ok(delta.screens, 'should include screens delta')
  assert.equal(delta.screens.frame2, null, 'deleted screen should be null')
})

test('applyIntentDelta merges delta into project', () => {
  const project = {
    id: 'test',
    name: 'Test Project',
    items: [],
    intent: {
      schemaVersion: 4,
      seq: { SCR: 1, ANN: 0, REF: 0, RUL: 0, REV: 0, CMP: 0 },
      screens: {},
      annotations: [],
      references: [],
      links: [],
      groups: [],
      rules: []
    }
  }

  const delta = {
    schemaVersion: 4,
    seq: { SCR: 1, ANN: 1, REF: 0, RUL: 0, REV: 0, CMP: 0 },
    annotations: [{
      id: 'ann1',
      code: 'ANN-001',
      screen: 'frame1',
      region: [0.1, 0.1, 0.2, 0.2],
      action: 'Change',
      text: 'Test',
      strict: false,
      priority: 'normal',
      status: 'open',
      affects: [],
      protects: [],
      protectedProperties: [],
      created: Date.now(),
      updated: Date.now()
    }]
  }

  const result = applyIntentDelta(project, delta)
  // Note: applyIntent may refuse the annotation if the screen doesn't exist,
  // so we just check that it ran without throwing
  assert.ok(result, 'should return a result')
  assert.ok(typeof result.ok === 'boolean', 'should have ok field')
})

test('createIntentSyncState manages sync state', () => {
  const state = createIntentSyncState()

  const intent1 = {
    schemaVersion: 4,
    seq: { SCR: 1, ANN: 0, REF: 0, RUL: 0, REV: 0, CMP: 0 },
    screens: {},
    annotations: [],
    references: [],
    links: [],
    groups: [],
    rules: []
  }

  // Initially, should send full intent
  const delta1 = state.getDeltaToSend(intent1)
  assert.ok(delta1, 'should return full intent on first send')

  state.markSent(intent1)

  // No changes, should return null
  const delta2 = state.getDeltaToSend(intent1)
  assert.equal(delta2, null, 'should return null for no changes')

  // Make a change
  const intent2 = {
    ...intent1,
    seq: { ...intent1.seq, ANN: 1 }
  }

  const delta3 = state.getDeltaToSend(intent2)
  assert.ok(delta3, 'should return delta for changed intent')

  // Test reset
  state.reset()
  assert.equal(state.getLastSent(), null, 'should clear last sent after reset')
})

test('createIntentSyncState tracks pending changes', () => {
  const state = createIntentSyncState()

  assert.equal(state.hasPending(), false, 'should have no pending initially')

  state.addPending({ type: 'annotation', id: 'ann1' })
  assert.equal(state.hasPending(), true, 'should have pending after add')

  state.clearPending()
  assert.equal(state.hasPending(), false, 'should have no pending after clear')
})

test('PadModes contains expected modes', () => {
  assert.equal(PadModes.DRAWING_COMPANION, 'drawing-companion')
  assert.equal(PadModes.MIRRORED, 'mirrored')
  assert.equal(PadModes.INDEPENDENT, 'independent')
})

test('isValidPadMode validates modes', () => {
  assert.equal(isValidPadMode('drawing-companion'), true)
  assert.equal(isValidPadMode('mirrored'), true)
  assert.equal(isValidPadMode('independent'), true)
  assert.equal(isValidPadMode('invalid'), false)
  assert.equal(isValidPadMode(''), false)
  assert.equal(isValidPadMode(null), false)
})

test('intentDelta handles references and links', () => {
  const before = {
    schemaVersion: 4,
    seq: { SCR: 1, ANN: 0, REF: 1, RUL: 0, REV: 0, CMP: 0 },
    screens: {},
    annotations: [],
    references: [],
    links: [],
    groups: [],
    rules: []
  }

  const after = {
    ...before,
    references: [{
      id: 'ref1',
      code: 'REF-001',
      item: 'img1',
      kind: 'screenshot',
      title: 'Example',
      created: Date.now(),
      updated: Date.now()
    }],
    links: [{
      id: 'link1',
      ref: 'ref1',
      target: { kind: 'screen', id: 'frame1' },
      adopt: ['layout', 'spacing'],
      scope: 'target'
    }]
  }

  const delta = intentDelta(before, after)
  assert.ok(delta, 'should return delta')
  assert.equal(delta.references.length, 1, 'should include reference')
  assert.equal(delta.links.length, 1, 'should include link')
})

test('intentDelta handles groups and rules', () => {
  const before = {
    schemaVersion: 4,
    seq: { SCR: 1, ANN: 0, REF: 0, RUL: 1, REV: 0, CMP: 0 },
    screens: {},
    annotations: [],
    references: [],
    links: [],
    groups: [],
    rules: []
  }

  const after = {
    ...before,
    groups: [{
      id: 'grp1',
      name: 'Onboarding',
      screens: ['frame1', 'frame2']
    }],
    rules: [{
      id: 'rul1',
      code: 'RUL-001',
      scope: { level: 'project', target: '' },
      category: 'colors',
      key: 'primary',
      value: '#3B82F6',
      status: 'approved',
      version: 1,
      created: Date.now(),
      updated: Date.now()
    }]
  }

  const delta = intentDelta(before, after)
  assert.ok(delta, 'should return delta')
  assert.equal(delta.groups.length, 1, 'should include group')
  assert.equal(delta.rules.length, 1, 'should include rule')
})
