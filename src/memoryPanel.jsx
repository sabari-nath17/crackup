// Design memory in the editor: the Design Direction card, rules by level,
// groups, tokens import and export, the rule inspector and the rule sections
// of the Screen and Annotation inspectors. Rules live in project.intent and go
// through the shared guard on every change.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@ui-sdk/react/button'
import { Trash2, ArrowUp, Upload, Download } from 'lucide-react'
import {
  ruleCategories,
  ruleLevels,
  ruleKey,
  addRule,
  setRule,
  removeRule,
  promoteRule,
  addGroup,
  setGroup,
  removeGroup,
  effectiveRules,
  ruleConflicts,
  ruleIndex,
  limits,
  projectRules,
  applyTokens,
} from './intent.ts'
import {
  swatchColor,
  tokenLimit,
  importTokens,
  importCss,
  exportTokens,
  exportCss,
  seedTypography,
  paintPattern,
  dimensionPattern,
  valueProblem,
} from './memory.ts'
import { Field, Pick, Row } from './panels'
import { B } from './ui'

const catNames = {
  colors: 'Colors',
  typography: 'Typography',
  spacing: 'Spacing',
  geometry: 'Geometry',
  layout: 'Layout',
  elevation: 'Elevation',
  motion: 'Motion',
  iconography: 'Iconography',
  accessibility: 'Accessibility',
  responsive: 'Responsive',
  component: 'Component',
  negative: 'Avoid',
}
const levelNames = {
  project: 'Project',
  group: 'Group',
  screen: 'Screen',
  component: 'Component',
  instance: 'Instance',
  region: 'Region',
  state: 'State',
}
const px = (v) => {
  const m = /^(\d+(?:\.\d+)?)(px)?$/.exec(v)
  return m ? +m[1] : null
}
const label = (r) => (r.category === 'negative' ? r.value : r.key + ' = ' + r.value)

function download(text, name, type) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.hidden = true
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

// A token in the card. Hover or focus lights its inheritors; Enter or a click opens it.
function Token({ E: e, r, children, className = '' }) {
  return (
    <button
      type="button"
      className={'token ' + className}
      data-rule={r.id}
      title={r.code + ' · ' + label(r)}
      onPointerEnter={() => e.highlightRule(r.id)}
      onPointerLeave={() => e.highlightRule(null)}
      onFocus={() => e.highlightRule(r.id)}
      onBlur={() => e.highlightRule(null)}
      onClick={() => e.openRule(r.id)}
    >
      {children}
    </button>
  )
}

