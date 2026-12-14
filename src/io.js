import { validIntent, canonicalProject } from './intent.ts'
const backupKey = 'crackup.projects.v1'
const recoveryKey = 'crackup.pending.v1'
let recovered

// A page can be discarded before even the first IndexedDB callback runs.
// Write only unsaved rows synchronously on exit, never during a drawing gesture.
export function checkpoint(projects, cloud = null) {
  try {
    const rows = projects.filter((p) => committed?.records.get(p.id) !== p)
    const data = JSON.stringify({ savedAt: Date.now(), cloud, ids: projects.map((p) => p.id), rows })
    localStorage.setItem(recoveryKey, data)
    recovered = data
  } catch {
    // The async write is still attempted if this exceeds localStorage quota.
  }
}

// The editor replaces each changed project immutably. Keep identity checks scoped
// to the last committed generation so another tab cannot invalidate our cache.
let committed
const projectKey = (id) => ['project', id]

function writeLibrary(store, previous, snapshot) {
  const { projects, savedAt, cloud } = snapshot
  const records = new Map(projects.map((p) => [p.id, p]))
  if (records.size !== projects.length) throw new Error('Duplicate project ID.')
  const known = previous?.generation && committed?.generation === previous.generation
  for (const id of previous?.ids ?? []) {
    if (!records.has(id)) store.delete(projectKey(id))
  }
  for (const [id, project] of records) {
    if (!known || committed.records.get(id) !== project) store.put(project, projectKey(id))
  }
  const generation = (previous?.generation ?? 0) + 1
  store.put({ savedAt, cloud, generation, ids: [...records.keys()] }, 'projects')
  return { generation, records }
}

// Keep the original DB version and metadata key. Old single-record snapshots
// migrate on the first successful save. All records and their order commit together.
function libraryTransaction(snapshot) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('crackup', 1)
    let blocked = false
    open.onupgradeneeded = () => open.result.createObjectStore('library')
    open.onblocked = () => {
      blocked = true
      reject(new Error('Another tab is blocking local storage.'))
    }
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      try {
        if (blocked) return
        const tx = db.transaction('library', snapshot ? 'readwrite' : 'readonly')
        const store = tx.objectStore('library')
        const request = store.get('projects')
        let next, rows
        if (snapshot) {
          request.onsuccess = () => {
            try {
              next = writeLibrary(store, request.result, snapshot)
            } catch (error) {
              tx.abort()
              reject(error)
            }
          }
        } else {
          // String and numeric project IDs sort below the array upper bound.
          rows = store.getAll(IDBKeyRange.bound(['project'], ['project', []]))
        }
        tx.oncomplete = () => {
          if (snapshot) {
            committed = next
            return resolve()
          }
          const meta = request.result
          if (!Array.isArray(meta?.ids)) return resolve(meta)
          const records = new Map(rows.result.map((p) => [p.id, p]))
          const projects = meta.ids.map((id) => records.get(id))
          if (projects.includes(undefined)) return reject(new Error('Incomplete project library.'))
          committed = { generation: meta.generation, records }
          resolve({ projects, savedAt: meta.savedAt, cloud: meta.cloud })
        }
        tx.onabort = () => reject(tx.error)
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}

// Serialize autosaves so a slower fallback write cannot replace a newer edit.
let pendingSave = Promise.resolve()
export async function saveProjects(projects, cloud = null) {
  if (!Array.isArray(projects)) throw new TypeError('Expected an array of projects.')
  const snapshot = { savedAt: Date.now(), projects, cloud }
  const save = pendingSave.then(async () => {
    try {
      await libraryTransaction(snapshot)
    } catch (error) {
      try {
        localStorage.setItem(backupKey, JSON.stringify(snapshot))
        return
      } catch {
        throw new Error('Could not save projects locally. Download a copy to keep your work.', {
          cause: error,
        })
      }
    }
    try {
      localStorage.removeItem(backupKey)
      if (
        recovered &&
        localStorage.getItem(recoveryKey) === recovered &&
        snapshot.savedAt > JSON.parse(recovered).savedAt
      ) {
        localStorage.removeItem(recoveryKey)
        recovered = null
      }
    } catch {
      // IndexedDB committed even if localStorage is disabled.
    }
  })
  pendingSave = save.catch(() => {})
  return save
}

