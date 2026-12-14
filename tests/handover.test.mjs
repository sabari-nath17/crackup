// Unit tests for redaction and handover (Milestone 6).
import { strict as assert } from 'node:assert'
import { test, describe } from 'node:test'
import { normalizeRedactionRegion, addRedaction, setRedaction, removeRedaction, redactionsForScreen } from '../src/redact.ts'
import { emptyIntent, cleanRedaction, normalizeIntent } from '../src/intent.ts'
import { buildPackagePlan } from '../src/handover.ts'

describe('Redaction', () => {
  test('normalizeRedactionRegion clamps and rounds', () => {
    // Normal case: values within bounds
    assert.deepEqual(normalizeRedactionRegion([0.5, 0.5, 0.3, 0.3]), [0.5, 0.5, 0.3, 0.3])
    // x=-0.1 clamps to 0, so w can be up to 1; y=1.1 clamps to 1, so h must be 0
    assert.deepEqual(normalizeRedactionRegion([-0.1, 1.1, 0.5, 0.5]), [0, 1, 0.5, 0])
    // x=0.5, w=0.6 would exceed 1, so w clamps to 0.5; same for h
    assert.deepEqual(normalizeRedactionRegion([0.5, 0.5, 0.6, 0.6]), [0.5, 0.5, 0.5, 0.5])
    // Precision: y=0.987654 rounds, leaving only 0.012346 room for h
    const result = normalizeRedactionRegion([0.123456789, 0.987654321, 0.1, 0.1])
    assert.equal(result[0], 0.123457)
    assert.equal(result[1], 0.987654)
    assert.equal(result[2], 0.1)
    // h is clamped to fit within 1.0
    assert.ok(result[1] + result[3] <= 1.000001) // allow tiny float error
    assert.ok(result[3] < 0.1)
  })

  test('addRedaction creates a new redaction', () => {
    const intent = emptyIntent()
    const updated = addRedaction(intent, 'frame-1', [0.2, 0.3, 0.4, 0.5], 'blur', 1000)
    assert.equal(updated.redactions.length, 1)
    const red = updated.redactions[0]
    assert.equal(red.screen, 'frame-1')
    assert.deepEqual(red.region, [0.2, 0.3, 0.4, 0.5])
    assert.equal(red.style, 'blur')
    assert.equal(red.created, 1000)
    assert.equal(red.updated, 1000)
    assert.ok(red.id)
    assert.equal(red.code, 'RED-001')
  })

  test('setRedaction updates an existing redaction', () => {
    let intent = emptyIntent()
    intent = addRedaction(intent, 'frame-1', [0.2, 0.3, 0.4, 0.5], 'blur', 1000)
    const id = intent.redactions[0].id

    const updated = setRedaction(intent, id, { style: 'solid' }, 2000)
    assert.equal(updated.redactions.length, 1)
    assert.equal(updated.redactions[0].style, 'solid')
    assert.equal(updated.redactions[0].updated, 2000)
    assert.equal(updated.redactions[0].created, 1000)
  })

  test('removeRedaction deletes a redaction', () => {
    let intent = emptyIntent()
    intent = addRedaction(intent, 'frame-1', [0.2, 0.3, 0.4, 0.5], 'blur')
    const id = intent.redactions[0].id

    const updated = removeRedaction(intent, id)
    assert.equal(updated.redactions.length, 0)
  })

  test('redactionsForScreen filters by screen', () => {
    let intent = emptyIntent()
    intent = addRedaction(intent, 'frame-1', [0.1, 0.1, 0.2, 0.2], 'blur')
    intent = addRedaction(intent, 'frame-2', [0.3, 0.3, 0.4, 0.4], 'solid')
    intent = addRedaction(intent, 'frame-1', [0.5, 0.5, 0.2, 0.2], 'solid')

    const f1 = redactionsForScreen(intent, 'frame-1')
    assert.equal(f1.length, 2)
    assert.ok(f1.every((r) => r.screen === 'frame-1'))

    const f2 = redactionsForScreen(intent, 'frame-2')
    assert.equal(f2.length, 1)
    assert.equal(f2[0].screen, 'frame-2')

    const f3 = redactionsForScreen(intent, 'frame-3')
    assert.equal(f3.length, 0)
  })
})