/** The project's live direction at a glance, from approved project rules. */
function DirectionCard({ E: e, rules }) {
  const by = (c) => rules.filter((r) => r.category === c)
  const colors = by('colors').filter((r) => swatchColor(r.value))
  const type = by('typography')
  const spacing = by('spacing').filter((r) => dimensionPattern.test(r.value))
  const geometry = by('geometry')
  const elevation = by('elevation')
  const motion = by('motion')
  const avoid = by('negative')
  const empty =
    !colors.length &&
    !type.length &&
    !spacing.length &&
    !geometry.length &&
    !elevation.length &&
    !motion.length &&
    !avoid.length
  return (
    <section className="direction-card" aria-label="Design direction">
      <h4>Design direction</h4>
      {empty && <p>No project rules yet. Add one below, or import tokens.</p>}
      {colors.length > 0 && (
        <div className="swatches">
          {colors.map((r) => (
            <Token key={r.id} E={e} r={r} className="swatch-token">
              <span style={{ background: swatchColor(r.value) }} aria-hidden="true" />
              <small>{r.key}</small>
            </Token>
          ))}
        </div>
      )}
      {type.length > 0 && (
        <div className="type-scale">
          {type.map((r) => (
            <Token key={r.id} E={e} r={r}>
              <span style={px(r.value) ? { fontSize: Math.max(10, Math.min(36, px(r.value))) } : undefined}>
                Aa
              </span>
              <small>
                {r.key} · {r.value}
              </small>
            </Token>
          ))}
        </div>
      )}
      {spacing.length > 0 && (
        <div className="pills">
          {spacing.map((r) => (
            <Token key={r.id} E={e} r={r} className="pill">
              <i
                style={px(r.value) ? { width: Math.max(2, Math.min(96, px(r.value))) } : undefined}
                aria-hidden="true"
              />
              {r.key} {r.value}
            </Token>
          ))}
        </div>
      )}
      {(geometry.length > 0 || elevation.length > 0) && (
        <div className="pills">
          {geometry.map((r) => (
            <Token key={r.id} E={e} r={r} className="pill">
              <b
                className="radius-sample"
                style={px(r.value) != null ? { borderRadius: Math.min(24, px(r.value)) } : undefined}
                aria-hidden="true"
              />
              {r.key} {r.value}
            </Token>
          ))}
          {elevation.map((r) => (
            <Token key={r.id} E={e} r={r} className="pill">
              <b className="elevation-sample" aria-hidden="true" />
              {r.key}
            </Token>
          ))}
        </div>
      )}
      {motion.length > 0 && (
        <div className="pills">
          {motion.map((r) => (
            <Token key={r.id} E={e} r={r} className="pill">
              {r.key} {r.value}
            </Token>
          ))}
        </div>
      )}
      {avoid.length > 0 && (
        <ul className="avoid">
          {avoid.map((r) => (
            <li key={r.id}>
              <Token E={e} r={r}>
                Avoid: {r.value}
              </Token>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** One row to add a rule with sensible defaults. Enter adds, Escape clears. */
export function AddRule({ E: e, scope, compact, onAdded }) {
  const [category, setCategory] = useState('colors')
  const keyRef = useRef(),
    valueRef = useRef()
  const add = () => {
    const key = ruleKey(keyRef.current?.value || '')
    const value = (valueRef.current?.value || '').trim()
    if (category !== 'negative' && !key) return e.notify('Give the rule a name, such as brand.primary.')
    const problem = valueProblem(category, value)
    if (problem) return e.notify(problem)
    const r = e.change((i) => addRule(i, { category, key, value, scope }))
    if (!r) return
    keyRef.current && (keyRef.current.value = '')
    valueRef.current.value = ''
    onAdded?.(r)
  }
  const keys = (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault()
      add()
    } else if (ev.key === 'Escape') {
      ev.stopPropagation()
      ev.target.value = ''
    }
  }
  return (
    <div
      className={'add-rule' + (compact ? ' compact' : '')}
      role="group"
      aria-label={'Add a ' + levelNames[scope.level].toLowerCase() + ' rule'}
    >
      <label>
        Category
        <select value={category} onChange={(ev) => setCategory(ev.target.value)}>
          {ruleCategories.map((c) => (
            <option key={c} value={c}>
              {catNames[c]}
            </option>
          ))}
        </select>
      </label>
      {category !== 'negative' && (
        <label>
          Name
          <input
            ref={keyRef}
            type="text"
            aria-label="Rule name"
            maxLength={limits.ruleKey}
            placeholder="brand.primary"
            onKeyDown={keys}
          />
        </label>
      )}
      <label>
        {category === 'negative' ? 'Avoid' : 'Value'}
        <input
          ref={valueRef}
          type="text"
          aria-label={category === 'negative' ? 'What to avoid' : 'Rule value'}
          maxLength={limits.ruleValue}
          placeholder={
            category === 'negative' ? 'Drop shadows on cards' : category === 'colors' ? '#7c3aed' : '8px'
          }
          onKeyDown={keys}
        />
      </label>
      <button type="button" className="note-keep" onClick={add}>
        Add
      </button>
    </div>
  )
}

/** Effective rules for a screen or annotation, for its inspector. */
export function RuleSection({ E: e, target }) {
  if (!e.intent) return null
  const p = { ...e.project, intent: e.intent }
  const eff = effectiveRules(p, target, e.intent)
  const own = target.kind === 'screen' ? 'screen' : 'region'
  const local = Object.values(e.intent.rules).filter(
    (r) => r.scope.level === own && r.scope.target === target.id,
  )
  return (
    <div className="rule-section">
      <h4>Design rules</h4>
      {!eff.length && <p>No rules apply yet.</p>}
      <ul className="eff-rules">
        {eff.map((x) => {
          const r = e.intent.rules[x.rule]
          return (
            <li key={x.rule + x.category + x.key}>
              <Token E={e} r={r} className="eff">
                <b className={'level ' + x.scope.level}>{levelNames[x.scope.level]}</b> {label(x)}
              </Token>
              {x.overrides.length > 0 && (
                <small> overrides {x.overrides.map((o) => e.intent.rules[o]?.code).join(', ')}</small>
              )}
              {x.conflict && (
                <span className="warn-chip" role="status">
                  Conflicts with {x.conflict.map((o) => e.intent.rules[o]?.code).join(', ')}
                </span>
              )}
            </li>
          )
        })}
      </ul>
      {local.map((r) => (
        <div className="inline" key={r.id}>
          <span>
            {r.code} {label(r)}
          </span>
          <B
            name={'Promote ' + r.code + ' to project rule'}
            icon={ArrowUp}
            onClick={() => e.change((i) => promoteRule(i, r.id, 'project'))}
          />
        </div>
      ))}
      <details className="local-decision">
        <summary>Save as local decision</summary>
        <AddRule E={e} compact scope={{ level: own, target: target.id }} />
      </details>
    </div>
  )
}

/** Groups a screen belongs to, as toggles, in the Screen inspector. */
export function ScreenGroups({ E: e, frame }) {
  if (!e.intent || !e.intent.groups.length) return null
  const id = String(frame.id)
  return (
    <fieldset className="chips">
      <legend>Screen groups</legend>
      {e.intent.groups.map((g) => {
        const on = g.screens.includes(id)
        return (
          <button
            key={g.id}
            type="button"
            className={'chip' + (on ? ' on' : '')}
            aria-pressed={on}
            onClick={() =>
              e.change((i) =>
                setGroup(i, g.id, { screens: on ? g.screens.filter((s) => s !== id) : [...g.screens, id] }),
              )
            }
          >
            {g.name || 'Untitled group'}
          </button>
        )
      })}
    </fieldset>
  )
}

/** The rule inspector. */
export function RuleInspector({ E: e }) {
  const r = e.intent?.rules[e.ruleId]
  const head = useRef()
  // Entering the inspector moves keyboard focus to it.
  useEffect(() => {
    head.current?.focus({ preventScroll: true })
  }, [e.ruleId])
  if (!r) return <p>Choose a rule in Design memory.</p>
  const set = (changes) => e.change((i) => setRule(i, r.id, changes))
  const p = { ...e.project, intent: e.intent }
  const conflicts = ruleConflicts(p, e.intent).filter((c) => c.rules.includes(r.id))
  const where =
    r.scope.level === 'project'
      ? 'Project'
      : r.scope.level === 'group'
        ? 'Group ' + (e.intent.groups.find((g) => g.id === r.scope.target)?.name || '(removed)')
        : r.scope.level === 'screen'
          ? 'Screen ' + (e.intent.screens[r.scope.target]?.code || '(removed)')
          : r.scope.level === 'region'
            ? 'Region ' + (e.intent.annotations.find((a) => a.id === r.scope.target)?.code || '(removed)')
            : levelNames[r.scope.level] + ' ' + r.scope.target
  return (
    <section className="rule-inspector" aria-label="Rule">
      <h4 tabIndex={-1} ref={head}>
        <code>{r.code}</code> · {where}
        {conflicts.length > 0 && (
          <span className="warn-chip" role="status">
            {conflicts.length} conflict{conflicts.length > 1 ? 's' : ''}
          </span>
        )}
      </h4>
      <Pick
        label="Category"
        values={ruleCategories}
        labels={catNames}
        value={r.category}
        change={(category) => set({ category })}
      />
      {r.category !== 'negative' && (
        <Field
          label="Rule name"
          type="text"
          limit={limits.ruleKey}
          value={r.key}
          change={(key) => set({ key: ruleKey(key) })}
        />
      )}
      <Field
        label={r.category === 'negative' ? 'Avoid' : 'Rule value'}
        type="text"
        empty
        limit={limits.ruleValue}
        value={r.value}
        check={(v) => valueProblem(r.category, v)}
        change={(value) => set({ value })}
      />
      {r.valueRemoved && <p className="warn-chip">An imported value was unsafe and was removed.</p>}
      <Pick
        label="Status"
        values={['approved', 'proposed']}
        labels={{ approved: 'Approved', proposed: 'Proposed' }}
        value={r.status}
        change={(status) => set({ status })}
      />
      <label>
        Overrides same-level rules
        <input
          type="checkbox"
          checked={!!r.overrides}
          onChange={(ev) => set({ overrides: ev.target.checked || undefined })}
        />
      </label>
      <Field
        label="Rule note"
        type="text"
        empty
        limit={limits.notes}
        value={r.note || ''}
        change={(note) => set({ note })}
      />
      {conflicts.map((c) => (
        <span className="warn-chip" key={c.kind + c.at.target + c.key}>
          {c.category} {c.key}: {c.values.join(' vs ')}
          {c.kind === 'groups'
            ? ' across groups of ' + (e.intent.screens[c.at.target]?.code || 'a screen')
            : ''}
        </span>
      ))}
      <p>Version {r.version}</p>
      {r.history?.length > 0 && (
        <details>
          <summary>Earlier values</summary>
          <ul>
            {[...r.history].reverse().map((h) => (
              <li key={h.version}>
                v{h.version}: {h.value}
              </li>
            ))}
          </ul>
        </details>
      )}
      {r.scope.level !== 'project' && (
        <Row icon={ArrowUp} onClick={() => e.change((i) => promoteRule(i, r.id, 'project'))}>
          Promote to project rule
        </Row>
      )}
      <div className="inline">
        <Row onClick={() => e.backToRules()}>All rules</Row>
        <B
          name={'Delete ' + r.code}
          icon={Trash2}
          onClick={() => {
            e.change((i) => removeRule(i, r.id))
            e.backToRules()
          }}
        />
      </div>
    </section>
  )
}

/** The Design memory panel. */
export function MemoryPanel({ E: e }) {
  const file = useRef()
  // Whether this panel is still open, for imports that finish after a file read.
  const open = useRef(true)
  useEffect(() => {
    open.current = true
    return () => {
      open.current = false
    }
  }, [])
  const [proposed, setProposed] = useState(false)
  const [level, setLevel] = useState('project')
  const index = useMemo(
    () => (e.intent ? ruleIndex({ ...e.project, intent: e.intent }, e.intent) : null),
    [e.intent, e.items],
  )
  if (!e.intent) return <p>{e.readOnly || 'Design memory from a newer version of Crackup is read-only.'}</p>
  const p = { ...e.project, intent: e.intent }
  const all = Object.values(e.intent.rules)
  const live = new Set([...index.by.values()].flat().map((r) => r.id))
  const projectApproved = all.filter((r) => r.scope.level === 'project' && r.status === 'approved')
  const conflicts = ruleConflicts(p, e.intent)
  const conflicted = new Set(conflicts.flatMap((c) => c.rules))
  // Seeds are shown, never written, until the user adds them.
  const have = new Set(all.map((r) => r.category + '\n' + r.key))
  const seeds = seedTypography(e.project.textStyles).filter((s) => !have.has(s.category + '\n' + s.key))
  const sel = e.selected
  const frames = sel.filter((o) => o.type === 'frame')
  const scopes = [['project', 'Project', '']]
  for (const g of e.intent.groups) scopes.push(['group:' + g.id, 'Group ' + (g.name || 'untitled'), g.id])
  if (frames.length === 1)
    scopes.push([
      'screen:' + frames[0].id,
      'Screen ' + (e.intent.screens[String(frames[0].id)]?.code || ''),
      String(frames[0].id),
    ])
  if (e.selectedNote)
    scopes.push(['region:' + e.selectedNote.id, 'Region ' + e.selectedNote.code, e.selectedNote.id])
  const chosen = scopes.find(([k]) => k === level) || scopes[0]
  const scope = { level: chosen[0].split(':')[0], target: chosen[2] }
  // Export emits the resolved project decision per key, as resolution does, and
  // reports any same-level conflict it had to settle by the default order.
  const exportable = () => {
    const out = projectRules(e.intent, { proposed })
    if (out.conflicts.length)
      e.notify(
        out.conflicts.length +
          ' unsettled conflict' +
          (out.conflicts.length > 1 ? 's were' : ' was') +
          ' exported by rule order and listed in the file. Mark one rule as overriding to settle it.',
      )
    return out
  }
  const importFile = async (f) => {
    if (!f) return
    if (f.size > 4 * 1024 * 1024) return e.notify('Choose a token file under 4 MB.')
    e.notify('Importing tokens…')
    const text = await f.text()
    // Let the toast paint before parsing a large file.
    await new Promise((resolve) => setTimeout(resolve, 0))
    let result
    if (/\.css$/i.test(f.name) || /^\s*(:root|@|--|\.|\*)/.test(text)) result = importCss(text)
    else {
      let doc
      try {
        doc = JSON.parse(text)
      } catch {
        return e.notify('This file is not JSON or CSS.')
      }
      result = importTokens(doc)
    }
    await new Promise((resolve) => setTimeout(resolve, 0))
    // The read took time: commit to the editor as it is now, never the state the
    // import started from, and give up if that project or this panel has gone.
    const now = e.latest?.() || null
    if (!now || !open.current) return e.notify('Token import stopped: the sketch or panel it was for has closed.')
    // One pass, one guarded commit and its own undo step, whatever the size.
    const res = now.change((i) => {
      const out = applyTokens(i, result.rules)
      return [out, out.intent]
    })
    if (!res) return
    const parts = [
      'Imported ' + result.rules.length + ' token' + (result.rules.length === 1 ? '' : 's'),
      result.skipped.length ? 'skipped ' + result.skipped.length : '',
      result.omitted ? 'left out ' + result.omitted + ' over the ' + tokenLimit + '-token or nesting limit' : '',
    ].filter(Boolean)
    e.notify(parts.join(', ') + '.')
  }
  const levels = ruleLevels.filter((l) => all.some((r) => r.scope.level === l))
  return (
    <section className="memory-panel" aria-label="Design memory">
      <DirectionCard E={e} rules={projectApproved} />
      {seeds.length > 0 && (
        <div className="seeds">
          <p>
            From your text styles: {seeds.length} typography rule{seeds.length > 1 ? 's' : ''}.
          </p>
          <Row
            onClick={() =>
              e.change((i) => {
                let next = i
                for (const s of seeds)
                  [, next] = addRule(next, { ...s, scope: { level: 'project', target: '' } })
                return next
              })
            }
          >
            Add them as project rules
          </Row>
        </div>
      )}
      <h4>Add a rule</h4>
      <Pick
        label="Applies to"
        values={scopes.map(([k]) => k)}
        labels={Object.fromEntries(scopes.map(([k, l]) => [k, l]))}
        value={chosen[0]}
        change={setLevel}
      />
      <AddRule E={e} scope={scope} onAdded={(r) => e.openRule(r.id)} />
      {conflicts.length > 0 && (
        <p className="warn-chip" role="status">
          {conflicts.length} rule conflict{conflicts.length > 1 ? 's' : ''}
        </p>
      )}
      {levels.map((l) => (
        <div key={l} className="rule-level">
          <h4>
            {levelNames[l]} <span>({all.filter((r) => r.scope.level === l).length})</span>
          </h4>
          <ul>
            {all
              .filter((r) => r.scope.level === l)
              .map((r) => (
                <li key={r.id}>
                  <Token E={e} r={r} className="rule-row">
                    <code>{r.code}</code> {catNames[r.category]} · {label(r)}
                    {r.status === 'proposed' && <em> proposed</em>}
                    {!live.has(r.id) && r.status === 'approved' && <em> inactive</em>}
                  </Token>
                  {conflicted.has(r.id) && <span className="warn-chip">conflict</span>}
                </li>
              ))}
          </ul>
        </div>
      ))}
      <h4>Screen groups</h4>
      {e.intent.groups.map((g) => (
        <div className="inline group-row" key={g.id}>
          <input
            type="text"
            aria-label="Group name"
            defaultValue={g.name}
            key={g.name}
            maxLength={limits.groupName}
            onKeyDown={(ev) => ev.key === 'Enter' && ev.currentTarget.blur()}
            onBlur={(ev) =>
              ev.target.value !== g.name &&
              e.change((i) => setGroup(i, g.id, { name: ev.target.value.trim() }))
            }
          />
          <span>
            {g.screens.length} screen{g.screens.length === 1 ? '' : 's'}
          </span>
          <B
            name={'Delete group ' + (g.name || '')}
            icon={Trash2}
            onClick={() => e.change((i) => removeGroup(i, g.id))}
          />
        </div>
      ))}
      <Row
        onClick={() => {
          const ids = frames.map((f) => String(f.id))
          e.change((i) => addGroup(i, 'Group ' + (i.groups.length + 1), ids))
        }}
      >
        {frames.length
          ? 'New group from ' + frames.length + ' selected screen' + (frames.length > 1 ? 's' : '')
          : 'New empty group'}
      </Row>
      <h4>Tokens</h4>
      <label>
        Include proposed rules
        <input type="checkbox" checked={proposed} onChange={(ev) => setProposed(ev.target.checked)} />
      </label>
      <div className="inline token-actions">
        <Button className="row" onClick={() => file.current.click()}>
          <Upload size={16} aria-hidden="true" /> Import tokens
        </Button>
        <Button
          className="row"
          onClick={() =>
            download(
              JSON.stringify(
                (({ rules, conflicts }) => exportTokens(rules, conflicts))(exportable()),
                null,
                2,
              ) + '\n',
              (e.project.name || 'tokens') + '.tokens.json',
              'application/json',
            )
          }
        >
          <Download size={16} aria-hidden="true" /> JSON
        </Button>
        <Button
          className="row"
          onClick={() => {
            const { rules, conflicts } = exportable()
            download(exportCss(rules, conflicts), (e.project.name || 'tokens') + '.css', 'text/css')
          }}
        >
          <Download size={16} aria-hidden="true" /> CSS
        </Button>
      </div>
      <input
        ref={file}
        hidden
        type="file"
        accept=".json,.css,application/json,text/css"
        aria-label="Token file"
        onChange={(ev) => {
          importFile(ev.target.files[0])
          ev.target.value = ''
        }}
      />
    </section>
  )
}
