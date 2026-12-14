// State matrix: all component states with per-state instructions and references.
// Shows which states are available and allows switching between them.

import { componentStates } from '../intent.ts'

const STATE_CATEGORIES = [
  { name: 'Standard', states: ['default', 'hover', 'pressed', 'focused'] },
  { name: 'Availability', states: ['enabled', 'disabled'] },
  { name: 'Data', states: ['loading', 'populated', 'empty', 'error'] },
  { name: 'Selection', states: ['selected', 'unselected', 'indeterminate'] },
  { name: 'Expansion', states: ['collapsed', 'expanded'] },
  { name: 'Forms', states: ['valid', 'invalid', 'submitting', 'completed'] },
  { name: 'Navigation', states: ['active', 'inactive'] },
  { name: 'Visibility', states: ['hidden', 'entering', 'visible', 'exiting'] },
  { name: 'Theme', states: ['light', 'dark'] },
  { name: 'Responsive', states: ['desktop', 'tablet', 'mobile'] },
]

export function StateMatrix({ currentState, states, onChange, onStateSpecChange }) {
  const handleStateClick = (state) => {
    onChange(state)
  }

  const handleInstructionChange = (state, instruction) => {
    onStateSpecChange(state, { ...states[state], instruction })
  }

  const handleRefsChange = (state, refs) => {
    onStateSpecChange(state, { ...states[state], refs })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* State switcher */}
      <div style={{ padding: '16px', background: '#fff', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
        <div style={{ fontSize: '14px', fontWeight: '600', color: '#1f2937', marginBottom: '12px' }}>
          Component States
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {STATE_CATEGORIES.map((category) => (
            <div key={category.name}>
              <div style={{ fontSize: '12px', fontWeight: '500', color: '#6b7280', marginBottom: '6px' }}>
                {category.name}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {category.states.map((state) => {
                  const isActive = currentState === state
                  const hasSpec = states[state] && (states[state].instruction || states[state].refs?.length > 0)
                  return (
                    <button
                      key={state}
                      onClick={() => handleStateClick(state)}
                      style={{
                        padding: '6px 12px',
                        fontSize: '13px',
                        border: `1px solid ${isActive ? '#3b82f6' : hasSpec ? '#f59e0b' : '#d1d5db'}`,
                        borderRadius: '6px',
                        background: isActive ? '#3b82f6' : hasSpec ? '#fffbeb' : '#fff',
                        color: isActive ? '#fff' : '#374151',
                        cursor: 'pointer',
                        fontWeight: isActive ? '500' : '400',
                        position: 'relative',
                      }}
                      title={hasSpec ? 'Has custom spec' : ''}
                    >
                      {state}
                      {hasSpec && !isActive && (
                        <span
                          style={{
                            position: 'absolute',
                            top: '2px',
                            right: '2px',
                            width: '6px',
                            height: '6px',
                            borderRadius: '50%',
                            background: '#f59e0b',
                          }}
                        />
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Current state spec */}
      <StateSpec
        state={currentState}
        spec={states[currentState] || {}}
        onInstructionChange={(instruction) => handleInstructionChange(currentState, instruction)}
        onRefsChange={(refs) => handleRefsChange(currentState, refs)}
      />
    </div>
  )
}

function StateSpec({ state, spec, onInstructionChange, onRefsChange }) {
  const { instruction = '', refs = [] } = spec

  return (
    <div style={{ padding: '16px', background: '#fff', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
      <div style={{ fontSize: '14px', fontWeight: '600', color: '#1f2937', marginBottom: '12px' }}>
        State: <span style={{ color: '#3b82f6' }}>{state}</span>
      </div>

      {/* Instruction */}
      <div style={{ marginBottom: '12px' }}>
        <label style={{ display: 'block', fontSize: '13px', fontWeight: '500', color: '#374151', marginBottom: '6px' }}>
          Instruction for this state
        </label>
        <textarea
          value={instruction}
          onChange={(e) => onInstructionChange(e.target.value)}
          placeholder={`Describe what should happen in the "${state}" state...`}
          rows={3}
          style={{
            width: '100%',
            padding: '8px 10px',
            border: '1px solid #d1d5db',
            borderRadius: '4px',
            fontSize: '14px',
            fontFamily: 'inherit',
            outline: 'none',
            resize: 'vertical',
          }}
        />
      </div>

      {/* Reference links */}
      <div>
        <label style={{ display: 'block', fontSize: '13px', fontWeight: '500', color: '#374151', marginBottom: '6px' }}>
          Reference codes (comma-separated)
        </label>
        <input
          type="text"
          value={refs.join(', ')}
          onChange={(e) => {
            const newRefs = e.target.value
              .split(',')
              .map((r) => r.trim())
              .filter((r) => r)
            onRefsChange(newRefs)
          }}
          placeholder="REF-001, REF-002"
          style={{
            width: '100%',
            padding: '8px 10px',
            border: '1px solid #d1d5db',
            borderRadius: '4px',
            fontSize: '14px',
            outline: 'none',
          }}
        />
        <div style={{ marginTop: '4px', fontSize: '12px', color: '#6b7280' }}>
          Link references to this specific state (e.g., hover examples, error patterns)
        </div>
      </div>
    </div>
  )
}

// Summary of configured states
export function StatesSummary({ states }) {
  const configured = Object.entries(states || {}).filter(
    ([_, spec]) => spec.instruction || spec.refs?.length > 0
  )

  if (configured.length === 0) {
    return (
      <div style={{ padding: '12px', background: '#f9fafb', borderRadius: '6px', fontSize: '13px', color: '#6b7280' }}>
        No states configured. Click a state above to add instructions or references.
      </div>
    )
  }

  return (
    <div style={{ padding: '12px', background: '#eff6ff', border: '1px solid #3b82f6', borderRadius: '6px' }}>
      <div style={{ fontSize: '12px', fontWeight: '600', color: '#1e40af', marginBottom: '8px' }}>
        {configured.length} state{configured.length !== 1 ? 's' : ''} configured:
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {configured.map(([state, _]) => (
          <span
            key={state}
            style={{
              padding: '4px 8px',
              background: '#dbeafe',
              color: '#1e40af',
              fontSize: '12px',
              borderRadius: '4px',
              fontWeight: '500',
            }}
          >
            {state}
          </span>
        ))}
      </div>
    </div>
  )
}
