// Motion storyboard: configure transitions, duration, easing, interruption, keyboard.
// Live micro-preview replays on change. Auto-generates plain-English spec.

import { useState } from 'react'
import { motionTriggers, easingCurves, interruptionBehaviors, componentStates } from '../intent.ts'

export function MotionStoryboard({ motion = [], onChange, onPreview }) {
  const [expanded, setExpanded] = useState(true)
  const [editingIndex, setEditingIndex] = useState(null)

  const handleAdd = () => {
    const newMotion = {
      trigger: 'click',
      from: 'default',
      to: 'hover',
      animation: 'fade',
      durationMs: 200,
      easing: 'ease-out',
      interruption: 'reverse',
      keyboard: '',
      reducedMotion: true,
    }
    onChange([...motion, newMotion])
    setEditingIndex(motion.length)
  }

  const handleUpdate = (index, updates) => {
    const newMotion = [...motion]
    newMotion[index] = { ...newMotion[index], ...updates }
    onChange(newMotion)
  }

  const handleDelete = (index) => {
    onChange(motion.filter((_, i) => i !== index))
    if (editingIndex === index) setEditingIndex(null)
  }

  const handlePreview = (spec) => {
    onPreview?.(spec)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Header */}
      <div style={{ padding: '16px', background: '#fff', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: expanded ? '16px' : 0,
            cursor: 'pointer',
          }}
          onClick={() => setExpanded(!expanded)}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '14px', fontWeight: '600', color: '#1f2937' }}>Motion Transitions</span>
            {motion.length > 0 && (
              <span
                style={{
                  padding: '2px 6px',
                  background: '#eff6ff',
                  color: '#1e40af',
                  fontSize: '11px',
                  borderRadius: '4px',
                  fontWeight: '500',
                }}
              >
                {motion.length}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={(e) => {
                e.stopPropagation()
                handleAdd()
              }}
              style={{
                padding: '6px 12px',
                fontSize: '13px',
                border: '1px solid #3b82f6',
                borderRadius: '6px',
                background: '#3b82f6',
                color: '#fff',
                cursor: 'pointer',
                fontWeight: '500',
              }}
            >
              + Add Transition
            </button>
            <span style={{ fontSize: '14px', color: '#6b7280' }}>{expanded ? '▼' : '▶'}</span>
          </div>
        </div>

        {expanded && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {motion.length === 0 ? (
              <div style={{ padding: '24px', textAlign: 'center', color: '#6b7280', fontSize: '14px' }}>
                No transitions defined. Click "+ Add Transition" to create one.
              </div>
            ) : (
              motion.map((spec, index) => (
                <MotionSpec
                  key={index}
                  spec={spec}
                  expanded={editingIndex === index}
                  onToggle={() => setEditingIndex(editingIndex === index ? null : index)}
                  onChange={(updates) => handleUpdate(index, updates)}
                  onDelete={() => handleDelete(index)}
                  onPreview={() => handlePreview(spec)}
                />
              ))
            )}
          </div>
        )}
      </div>

      {/* Plain-English summary */}
      {motion.length > 0 && <MotionSummary motion={motion} />}
    </div>
  )
}

