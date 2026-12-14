// Targeted property editor: shows original props vs user modifications.
// Only exports the diff (overrides), not the full props.

import { useState } from 'react'

export function PropertyEditor({ component, propSchema, originalProps, overrides, onChange }) {
  const [expanded, setExpanded] = useState(true)

  const currentProps = { ...originalProps, ...overrides }
  const hasChanges = Object.keys(overrides).length > 0

  const handleChange = (key, value) => {
    const newOverrides = { ...overrides }

    // If value matches original, remove from overrides
    if (JSON.stringify(value) === JSON.stringify(originalProps[key])) {
      delete newOverrides[key]
    } else {
      newOverrides[key] = value
    }

    onChange(newOverrides)
  }

  const handleReset = (key) => {
    const newOverrides = { ...overrides }
    delete newOverrides[key]
    onChange(newOverrides)
  }

  const handleResetAll = () => {
    onChange({})
  }

  return (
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
          <span style={{ fontSize: '14px', fontWeight: '600', color: '#1f2937' }}>Properties</span>
          {hasChanges && (
            <span
              style={{
                padding: '2px 6px',
                background: '#dbeafe',
                color: '#1e40af',
                fontSize: '11px',
                borderRadius: '4px',
                fontWeight: '500',
              }}
            >
              {Object.keys(overrides).length} modified
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          {hasChanges && (
            <button
              style={{
                padding: '4px 8px',
                fontSize: '12px',
                border: '1px solid #d1d5db',
                borderRadius: '4px',
                background: '#fff',
                color: '#374151',
                cursor: 'pointer',
              }}
              onClick={(e) => {
                e.stopPropagation()
                handleResetAll()
              }}
            >
              Reset all
            </button>
          )}
          <span style={{ fontSize: '14px', color: '#6b7280' }}>{expanded ? '▼' : '▶'}</span>
        </div>
      </div>

      {expanded && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {propSchema.map((spec) => (
            <PropField
              key={spec.key}
              spec={spec}
              value={currentProps[spec.key]}
              original={originalProps[spec.key]}
              modified={overrides.hasOwnProperty(spec.key)}
              onChange={(value) => handleChange(spec.key, value)}
              onReset={() => handleReset(spec.key)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function PropField({ spec, value, original, modified, onChange, onReset }) {
  const [focused, setFocused] = useState(false)

  const renderInput = () => {
    switch (spec.type) {
      case 'string':
        return (
          <input
            type="text"
            value={value || ''}
            onChange={(e) => onChange(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={spec.label}
            style={{
              width: '100%',
              padding: '8px 10px',
              border: `1px solid ${focused ? '#3b82f6' : modified ? '#f59e0b' : '#d1d5db'}`,
              borderRadius: '4px',
              fontSize: '14px',
              outline: 'none',
              background: modified ? '#fffbeb' : '#fff',
            }}
          />
        )

      case 'number':
        return (
          <input
            type="number"
            value={value ?? ''}
            onChange={(e) => onChange(Number(e.target.value))}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            min={spec.min}
            max={spec.max}
            style={{
              width: '100%',
              padding: '8px 10px',
              border: `1px solid ${focused ? '#3b82f6' : modified ? '#f59e0b' : '#d1d5db'}`,
              borderRadius: '4px',
              fontSize: '14px',
              outline: 'none',
              background: modified ? '#fffbeb' : '#fff',
            }}
          />
        )

      case 'boolean':
        return (
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={!!value}
              onChange={(e) => onChange(e.target.checked)}
              style={{ cursor: 'pointer' }}
            />
            <span style={{ fontSize: '14px', color: '#374151' }}>Enabled</span>
          </label>
        )

      case 'select':
        return (
          <select
            value={value || spec.default}
            onChange={(e) => onChange(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            style={{
              width: '100%',
              padding: '8px 10px',
              border: `1px solid ${focused ? '#3b82f6' : modified ? '#f59e0b' : '#d1d5db'}`,
              borderRadius: '4px',
              fontSize: '14px',
              outline: 'none',
              background: modified ? '#fffbeb' : '#fff',
              cursor: 'pointer',
            }}
          >
            {spec.options?.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        )

      case 'json':
        return (
          <textarea
            value={typeof value === 'string' ? value : JSON.stringify(value, null, 2)}
            onChange={(e) => {
              try {
                onChange(JSON.parse(e.target.value))
              } catch {
                // Keep editing even if invalid JSON
              }
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            rows={3}
            style={{
              width: '100%',
              padding: '8px 10px',
              border: `1px solid ${focused ? '#3b82f6' : modified ? '#f59e0b' : '#d1d5db'}`,
              borderRadius: '4px',
              fontSize: '12px',
              fontFamily: 'monospace',
              outline: 'none',
              background: modified ? '#fffbeb' : '#fff',
              resize: 'vertical',
            }}
          />
        )

      default:
        return null
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
        <label style={{ fontSize: '13px', fontWeight: '500', color: '#374151' }}>{spec.label}</label>
        {modified && (
          <button
            onClick={onReset}
            style={{
              padding: '2px 6px',
              fontSize: '11px',
              border: '1px solid #d1d5db',
              borderRadius: '4px',
              background: '#fff',
              color: '#6b7280',
              cursor: 'pointer',
            }}
            title={`Reset to: ${JSON.stringify(original)}`}
          >
            Reset
          </button>
        )}
      </div>
      {renderInput()}
      {modified && (
        <div style={{ marginTop: '4px', fontSize: '11px', color: '#6b7280', fontFamily: 'monospace' }}>
          Original: {JSON.stringify(original)}
        </div>
      )}
    </div>
  )
}

// Delta summary: what changed
export function PropDelta({ originalProps, overrides }) {
  const changes = Object.keys(overrides)
  if (changes.length === 0) return null

  return (
    <div style={{ padding: '12px', background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: '6px' }}>
      <div style={{ fontSize: '12px', fontWeight: '600', color: '#92400e', marginBottom: '8px' }}>
        Modified properties ({changes.length}):
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        {changes.map((key) => (
          <div key={key} style={{ fontSize: '11px', fontFamily: 'monospace', color: '#374151' }}>
            <span style={{ color: '#ef4444' }}>- {key}: {JSON.stringify(originalProps[key])}</span>
            <br />
            <span style={{ color: '#10b981' }}>+ {key}: {JSON.stringify(overrides[key])}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
