import React, { memo, startTransition, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpFromLine,
  ChevronRight,
  Cloud,
  CloudCheck,
  CloudAlert,
  Clock3,
  Compass,
  Copy,
  Download,
  Ellipsis,
  FilePenLine,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Grid2X2,
  List,
  Mountain,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SearchX,
  Tablet,
  Trash2,
  X,
} from 'lucide-react'
import { project, uid, box } from './model'
import { Scene } from './art'
import { trails } from './seed'
import { createDemo } from './demo.js'
import { downloadProject, readProject } from './io'
import './projects.css'

const nameOrder = new Intl.Collator(undefined, { numeric: true })
const byName = (a, b) => nameOrder.compare(a.name, b.name)
const locationOf = (p) => p.folderId ?? null
const activity = (p) => Math.max(p.updated, p.openedAt || 0)
const sections = [
  ['Recents', Clock3],
  ['Browse', FolderOpen],
  ['Trash', Trash2],
]

function uniqueName(base, entries, parent) {
  const names = new Set(entries.filter((p) => !p.deleted && locationOf(p) === parent).map((p) => p.name))
  let name = base
  for (let i = 2; names.has(name); i++) name = base + ' ' + i
  return name
}

// Folders are empty project records in the same saved library. Index the live
// hierarchy once so moves and folder copies can check ancestry without recursion.
function indexLibrary(projects) {
  const active = projects.filter((p) => !p.deleted)
  const folders = active.filter((p) => p.isFolder)
  const byId = new Map(folders.map((p) => [p.id, p]))
  const paths = new Map()
  for (const folder of folders) {
    const path = []
    const seen = new Set()
    for (let p = folder; p && !seen.has(p.id); p = byId.get(p.folderId)) {
      seen.add(p.id)
      path.unshift(p)
    }
    paths.set(folder.id, path)
  }
  const pathOf = (p) => paths.get(p?.folderId) ?? []
  const pathName = (p) =>
    paths
      .get(p.id)
      .map((f) => f.name)
      .join(' / ')
  folders.sort((a, b) => pathName(a).localeCompare(pathName(b), undefined, { numeric: true }))
  const counts = new Map()
  for (const p of active) counts.set(p.folderId, (counts.get(p.folderId) ?? 0) + 1)
  return { active, folders, byId, pathOf, pathName, counts }
}

// Keep all project names and actions focusable, but mount full SVG scenes only
// for nearby cards. A single observer handles scrolling, filtering and reflow.
function createPreviewWatcher() {
  const listeners = new Map()
  let observer
  return (node, setVisible) => {
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }
    observer ??= new IntersectionObserver(
      (entries) => {
        startTransition(() => {
          for (const entry of entries) listeners.get(entry.target)?.(entry.isIntersecting)
        })
      },
      { root: node.closest('.pr-scroll'), rootMargin: '150px 0px' },
    )
    listeners.set(node, setVisible)
    observer.observe(node)
    return () => {
      listeners.delete(node)
      observer.unobserve(node)
    }
  }
}

function Artwork({ items, id }) {
  const { x, y, w, h } = box(items)
  const pad = Math.max(6, Math.max(w, h) * 0.06)
  return (
    <svg aria-hidden="true" viewBox={[x - pad, y - pad, w + pad * 2, h + pad * 2].join(' ')}>
      <Scene items={items} scope={id} />
    </svg>
  )
}

const Preview = memo(function Preview({ items, id, isFolder, watch }) {
  const ref = useRef(null)
  const [visible, setVisible] = useState(false)
  const hasArtwork = !isFolder && items.length > 0
  useLayoutEffect(() => {
    if (hasArtwork) return watch(ref.current, setVisible)
  }, [hasArtwork, watch])
  return (
    <span className="pr-preview" ref={ref}>
      {isFolder ? (
        <Folder className="pr-folder-icon" strokeWidth={1.2} />
      ) : !items.length ? (
        <FilePenLine className="pr-blank" strokeWidth={1.3} />
      ) : visible ? (
        <Artwork items={items} id={id} />
      ) : null}
    </span>
  )
})

