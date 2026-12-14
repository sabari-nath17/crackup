// M7: Unit tests for review helpers
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  addRevision,
  setRevision,
  removeRevision,
  addVerification,
  setVerification,
  getRevisionTimeline,
  getLatestRevision,
  getAnnotationVerifications,
  getEffectiveStatus,
  getUnresolvedAnnotations,
} from '../src/review.ts'
import { emptyIntent } from '../src/intent.ts'

const rasterImage = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

test('addRevision creates a revision with valid image', () => {
  const intent = emptyIntent()
  const [rev, next] = addRevision(intent, {
    screen: 'frame1',
    image: rasterImage,
    note: 'Test revision',
  })

  assert.equal(rev.code, 'REV-001')
  assert.equal(rev.screen, 'frame1')
  assert.equal(rev.image, rasterImage)
  assert.equal(rev.note, 'Test revision')
  assert.equal(next.revisions.length, 1)
  assert.equal(next.seq.REV, 1)
})

test('addRevision rejects invalid image', () => {
  const intent = emptyIntent()
  assert.throws(() => {
    addRevision(intent, {
      screen: 'frame1',
      image: 'not-a-data-url',
    })
  }, /raster data URL/)
})

test('setRevision updates note', () => {
  const intent = emptyIntent()
  const [rev, withRev] = addRevision(intent, {
    screen: 'frame1',
    image: rasterImage,
  })

  const updated = setRevision(withRev, rev.id, { note: 'Updated note' })
  const found = updated.revisions.find((r) => r.id === rev.id)
  assert.equal(found.note, 'Updated note')
})

test('removeRevision removes revision and verifications', () => {
  const intent = emptyIntent()
  const [rev, withRev] = addRevision(intent, {
    screen: 'frame1',
    image: rasterImage,
  })

  const removed = removeRevision(withRev, rev.id)
  assert.equal(removed.revisions.length, 0)
})

test('addVerification creates verification', () => {
  const intent = emptyIntent()
  const [verif, next] = addVerification(intent, {
    annotation: 'ann1',
    revision: 'rev1',
    result: 'approved',
    note: 'Looks good',
  })

  assert.equal(verif.annotation, 'ann1')
  assert.equal(verif.revision, 'rev1')
  assert.equal(verif.result, 'approved')
  assert.equal(verif.note, 'Looks good')
  assert.equal(next.verifications.length, 1)
})

test('addVerification rejects invalid result', () => {
  const intent = emptyIntent()
  assert.throws(() => {
    addVerification(intent, {
      annotation: 'ann1',
      revision: 'rev1',
      result: 'invalid',
    })
  }, /Invalid verification result/)
})

test('getRevisionTimeline returns revisions in chronological order', () => {
  let intent = emptyIntent()
  const [rev1, next1] = addRevision(intent, {
    screen: 'frame1',
    image: rasterImage,
  }, 1000)
  const [rev2, next2] = addRevision(next1, {
    screen: 'frame1',
    image: rasterImage,
  }, 2000)
  const [rev3, next3] = addRevision(next2, {
    screen: 'frame1',
    image: rasterImage,
  }, 1500)

  const timeline = getRevisionTimeline(next3, 'frame1')
  assert.equal(timeline.length, 3)
  assert.equal(timeline[0].created, 1000)
  assert.equal(timeline[1].created, 1500)
  assert.equal(timeline[2].created, 2000)
})

test('getLatestRevision returns most recent revision', () => {
  let intent = emptyIntent()
  const [rev1, next1] = addRevision(intent, {
    screen: 'frame1',
    image: rasterImage,
  }, 1000)
  const [rev2, next2] = addRevision(next1, {
    screen: 'frame1',
    image: rasterImage,
  }, 2000)

  const latest = getLatestRevision(next2, 'frame1')
  assert.equal(latest.created, 2000)
})

test('getLatestRevision returns null when no revisions exist', () => {
  const intent = emptyIntent()
  const latest = getLatestRevision(intent, 'frame1')
  assert.equal(latest, null)
})