export async function loadProjects() {
  return (await loadLibrary())?.projects ?? null
}

// Storage is a boundary: stored intent is repaired to the canonical shape once,
// here, so the editor can trust it. Unchanged projects keep their identity.
export async function loadLibrary() {
  const library = await readLibrary()
  return library && { ...library, projects: library.projects.map(canonicalProject) }
}

async function readLibrary() {
  await pendingSave
  const saved = await libraryTransaction().catch(() => null)
  let backup
  try {
    backup = JSON.parse(localStorage.getItem(backupKey))
  } catch {
    // Missing, corrupt, or unavailable backup.
  }
  const latest =
    Array.isArray(backup?.projects) && (!Array.isArray(saved?.projects) || backup.savedAt >= saved.savedAt)
      ? backup
      : saved
  try {
    recovered = localStorage.getItem(recoveryKey)
    const pending = JSON.parse(recovered)
    if (pending && (!latest || pending.savedAt >= latest.savedAt)) {
      const byId = new Map((latest?.projects ?? []).map((p) => [p.id, p]))
      for (const row of pending.rows) byId.set(row.id, row)
      const projects = pending.ids.map((id) => byId.get(id))
      if (!projects.includes(undefined)) return { projects, savedAt: pending.savedAt, cloud: pending.cloud }
    }
  } catch {
    // Ignore incomplete recovery records. Keep the last committed snapshot.
    recovered = null
  }
  return Array.isArray(latest?.projects) ? latest : null
}

function filename(name) {
  return (
    String(name ?? '')
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
      .trim()
      .slice(0, 100)
      .replace(/^\.+|[. ]+$/g, '') || 'Crackup'
  )
}

function download(blob, name) {
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(blob)
  link.hidden = true
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  }
}

export function downloadProject(project) {
  download(
    new Blob([JSON.stringify(project)], { type: 'application/json' }),
    filename(project.name) + '.crackup',
  )
}

const itemTypes = new Set(['frame', 'rect', 'ellipse', 'line', 'arrow', 'text', 'image', 'icon', 'ink'])
const reservedKeys = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'dangerouslySetInnerHTML',
  'srcDoc',
  'href',
  'xlinkHref',
])
const fileLimit = 100 * 1024 * 1024
// Shown only as React text or form values, never as attributes or CSS.
const plainText = new Set(['text', 'name', 'src'])

function requireValid(condition) {
  if (!condition) throw new Error('Invalid or unsupported Crackup project.')
}

function validId(id) {
  return (
    Number.isSafeInteger(id) ||
    (typeof id === 'string' && /^[\w.-]{1,128}$/.test(id) && !reservedKeys.has(id))
  )
}

// Preserve editor-specific metadata, but never pass through prototype setters,
// raw HTML, unbounded nesting, non-finite numbers, or external paint servers.
// Names and text are plain strings for React text nodes, never HTML.
function checkData(value, depth = 0) {
  requireValid(depth <= 20)
  if (Array.isArray(value)) {
    for (const child of value) checkData(child, depth + 1)
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      requireValid(!reservedKeys.has(key))
      if (key === 'src') {
        requireValid(value.type === 'image')
        checkImage(child)
      }
      if (typeof child === 'string' && !plainText.has(key)) {
        requireValid(!/url\s*\(|javascript\s*:/i.test(child))
      }
      checkData(child, depth + 1)
    }
  } else if (typeof value === 'number') {
    requireValid(Number.isFinite(value))
  }
}

// Require both a raster MIME type and matching magic bytes. In particular, a
// base64 SVG must not become importable by changing its declared media type.
export function isRaster(src) {
  try {
    checkImage(src)
    return true
  } catch {
    return false
  }
}
function checkImage(src) {
  requireValid(typeof src === 'string')
  const match = /^data:image\/(png|jpe?g|gif|webp|bmp|avif);base64,/i.exec(src)
  requireValid(match)
  const encoded = src.slice(match[0].length)
  requireValid(encoded.length >= 16 && encoded.length % 4 === 0 && /^[a-z0-9+/]+={0,2}$/i.test(encoded))
  const header = atob(encoded.slice(0, 16))
  const signatures = {
    png: /^\x89PNG\r\n\x1a\n/,
    jpg: /^\xff\xd8\xff/,
    jpeg: /^\xff\xd8\xff/,
    gif: /^GIF8[79]a/,
    webp: /^RIFF[\s\S]{4}WEBP/,
    bmp: /^BM/,
    avif: /^[\s\S]{4}ftypavi[fs]/,
  }
  requireValid(signatures[match[1].toLowerCase()].test(header))
}