function Modal({ title, anchor, close, children }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    if (anchor) {
      dialog.style.left =
        'clamp(8px, ' +
        (anchor.right - dialog.offsetWidth) +
        'px, calc(100vw - ' +
        (dialog.offsetWidth + 8) +
        'px))'
      dialog.style.top =
        'clamp(8px, ' + (anchor.bottom + 4) + 'px, calc(100dvh - ' + (dialog.offsetHeight + 8) + 'px))'
    }
    dialog.querySelector('input')?.select()
    return () => dialog.close()
  }, [anchor])

  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={anchor ? 'pr-menu' : 'pr-modal'}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div>
        {!anchor && <h2>{title}</h2>}
        {children}
      </div>
    </dialog>
  )
}

function NameForm({ initial, save, close, creating }) {
  const [value, setValue] = useState(initial)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (value.trim()) save(value.trim())
      }}
    >
      <input aria-label="Name" value={value} onChange={(e) => setValue(e.target.value)} required />
      <footer>
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button className="pr-primary" disabled={!value.trim()}>
          {creating ? 'Create' : 'Save'}
        </button>
      </footer>
    </form>
  )
}

const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
function modified(time) {
  if (!Number.isFinite(time) || Math.abs(time) > 8.64e15) return 'Unknown date'
  const age = Date.now() - time
  if (age >= 0 && age < 60000) return 'Just now'
  if (age >= 0 && age < 3600000) return Math.floor(age / 60000) + ' min ago'
  if (age >= 0 && age < 86400000) return Math.floor(age / 3600000) + ' hr ago'
  return dateFormat.format(time)
}

function SyncButton({ cloud }) {
  const [shown, show] = useState(false)
  const [key, input] = useState('')
  const [copied, copy] = useState(false)
  const [reveal, display] = useState(false)
  const [deleting, confirm] = useState(false)
  const { account, busy, message, error, conflict, run } = cloud
  const Icon = error || conflict ? CloudAlert : account ? CloudCheck : Cloud
  function close() {
    if (busy) return
    show(false)
    input('')
    copy(false)
    display(false)
    confirm(false)
  }
  return (
    <>
      <button
        aria-label="Cloud sync"
        title={message || 'Cloud sync'}
        className={'pr-sync' + (error || conflict ? ' issue' : account ? ' connected' : '')}
        onClick={() => show(true)}
      >
        <Icon />
        <span>
          {busy ? 'Syncing…' : error || conflict ? 'Sync paused' : account ? 'Connected' : 'Cloud sync'}
        </span>
      </button>
      {shown && (
        <Modal title="Cloud sync" close={close}>
          <div className="sync-options">
            {message && (
              <p role="status" className={error || conflict ? 'issue' : 'sync-info'}>
                {message}
              </p>
            )}
            {!account ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (key.trim()) run('join', key)
                }}
              >
                <p>
                  Sync your sketches, folders and trash across devices. Projects stay available offline. Each
                  library can use up to 4 MB after compression.
                </p>
                <button type="button" className="pr-primary" disabled={busy} onClick={() => run('create')}>
                  Create cloud library
                </button>
                <label htmlFor="key">Already have a sync key?</label>
                <input
                  id="key"
                  type="password"
                  autoComplete="off"
                  placeholder="Paste sync key"
                  value={key}
                  onChange={(e) => input(e.target.value)}
                />
                <p>
                  Connecting adds your local projects to that library. Different versions are kept as copies.
                </p>
                <button type="submit" disabled={busy || !key.trim()}>
                  Connect and merge
                </button>
              </form>
            ) : (
              <>
                <p>
                  Anyone with this key can read, change or remove your cloud library. Store it privately. Lost
                  keys can’t be recovered.
                </p>
                <input
                  aria-label="Sync key"
                  readOnly
                  value={account.code}
                  type={reveal ? 'text' : 'password'}
                  onFocus={(e) => e.target.select()}
                />
                <div className="sync-line">
                  <button onClick={() => display(!reveal)}>{reveal ? 'Hide key' : 'Show key'}</button>
                  <button
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(account.code)
                        copy(true)
                      } catch {
                        display(true)
                      }
                    }}
                  >
                    {copied ? 'Copied' : 'Copy key'}
                  </button>
                </div>
                <button
                  className="pr-primary"
                  disabled={busy}
                  onClick={() => run(conflict ? 'merge' : 'sync')}
                >
                  {conflict ? 'Keep both versions' : 'Sync now'}
                </button>
                <p>Disconnecting keeps your local projects. Save the key first if you want to reconnect.</p>
                <div className="sync-line">
                  <button
                    disabled={busy}
                    onClick={() => {
                      run('disconnect')
                      close()
                    }}
                  >
                    Disconnect
                  </button>
                  <button disabled={busy} className="issue" onClick={() => confirm(!deleting)}>
                    {deleting ? 'Cancel removal' : 'Remove cloud data'}
                  </button>
                </div>
                {deleting && (
                  <>
                    <p>This removes the online copy for all devices. Local projects will remain.</p>
                    <button
                      className="issue"
                      disabled={busy}
                      onClick={() => {
                        confirm(false)
                        run('delete')
                      }}
                    >
                      Confirm removal
                    </button>
                  </>
                )}
              </>
            )}
          </div>
          <footer>
            <button disabled={busy} onClick={close}>
              Done
            </button>
          </footer>
        </Modal>
      )}
    </>
  )
}