function MotionSpec({ spec, expanded, onToggle, onChange, onDelete, onPreview }) {
  const summary = generatePlainEnglish(spec)

  return (
    <div style={{ padding: '12px', background: '#f9fafb', borderRadius: '6px', border: '1px solid #e5e7eb' }}>
      {/* Summary line */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          cursor: 'pointer',
        }}
        onClick={onToggle}
      >
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '13px', color: '#374151', marginBottom: '4px' }}>{summary}</div>
          <div style={{ fontSize: '11px', color: '#6b7280' }}>
            {spec.durationMs}ms · {spec.easing} · {spec.interruption}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '6px' }}>
          <button
            onClick={(e) => {
              e.stopPropagation()
              onPreview()
            }}
            style={{
              padding: '4px 8px',
              fontSize: '12px',
              border: '1px solid #3b82f6',
              borderRadius: '4px',
              background: '#eff6ff',
              color: '#1e40af',
              cursor: 'pointer',
            }}
          >
            ▶ Preview
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              onDelete()
            }}
            style={{
              padding: '4px 8px',
              fontSize: '12px',
              border: '1px solid #ef4444',
              borderRadius: '4px',
              background: '#fee2e2',
              color: '#991b1b',
              cursor: 'pointer',
            }}
          >
            Delete
          </button>
          <span style={{ fontSize: '14px', color: '#6b7280' }}>{expanded ? '▼' : '▶'}</span>
        </div>
      </div>

      {/* Detailed editor */}
      {expanded && (
        <div style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid #d1d5db' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            {/* Trigger */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '500', color: '#374151', marginBottom: '4px' }}>
                Trigger
              </label>
              <select
                value={spec.trigger}
                onChange={(e) => onChange({ trigger: e.target.value })}
                style={{
                  width: '100%',
                  padding: '6px 8px',
                  border: '1px solid #d1d5db',
                  borderRadius: '4px',
                  fontSize: '13px',
                  background: '#fff',
                }}
              >
                {motionTriggers.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            {/* From state */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '500', color: '#374151', marginBottom: '4px' }}>
                From State
              </label>
              <select
                value={spec.from}
                onChange={(e) => onChange({ from: e.target.value })}
                style={{
                  width: '100%',
                  padding: '6px 8px',
                  border: '1px solid #d1d5db',
                  borderRadius: '4px',
                  fontSize: '13px',
                  background: '#fff',
                }}
              >
                {componentStates.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            {/* To state */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '500', color: '#374151', marginBottom: '4px' }}>
                To State
              </label>
              <select
                value={spec.to}
                onChange={(e) => onChange({ to: e.target.value })}
                style={{
                  width: '100%',
                  padding: '6px 8px',
                  border: '1px solid #d1d5db',
                  borderRadius: '4px',
                  fontSize: '13px',
                  background: '#fff',
                }}
              >
                {componentStates.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            {/* Animation */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '500', color: '#374151', marginBottom: '4px' }}>
                Animation
              </label>
              <input
                type="text"
                value={spec.animation}
                onChange={(e) => onChange({ animation: e.target.value })}
                placeholder="fade, slide, expand..."
                style={{
                  width: '100%',
                  padding: '6px 8px',
                  border: '1px solid #d1d5db',
                  borderRadius: '4px',
                  fontSize: '13px',
                }}
              />
            </div>

            {/* Duration */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '500', color: '#374151', marginBottom: '4px' }}>
                Duration (ms)
              </label>
              <input
                type="range"
                min="50"
                max="1000"
                step="50"
                value={spec.durationMs}
                onChange={(e) => onChange({ durationMs: Number(e.target.value) })}
                style={{ width: '100%' }}
              />
              <div style={{ fontSize: '11px', color: '#6b7280', textAlign: 'center', marginTop: '2px' }}>
                {spec.durationMs}ms
              </div>
            </div>

            {/* Easing */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '500', color: '#374151', marginBottom: '4px' }}>
                Easing
              </label>
              <select
                value={spec.easing}
                onChange={(e) => onChange({ easing: e.target.value })}
                style={{
                  width: '100%',
                  padding: '6px 8px',
                  border: '1px solid #d1d5db',
                  borderRadius: '4px',
                  fontSize: '13px',
                  background: '#fff',
                }}
              >
                {easingCurves.map((e) => (
                  <option key={e} value={e}>
                    {e}
                  </option>
                ))}
              </select>
            </div>

            {/* Interruption */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '500', color: '#374151', marginBottom: '4px' }}>
                If Interrupted
              </label>
              <select
                value={spec.interruption}
                onChange={(e) => onChange({ interruption: e.target.value })}
                style={{
                  width: '100%',
                  padding: '6px 8px',
                  border: '1px solid #d1d5db',
                  borderRadius: '4px',
                  fontSize: '13px',
                  background: '#fff',
                }}
              >
                {interruptionBehaviors.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            {/* Keyboard */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '500', color: '#374151', marginBottom: '4px' }}>
                Keyboard Trigger
              </label>
              <input
                type="text"
                value={spec.keyboard || ''}
                onChange={(e) => onChange({ keyboard: e.target.value })}
                placeholder="Enter, Space, Escape..."
                style={{
                  width: '100%',
                  padding: '6px 8px',
                  border: '1px solid #d1d5db',
                  borderRadius: '4px',
                  fontSize: '13px',
                }}
              />
            </div>

            {/* Reduced motion */}
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={spec.reducedMotion}
                  onChange={(e) => onChange({ reducedMotion: e.target.checked })}
                  style={{ cursor: 'pointer' }}
                />
                <span style={{ fontSize: '13px', color: '#374151' }}>
                  Honor prefers-reduced-motion (instant state swap)
                </span>
              </label>
            </div>

            {/* Navigate to */}
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '500', color: '#374151', marginBottom: '4px' }}>
                Navigate to Screen (optional)
              </label>
              <input
                type="text"
                value={spec.navigatesTo || ''}
                onChange={(e) => onChange({ navigatesTo: e.target.value })}
                placeholder="SCR-001"
                style={{
                  width: '100%',
                  padding: '6px 8px',
                  border: '1px solid #d1d5db',
                  borderRadius: '4px',
                  fontSize: '13px',
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function MotionSummary({ motion }) {
  return (
    <div style={{ padding: '16px', background: '#eff6ff', border: '1px solid #3b82f6', borderRadius: '8px' }}>
      <div style={{ fontSize: '13px', fontWeight: '600', color: '#1e40af', marginBottom: '12px' }}>
        Motion Specification (Plain English)
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {motion.map((spec, i) => (
          <div key={i} style={{ fontSize: '13px', color: '#374151', lineHeight: '1.5' }}>
            • {generatePlainEnglish(spec)}
          </div>
        ))}
      </div>
    </div>
  )
}

function generatePlainEnglish(spec) {
  const parts = []

  // Trigger
  parts.push(`On ${spec.trigger}`)

  // Transition
  parts.push(`transition from "${spec.from}" to "${spec.to}"`)

  // Animation
  if (spec.animation) {
    parts.push(`using ${spec.animation}`)
  }

  // Duration and easing
  parts.push(`over ${spec.durationMs}ms with ${spec.easing}`)

  // Interruption
  if (spec.interruption !== 'jump') {
    parts.push(`(${spec.interruption} if interrupted)`)
  }

  // Keyboard
  if (spec.keyboard) {
    parts.push(`or press ${spec.keyboard}`)
  }

  // Reduced motion
  if (spec.reducedMotion) {
    parts.push(`— instant if reduced motion preferred`)
  }

  // Navigation
  if (spec.navigatesTo) {
    parts.push(`then navigate to ${spec.navigatesTo}`)
  }

  return parts.join(' ')
}