/** Accept a single project, up to 100 MiB and 20,000 items. Validate its
 * identity, item types, unique IDs, bounded geometry and embedded raster data.
 * Import does not assign a new project ID or modify the saved library. */
export async function readProject(file) {
  if (file.size > fileLimit) throw new Error('Crackup project files must be 100 MB or smaller.')
  const source = await file.text()
  requireValid(source.length <= fileLimit)
  let project
  try {
    project = JSON.parse(source)
  } catch {
    throw new Error('This file is not a valid Crackup project.')
  }
  return canonicalProject(validateProject(project))
}

export function validateProject(project) {
  requireValid(validId(project?.id) && typeof project.name === 'string' && Number.isFinite(project.updated))
  requireValid(Array.isArray(project.items) && project.items.length <= 20000)
  if (project.start != null) requireValid(validId(project.start))
  if (project.settings != null) {
    requireValid(typeof project.settings === 'object' && !Array.isArray(project.settings))
    const { step, columns, rows } = project.settings
    if (step != null) requireValid(Number.isFinite(step) && step >= 4 && step <= 256)
    for (const n of [columns, rows]) if (n != null) requireValid(Number.isInteger(n) && n >= 0 && n <= 64)
    for (const c of [project.settings.background, project.settings.gridColor])
      if (c != null) requireValid(typeof c === 'string' && /^#[a-f0-9]{6}$/i.test(c))
  }
  if (project.textStyles != null)
    requireValid(
      Array.isArray(project.textStyles) &&
        project.textStyles.every(
          (s) => typeof s?.name === 'string' && s.props && typeof s.props === 'object',
        ),
    )
  for (const count of [project.guides?.rows, project.guides?.columns]) {
    if (count != null) requireValid(Number.isInteger(count) && count >= 0 && count <= 1000)
  }
  // Projects from before intent omit it. Newer schema versions are refused.
  const { intent, ...rest } = project
  checkData(rest)
  if (intent != null) checkIntent(intent, project.items)
  const ids = new Set()
  for (const item of project.items) {
    requireValid(validId(item?.id) && !ids.has(String(item.id)) && itemTypes.has(item.type))
    ids.add(String(item.id))
    requireValid([item.x, item.y, item.w, item.h].every((n) => Number.isFinite(n) && Math.abs(n) <= 1e7))
    requireValid(item.w >= 0 && item.h >= 0)
    if (item.type === 'image') requireValid(typeof item.src === 'string')
    // A non-destructive crop: [x, y, w, h] of the image box, in 0..1.
    if (item.crop != null)
      requireValid(
        item.type === 'image' &&
          Array.isArray(item.crop) &&
          item.crop.length === 4 &&
          item.crop.every((n) => Number.isFinite(n) && n >= 0 && n <= 1) &&
          item.crop[2] > 0 &&
          item.crop[3] > 0 &&
          item.crop[0] + item.crop[2] <= 1 + 1e-9 &&
          item.crop[1] + item.crop[3] <= 1 + 1e-9,
      )
    for (const key of ['link', 'group']) {
      if (item[key] != null) requireValid(validId(item[key]))
    }
    if (item.cuts != null) {
      requireValid(Array.isArray(item.cuts) && item.cuts.length <= 100000)
      for (const cut of item.cuts) {
        requireValid(
          Array.isArray(cut) &&
            (cut.length === 3 || (cut.length === 6 && cut[3] > 0)) &&
            cut.every(Number.isFinite) &&
            cut[2] >= 0,
        )
      }
    }
    if (item.type === 'ink') {
      requireValid(typeof item.d === 'string' && Number.isFinite(item.vw) && Number.isFinite(item.vh))
      requireValid(item.vw > 0 && item.vh > 0)
    }
    for (const path of [item.d, item.symbol]) {
      if (path != null)
        requireValid(typeof path === 'string' && /^[MmZzLlHhVvCcSsQqTtAaEe\d.,+\s-]*$/.test(path))
    }
    for (const key of ['name', 'text', 'font', 'icon', 'tool', 'align', 'swift', 'device']) {
      if (item[key] != null) requireValid(typeof item[key] === 'string')
    }
    for (const key of ['fill', 'stroke', 'color', 'background', 'endColor']) {
      const paint = item[key]
      if (paint != null)
        requireValid(
          typeof paint === 'string' &&
            /^(?:#[\da-f]{3,8}|[a-z]+|(?:rgb|hsl)a?\([\d\s,.%+/-]+\))$/i.test(paint),
        )
    }
    for (const key of [
      'radius',
      'strokeWidth',
      'fontSize',
      'opacity',
      'rotation',
      'art',
      'angle',
      'blur',
      'shadowX',
      'shadowY',
    ]) {
      if (item[key] != null) requireValid(Number.isFinite(item[key]) && Math.abs(item[key]) <= 1e7)
    }
  }
  return project
}

// Same guards as checkData, except that screen routes and notes are plain text
// shown only in form fields, so CSS-like words are allowed there and nowhere else.
// Plain-text fields of supported records: shown only in form fields and React
// text nodes, never as markup, attributes or CSS. Each is a string when present.
const plainFields = { annotations: { 2: ['text'], 3: ['text'] }, references: { 3: ['title'] }, links: { 3: ['note'] } }
function checkIntent(intent, items) {
  requireValid(validIntent(intent, items))
  const { screens, annotations, references, links, ...rest } = intent
  checkData(rest, 1)
  // Legacy records before migration and opaque newer ones get the generic checks.
  const v = intent.schemaVersion
  for (const [key, list] of Object.entries({ annotations, references, links })) {
    const exempt = plainFields[key][v]
    if (!exempt || !Array.isArray(list)) {
      checkData(list, 2)
      continue
    }
    for (const o of list) {
      if (o && typeof o === 'object' && !Array.isArray(o)) {
        const fields = { ...o }
        for (const k of exempt) {
          requireValid(fields[k] == null || typeof fields[k] === 'string')
          delete fields[k]
        }
        checkData(fields, 3)
      } else checkData(o, 3)
    }
  }
  if (screens && typeof screens === 'object' && !Array.isArray(screens)) {
    for (const [key, screen] of Object.entries(screens)) {
      requireValid(!reservedKeys.has(key))
      if (screen && typeof screen === 'object' && !Array.isArray(screen)) {
        const { route, notes, ...meta } = screen
        for (const v of [route, notes]) requireValid(v == null || typeof v !== 'object')
        checkData(meta, 3)
      } else checkData(screen, 3)
    }
  } else checkData(screens, 2)
}

function normalizeFamily(name) {
  return name
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .toLowerCase()
}

function* fontRules(sheet) {
  let rules
  try {
    rules = sheet.cssRules
  } catch {
    return // Browser-protected cross-origin sheet.
  }
  for (const rule of rules) {
    if (rule.type === CSSRule.FONT_FACE_RULE) yield rule
    else if (rule.styleSheet) yield* fontRules(rule.styleSheet)
    else if (rule.cssRules) yield* fontRules(rule)
  }
}

async function inlineFont(rule) {
  const src = rule.style.getPropertyValue('src')
  for (const [, path] of src.matchAll(/url\(["']?([^"')]+)["']?\)/gi)) {
    const url = new URL(path, rule.parentStyleSheet.href || document.baseURI)
    let data = url.href
    if (url.protocol !== 'data:') {
      if (url.origin !== location.origin) continue
      const response = await fetch(url, { mode: 'same-origin' })
      if (!response.ok) throw new Error('Could not load a font for export.')
      const blob = await response.blob()
      data = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob)
      })
    }
    // Keep weight ranges, style and unicode-range for variable/subset fonts.
    return rule.cssText.replace(src, 'url("' + data + '")')
  }
  return ''
}