export default function Projects({ projects, setProjects, open, notify, cloud, pairOnOpen, setPairOnOpen, startTour }) {
  const [section, setSection] = useState('Recents')
  const [folderId, setFolderId] = useState(null)
  const [query, setQuery] = useState('')
  const [list, setList] = useState(false)
  const [dialog, setDialog] = useState(null)
  const input = useRef(null)
  const scroll = useRef(null)
  const watch = useMemo(createPreviewWatcher, [])
  const { active, folders, byId, pathOf, pathName, counts } = useMemo(
    () => indexLibrary(projects),
    [projects],
  )
  const folder = byId.get(folderId)
  const parent = folder?.id ?? null
  const trash = section === 'Trash'
  const search = query.toLocaleLowerCase().trim()
  const deleted = projects.filter((p) => p.deleted && !p.deletedBy)
  const target = dialog?.target
  const title = search ? 'Search results' : (folder?.name ?? section)

  let visible
  if (search || trash) {
    visible = (trash ? deleted : active)
      .filter((p) => p.name.toLocaleLowerCase().includes(search))
      .sort((a, b) => (b.deletedAt ?? b.updated) - (a.deletedAt ?? a.updated))
  } else if (section === 'Recents') {
    visible = active.filter((p) => !p.isFolder).sort((a, b) => activity(b) - activity(a))
  } else {
    visible = active
      .filter((p) => locationOf(p) === parent)
      .sort((a, b) => Number(!!b.isFolder) - Number(!!a.isFolder) || byName(a, b))
  }

  const close = () => setDialog(null)
  function navigate(next, id = null) {
    if (next === 'Trash') setPairOnOpen(false)
    setSection(next)
    setFolderId(id)
    setQuery('')
    scroll.current.scrollTop = 0
    close()
  }

  // example: '' for a blank sketch, 'demo' or 'trails' for a sample.
  async function create(example = '') {
    close()
    let p
    try {
      p = example === 'demo' ? await createDemo() : example ? trails() : project('Untitled', [])
    } catch (err) {
      return notify('Could not create the demo: ' + err.message)
    }
    open({ ...p, name: uniqueName(p.name, projects, parent), folderId: parent })
  }

  async function upload(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    try {
      const saved = await readProject(file)
      // Only import the drawing. Library metadata belongs to the destination.
      const { isFolder, deleted, deletedBy, deletedAt, openedAt, ...drawing } = saved
      const name = uniqueName(drawing.name.trim() || 'Untitled', projects, parent)
      open({ ...drawing, id: uid(), name, updated: Date.now(), folderId: parent })
    } catch (error) {
      notify(error.message || 'Could not import this sketch.')
    }
  }

  function newFolder() {
    setDialog({ type: 'folder' })
  }

  function saveName(name) {
    if (!target) {
      const next = { ...project(name, []), isFolder: true, folderId: parent }
      setProjects((prev) => [...prev, next])
      navigate('Browse', next.id)
    } else {
      change({ name })
      setQuery('')
    }
    close()
  }

  function change(patch) {
    const updated = Date.now()
    setProjects((prev) => prev.map((p) => (p.id === target.id ? { ...p, updated, ...patch } : p)))
    close()
  }

  function contains(p) {
    return p.id === target.id || (target.isFolder && pathOf(p).some((f) => f.id === target.id))
  }

  function duplicate() {
    const source = active.filter(contains)
    const ids = new Map(source.map((p) => [p.id, uid()]))
    const name = uniqueName(target.name + ' copy', projects, locationOf(target))
    const copies = source.map((p) => ({
      ...structuredClone(p),
      id: ids.get(p.id),
      updated: Date.now(),
      name: p === target ? name : p.name,
      folderId: p === target ? locationOf(p) : ids.get(p.folderId),
    }))
    setProjects((prev) => [...prev, ...copies])
    close()
    notify('Duplicated “' + target.name + '”')
  }

  // Mark descendants with the root's ID. Items already in Trash stay separate.
  function discard() {
    const deletedAt = Date.now()
    setProjects((prev) =>
      prev.map((p) =>
        !p.deleted && contains(p)
          ? { ...p, deleted: true, deletedAt, deletedBy: p.id === target.id ? null : target.id }
          : p,
      ),
    )
    if (folder && contains(folder)) navigate('Browse')
    close()
    notify('Moved to Trash')
  }

  function inBatch(p) {
    return p.id === target.id || p.deletedBy === target.id
  }

  function restore() {
    const updated = Date.now()
    setProjects((prev) =>
      prev.map((p) => {
        if (!inBatch(p)) return p
        const { deleted, deletedAt, deletedBy, ...rest } = p
        if (p.id === target.id && !byId.has(p.folderId)) rest.folderId = null
        return { ...rest, updated }
      }),
    )
    close()
    notify('Restored “' + target.name + '”')
  }

  function move(to) {
    change({ folderId: to })
    navigate('Browse', to)
    notify('Moved to ' + (byId.get(to)?.name ?? 'Browse'))
  }

  function options(e, p) {
    e.preventDefault()
    setDialog({ type: 'menu', target: p, anchor: e.currentTarget.getBoundingClientRect() })
  }

  function subtitle(p) {
    const count = counts.get(p.id) ?? 0
    if (p.deleted) return 'Deleted · ' + modified(p.deletedAt ?? p.updated)
    const location = (search || section === 'Recents') && byId.get(p.folderId)
    const info = p.isFolder
      ? count + (count === 1 ? ' item' : ' items')
      : modified(section === 'Recents' ? activity(p) : p.updated)
    return location ? location.name + ' · ' + info : info
  }

  const empty = search
    ? 'No matches found'
    : trash
      ? 'Trash is empty'
      : folder
        ? 'This folder is empty'
        : 'No sketches yet'
  return (
    <div className="projects">
      <aside>
        <div className="pr-brand">
          <img src="/icon.svg" alt="" />
          Crackup
        </div>
        <nav aria-label="Library">
          {sections.map(([name, Icon]) => (
            <button
              key={name}
              aria-current={section === name && !folder ? 'page' : undefined}
              onClick={() => navigate(name)}
            >
              <Icon />
              {name}
            </button>
          ))}
        </nav>
        <div className="pr-folders">
          <div className="pr-caption">
            Folders
            {!!folders.length && (
              <button title="New folder" aria-label="New folder" onClick={newFolder}>
                <FolderPlus />
              </button>
            )}
          </div>
          <nav aria-label="Folders">
            {folders.map((f) => (
              <button
                key={f.id}
                style={{ paddingLeft: 12 + 15 * Math.min(pathOf(f).length, 6) }}
                title={pathName(f)}
                aria-current={parent === f.id ? 'page' : undefined}
                onClick={() => navigate('Browse', f.id)}
                onContextMenu={(e) => options(e, f)}
              >
                <Folder />
                <span>{f.name}</span>
              </button>
            ))}
            {!folders.length && (
              <button onClick={newFolder}>
                <Plus />
                Create folder
              </button>
            )}
          </nav>
        </div>
        <button
          className="pr-example"
          title="New example sketch"
          aria-label="New example sketch"
          aria-haspopup="dialog"
          onClick={(e) => setDialog({ type: 'examples', anchor: e.currentTarget.getBoundingClientRect() })}
        >
          <Mountain />
          <span>Example sketch</span>
        </button>
        {startTour && (
          <button className="pr-example pr-tour" title="Feature tour" aria-label="Feature tour" onClick={startTour}>
            <Compass />
            <span>Feature tour</span>
          </button>
        )}
      </aside>

      <main>
        <header>
          {folder && !search && (
            <div className="pr-crumbs">
              <button onClick={() => navigate('Browse')}>Browse</button>
              {pathOf(folder).map((f) => (
                <React.Fragment key={f.id}>
                  <ChevronRight />
                  <button onClick={() => navigate('Browse', f.id)}>{f.name}</button>
                </React.Fragment>
              ))}
              <ChevronRight />
            </div>
          )}
          <div className="pr-heading">
            <h1 title={title}>{title}</h1>
            {folder && !search && (
              <button title="Folder options" aria-label="Folder options" onClick={(e) => options(e, folder)}>
                <Ellipsis />
              </button>
            )}
            {!trash && (
              <div className="pr-actions">
                <input
                  hidden
                  ref={input}
                  type="file"
                  accept=".crackup,.json,application/json"
                  onChange={upload}
                />
                <button title="New folder" aria-label="New folder" onClick={newFolder}>
                  <FolderPlus />
                </button>
                <button
                  title="Import sketch"
                  aria-label="Import sketch"
                  onClick={() => input.current.click()}
                >
                  <ArrowUpFromLine />
                </button>
                <button
                  className="pr-primary"
                  aria-label="New sketch"
                  title="New sketch"
                  onClick={() => create()}
                >
                  <Plus />
                  <span>New sketch</span>
                </button>
              </div>
            )}
          </div>
          <div className="pr-tools">
            <div className="pr-search">
              <Search />
              <input
                type="search"
                aria-label="Search"
                placeholder={trash ? 'Search Trash' : 'Search projects'}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  scroll.current.scrollTop = 0
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setQuery('')
                }}
              />
              {query && (
                <button aria-label="Clear search" onClick={() => setQuery('')}>
                  <X />
                </button>
              )}
            </div>
            {!trash && (
              <button
                className="pr-pair"
                aria-pressed={pairOnOpen}
                onClick={() => setPairOnOpen(!pairOnOpen)}
              >
                <Tablet aria-hidden="true" />
                {pairOnOpen ? 'Cancel' : 'Pair iPad'}
              </button>
            )}
            <SyncButton cloud={cloud} />
            <div className="pr-switch">
              <button
                title="Grid view"
                aria-label="Grid view"
                aria-pressed={!list}
                onClick={() => setList(false)}
              >
                <Grid2X2 />
              </button>
              <button
                title="List view"
                aria-label="List view"
                aria-pressed={list}
                onClick={() => setList(true)}
              >
                <List />
              </button>
            </div>
          </div>
          {pairOnOpen && (
            <p className="pr-pair-hint" role="status">
              Open or create a sketch to pair your iPad.
            </p>
          )}
        </header>
        <div className="pr-scroll" ref={scroll}>
          {!visible.length ? (
            <div className="pr-empty">
              {search ? <SearchX /> : trash ? <Trash2 /> : <FolderOpen />}
              <h2>{empty}</h2>
              {search ? (
                <button onClick={() => setQuery('')}>Clear search</button>
              ) : (
                !trash && <button onClick={() => create()}>Create a sketch</button>
              )}
            </div>
          ) : (
            <div className={list ? 'pr-list' : 'pr-grid'}>
              {visible.map((p) => (
                <article key={p.id} onContextMenu={(e) => options(e, p)}>
                  <button
                    className="pr-open"
                    title={p.name}
                    onClick={(e) =>
                      trash
                        ? options(e, p)
                        : p.isFolder
                          ? navigate('Browse', p.id)
                          : open({ ...p, openedAt: Date.now() })
                    }
                  >
                    <Preview id={p.id} isFolder={p.isFolder} items={p.items} watch={watch} />
                    <span className="pr-info">
                      <strong>{p.name}</strong>
                      <small>{subtitle(p)}</small>
                    </span>
                  </button>
                  <button
                    className="pr-more"
                    aria-label={'Options for ' + p.name}
                    aria-haspopup="dialog"
                    onClick={(e) => options(e, p)}
                  >
                    <Ellipsis />
                  </button>
                </article>
              ))}
            </div>
          )}
        </div>
      </main>

      {dialog?.type === 'examples' && (
        <Modal title="New example sketch" anchor={dialog.anchor} close={close}>
          <button onClick={() => create('demo')}>
            <Compass />
            <span>
              Visual direction demo
              <small>Every feature, ready for the tour</small>
            </span>
          </button>
          <button onClick={() => create('trails')}>
            <Mountain />
            <span>
              Trail Finder
              <small>A three-screen wireframe and prototype</small>
            </span>
          </button>
        </Modal>
      )}
      {dialog?.type === 'menu' && (
        <Modal title={'Options for ' + target.name} anchor={dialog.anchor} close={close}>
          {target.deleted ? (
            <>
              <button onClick={restore}>
                <RotateCcw />
                Restore
              </button>
              <button className="pr-danger" onClick={() => setDialog({ type: 'delete', target })}>
                <Trash2 />
                Delete forever
              </button>
            </>
          ) : (
            <>
              <button onClick={() => setDialog({ type: 'rename', target })}>
                <Pencil />
                Rename
              </button>
              <button onClick={duplicate}>
                <Copy />
                Duplicate
              </button>
              <button onClick={() => setDialog({ type: 'move', target })}>
                <FolderInput />
                Move to…
              </button>
              {!target.isFolder && (
                <button
                  onClick={() => {
                    close()
                    downloadProject(target)
                  }}
                >
                  <Download />
                  Download
                </button>
              )}
              <button className="pr-danger" onClick={discard}>
                <Trash2 />
                Move to Trash
              </button>
            </>
          )}
        </Modal>
      )}
      {(dialog?.type === 'folder' || dialog?.type === 'rename') && (
        <Modal title={target ? 'Rename' : 'New folder'} close={close}>
          <NameForm
            initial={target?.name ?? uniqueName('Untitled folder', projects, parent)}
            save={saveName}
            close={close}
            creating={!target}
          />
        </Modal>
      )}
      {dialog?.type === 'move' && (
        <Modal title={'Move “' + target.name + '” to'} close={close}>
          <div className="pr-destinations">
            <button disabled={locationOf(target) === null} onClick={() => move(null)}>
              <FolderOpen />
              Browse
            </button>
            {folders
              .filter((f) => !contains(f))
              .map((f) => (
                <button key={f.id} disabled={locationOf(target) === f.id} onClick={() => move(f.id)}>
                  <Folder />
                  {pathName(f)}
                </button>
              ))}
          </div>
          <footer>
            <button onClick={close}>Cancel</button>
          </footer>
        </Modal>
      )}
      {dialog?.type === 'delete' && (
        <Modal title="Delete forever?" close={close}>
          <p>
            “{target.name}”{target.isFolder ? ' and its contents' : ''} will be permanently deleted. This
            can’t be undone.
          </p>
          <footer>
            <button onClick={close}>Cancel</button>
            <button
              className="pr-danger"
              onClick={() => {
                setProjects((prev) => prev.filter((p) => !inBatch(p)))
                close()
                notify('Deleted permanently')
              }}
            >
              Delete forever
            </button>
          </footer>
        </Modal>
      )}
    </div>
  )
}