test('getAnnotationVerifications returns verifications in reverse chronological order', () => {
  let intent = emptyIntent()
  const [v1, next1] = addVerification(intent, {
    annotation: 'ann1',
    revision: 'rev1',
    result: 'approved',
  }, 1000)
  const [v2, next2] = addVerification(next1, {
    annotation: 'ann1',
    revision: 'rev2',
    result: 'reopened',
  }, 2000)

  const verifs = getAnnotationVerifications(next2, 'ann1')
  assert.equal(verifs.length, 2)
  assert.equal(verifs[0].created, 2000)
  assert.equal(verifs[1].created, 1000)
})

test('getEffectiveStatus returns verification result when available', () => {
  let intent = emptyIntent()
  const annotation = {
    id: 'ann1',
    screen: 'frame1',
    status: 'open',
    region: [0, 0, 1, 1],
    action: 'Change',
    text: 'Test',
    strict: false,
    priority: 'normal',
    affects: [],
    protects: [],
    protectedProperties: [],
    ink: [],
    created: Date.now(),
    updated: Date.now(),
    code: 'ANN-001',
  }

  const [v, next] = addVerification(intent, {
    annotation: 'ann1',
    revision: 'rev1',
    result: 'approved',
  })

  const status = getEffectiveStatus(next, annotation)
  assert.equal(status, 'approved')
})

test('getEffectiveStatus returns annotation status when no verifications', () => {
  const intent = emptyIntent()
  const annotation = {
    id: 'ann1',
    screen: 'frame1',
    status: 'in_review',
    region: [0, 0, 1, 1],
    action: 'Change',
    text: 'Test',
    strict: false,
    priority: 'normal',
    affects: [],
    protects: [],
    protectedProperties: [],
    ink: [],
    created: Date.now(),
    updated: Date.now(),
    code: 'ANN-001',
  }

  const status = getEffectiveStatus(intent, annotation)
  assert.equal(status, 'in_review')
})

test('getUnresolvedAnnotations filters open, reopened, and needs_adjustment', () => {
  const intent = emptyIntent()
  intent.annotations = [
    {
      id: 'ann1',
      screen: 'frame1',
      status: 'open',
      region: [0, 0, 1, 1],
      action: 'Change',
      text: 'Open',
      strict: false,
      priority: 'normal',
      affects: [],
      protects: [],
      protectedProperties: [],
      ink: [],
      created: Date.now(),
      updated: Date.now(),
      code: 'ANN-001',
    },
    {
      id: 'ann2',
      screen: 'frame1',
      status: 'approved',
      region: [0, 0, 1, 1],
      action: 'Change',
      text: 'Approved',
      strict: false,
      priority: 'normal',
      affects: [],
      protects: [],
      protectedProperties: [],
      ink: [],
      created: Date.now(),
      updated: Date.now(),
      code: 'ANN-002',
    },
    {
      id: 'ann3',
      screen: 'frame1',
      status: 'reopened',
      region: [0, 0, 1, 1],
      action: 'Change',
      text: 'Reopened',
      strict: false,
      priority: 'normal',
      affects: [],
      protects: [],
      protectedProperties: [],
      ink: [],
      created: Date.now(),
      updated: Date.now(),
      code: 'ANN-003',
    },
    {
      id: 'ann4',
      screen: 'frame1',
      status: 'needs_adjustment',
      region: [0, 0, 1, 1],
      action: 'Change',
      text: 'Needs adjustment',
      strict: false,
      priority: 'normal',
      affects: [],
      protects: [],
      protectedProperties: [],
      ink: [],
      created: Date.now(),
      updated: Date.now(),
      code: 'ANN-004',
    },
  ]

  const unresolved = getUnresolvedAnnotations(intent)
  assert.equal(unresolved.length, 3)
  assert.equal(unresolved.some((a) => a.id === 'ann1'), true)
  assert.equal(unresolved.some((a) => a.id === 'ann3'), true)
  assert.equal(unresolved.some((a) => a.id === 'ann4'), true)
  assert.equal(unresolved.some((a) => a.id === 'ann2'), false)
})