async function exportCopy(svg) {
  const copy = svg.cloneNode(true)
  // XMLSerializer supplies the namespace itself for SVG DOM elements.
  copy.removeAttribute('xmlns')
  // Export roots may be mounted offscreen or hidden by the editor.
  copy.removeAttribute('hidden')
  copy.removeAttribute('display')
  copy.removeAttribute('visibility')
  if (copy.style.opacity === '0') copy.style.removeProperty('opacity')
  if (copy.getAttribute('opacity') === '0') copy.removeAttribute('opacity')
  copy.style.removeProperty('display')
  copy.style.removeProperty('visibility')
  copy.style.removeProperty('position')
  const families = new Set()
  const texts = copy.querySelectorAll('text, tspan')
  svg.querySelectorAll('text, tspan').forEach((node, i) => {
    if (node.isConnected) {
      const style = getComputedStyle(node)
      for (const prop of [
        'fontFamily',
        'fontSize',
        'fontWeight',
        'fontStyle',
        'letterSpacing',
        'whiteSpace',
      ]) {
        texts[i].style[prop] = style[prop]
      }
    }
    const ancestor = node.closest('[font-family]')
    const family = texts[i].style.fontFamily || ancestor?.getAttribute('font-family') || ''
    family.split(',').forEach((name) => families.add(normalizeFamily(name)))
  })
  if (families.size) {
    const fonts = []
    for (const sheet of document.styleSheets) {
      for (const rule of fontRules(sheet)) {
        if (families.has(normalizeFamily(rule.style.fontFamily))) fonts.push(inlineFont(rule))
      }
    }
    const style = document.createElementNS(svg.namespaceURI, 'style')
    style.textContent = (await Promise.all(fonts)).join('\n')
    copy.prepend(style)
  }
  return copy
}