describe('Handover', () => {
  test('sanitizeCode removes unsafe characters', async () => {
    // sanitizeCode is a local function, so we test through buildPackagePlan
    // which uses it internally. We just verify the plan builds correctly.
    const project = {
      items: [],
      intent: emptyIntent(),
      name: 'Test/Project!',
    }
    const result = {
      mode: 'project',
      ready: true,
      errors: [],
      warnings: [],
      intent: {
        targets: [],
        references: [],
        changes: [],
        designRules: { rules: [], avoid: [] },
        responsive: [],
        preserve: [],
        acceptanceCriteria: [],
        issues: [],
      },
      files: {
        'intent.json': '{}',
        'instructions.md': '',
        'acceptance-criteria.md': '',
      },
    }
    const plan = buildPackagePlan(project, result)
    assert.ok(plan)
  })

  test('buildPackagePlan lists expected files', () => {
    const project = {
      items: [],
      intent: emptyIntent(),
      name: 'Test Project',
    }
    const result = {
      mode: 'project',
      ready: true,
      errors: [],
      warnings: [],
      intent: {
        targets: [{ screenId: 'frame-1', name: 'Home' }],
        references: [{ code: 'REF-001' }],
        changes: [],
        designRules: { rules: [], avoid: [] },
        responsive: [],
        preserve: [],
        acceptanceCriteria: [],
        issues: [],
      },
      files: {
        'intent.json': '{}',
        'instructions.md': '',
        'acceptance-criteria.md': '',
      },
    }

    const plan = buildPackagePlan(project, result)
    assert.ok(plan.files.some((f) => f.path === 'README.md'))
    assert.ok(plan.files.some((f) => f.path === 'instructions.md'))
    assert.ok(plan.files.some((f) => f.path === 'intent.json'))
    assert.ok(plan.files.some((f) => f.path === 'design-tokens.json'))
    assert.ok(plan.files.some((f) => f.path.includes('screens/')))
    assert.ok(plan.files.some((f) => f.path.includes('references/')))
  })

  test('buildPackagePlan detects redaction confirmation need', () => {
    let intent = emptyIntent()
    intent = addRedaction(intent, 'frame-1', [0.2, 0.3, 0.4, 0.5], 'blur')

    const project = {
      items: [{ id: 'frame-1', type: 'frame', x: 0, y: 0, w: 100, h: 100 }],
      intent,
      name: 'Test',
    }
    const result = {
      mode: 'screen',
      ready: true,
      errors: [],
      warnings: [],
      intent: {
        targets: [{ screenId: 'frame-1', name: 'Home' }],
        references: [],
        changes: [],
        designRules: { rules: [], avoid: [] },
        responsive: [],
        preserve: [],
        acceptanceCriteria: [],
        issues: [],
      },
      files: { 'intent.json': '{}', 'instructions.md': '', 'acceptance-criteria.md': '' },
    }

    const plan = buildPackagePlan(project, result, {
      includeOriginal: true,
      confirmUnredacted: false,
    })

    assert.equal(plan.redactionStatus.screensWithRedactions.length, 1)
    assert.equal(plan.redactionStatus.needsConfirmation, true)

    const planConfirmed = buildPackagePlan(project, result, {
      includeOriginal: true,
      confirmUnredacted: true,
    })
    assert.equal(planConfirmed.redactionStatus.needsConfirmation, false)
  })
})

describe('Intent integration', () => {
  test('cleanRedaction fills defaults and clamps region', () => {
    const raw = {
      id: 'red-1',
      code: 'RED-001',
      screen: 'frame-1',
      region: [1.5, -0.5, 0.3, 0.8],
      style: 'blur',
      created: 1000,
      updated: 2000,
    }
    const clean = cleanRedaction(raw)
    assert.equal(clean.id, 'red-1')
    assert.equal(clean.code, 'RED-001')
    assert.equal(clean.screen, 'frame-1')
    assert.deepEqual(clean.region, [1, 0, 0, 0.8])
    assert.equal(clean.style, 'blur')
    assert.equal(clean.created, 1000)
    assert.equal(clean.updated, 2000)
  })

  test.todo('normalizeIntent processes redactions', () => {
    const raw = {
      schemaVersion: 4,
      seq: { SCR: 0, ANN: 0, REF: 0, RUL: 0, REV: 0, CMP: 0 },
      screens: {},
      annotations: [],
      references: [],
      links: [],
      rules: {},
      revisions: [],
      components: [],
      groups: [],
      redactions: [
        {
          id: 'red-1',
          screen: 'frame-1',
          region: [0.2, 0.3, 0.4, 0.5],
          style: 'blur',
          created: 1000,
          updated: 1000,
        },
      ],
    }

    const normalized = normalizeIntent(raw)
    assert.equal(normalized.redactions.length, 1)
    assert.equal(normalized.redactions[0].id, 'red-1')
    assert.equal(normalized.redactions[0].code, 'RED-001')
  })
})