async function rasterize(copy, { x, y, w, h, width, height }) {
  copy.setAttribute('viewBox', [x, y, w, h].join(' '))
  copy.setAttribute('preserveAspectRatio', 'none')
  copy.setAttribute('width', width)
  copy.setAttribute('height', height)
  copy.style.width = width + 'px'
  copy.style.height = height + 'px'
  const xml = new XMLSerializer().serializeToString(copy)
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }))
  const canvas = document.createElement('canvas')
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Cannot allocate a canvas. Try a smaller export.')
    context.drawImage(image, 0, 0, width, height)
    const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!png) throw new Error('Cannot encode this image. Try a smaller export.')
    return png
  } finally {
    canvas.width = canvas.height = 0
    URL.revokeObjectURL(url)
  }
}

/** Render one region at a time so only one full-size canvas is needed.
 * PDF pages use CSS pixels at 96 dpi. Scale controls raster resolution only. */
export async function exportArt(svg, regions, format, scale = 1, name = 'Crackup') {
  if (!['png', 'pdf'].includes(format) || !regions?.length || !Number.isFinite(scale) || scale <= 0) {
    throw new Error('Choose a region, format and positive export scale.')
  }
  const pages = regions.map(({ x, y, w, h, name }) => {
    if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) {
      throw new Error('Choose an export region with positive dimensions.')
    }
    const width = Math.max(1, Math.round(w * scale))
    const height = Math.max(1, Math.round(h * scale))
    if (Math.max(width, height) > 16384 || width * height > 64000000) {
      throw new Error('Export too large. Choose a smaller region or lower scale.')
    }
    if (format === 'pdf' && Math.max(w, h) * 0.75 > 14400) {
      throw new Error('This region exceeds the maximum PDF page size.')
    }
    return { x, y, w, h, width, height, name }
  })
  const copy = await exportCopy(svg)
  const base = filename(name)
  const files = Object.create(null)
  let pdf
  for (const [index, page] of pages.entries()) {
    const png = await rasterize(copy, page)
    if (format === 'png' && pages.length === 1) return download(png, base + '.png')
    const bytes = new Uint8Array(await png.arrayBuffer())
    if (format === 'png') {
      const number = String(index + 1).padStart(String(pages.length).length, '0')
      files[number + ' - ' + filename(page.name || base) + '.png'] = bytes
    } else {
      const size = [page.w * 0.75, page.h * 0.75]
      const orientation = page.w > page.h ? 'landscape' : 'portrait'
      if (!pdf) {
        const { jsPDF } = await import('jspdf')
        pdf = new jsPDF({ unit: 'pt', format: size, orientation, compress: true })
      } else {
        pdf.addPage(size, orientation)
      }
      pdf.addImage(bytes, 'PNG', 0, 0, ...size, String(index), 'FAST')
    }
  }
  if (pdf) return download(pdf.output('blob'), base + '.pdf')
  const { zipSync } = await import('fflate')
  download(new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' }), base + '.zip')
}
