import { useEffect, useRef, useState } from 'react'
import { createCode, exchange, fingerprint, mergeCopies } from './cloud.js'

// All network work runs after the local edit, never on a pointer move.
// A late response can advance the base revision but cannot replace new edits.
export function useCloud(projects, setProjects, browsing, initial, example, notify) {
  const [account, setAccount] = useState(initial)
  const [state, set] = useState({ message: initial ? 'Checking for changes…' : '', busy: false })
  const current = useRef({})
  current.current = { projects, browsing, account, state }
  const running = useRef(false),
    timer = useRef()
  function schedule(delay = 1800) {
    clearTimeout(timer.current)
    if (!current.current.account) return
    timer.current = setTimeout(() => run('sync'), delay)
  }
  async function run(action, code) {
    if (running.current) return
    clearTimeout(timer.current)
    const { projects: snapshot, account: base } = current.current
    if (action === 'disconnect') {
      setAccount(null)
      set({})
      return
    }
    if (!base && !['create', 'join'].includes(action)) return
    running.current = true
    set({ busy: true, message: 'Syncing…' })
    try {
      let response
      if (action === 'create')
        response = await exchange({ code: createCode(), revision: 'new' }, 'PUT', snapshot)
      else if (action === 'join' || action === 'merge') {
        response = await exchange({ code: base?.code ?? code.trim() }, 'GET')
        const local = snapshot.filter((p) => !example?.includes(p))
        const merged = mergeCopies(response.projects, local)
        if (merged !== response.projects) response = await exchange(response.cloud, 'PUT', merged)
      } else if (action === 'delete') {
        response = await exchange(base, 'DELETE')
        if (!response.conflict) {
          setAccount(null)
          set({ message: 'Cloud data removed. Local projects kept.' })
          return
        }
      } else {
        const hash = await fingerprint(snapshot)
        if (hash !== base.hash) response = await exchange(base, 'PUT', snapshot)
        else if (current.current.browsing) response = await exchange(base, 'GET')
        else {
          set({ message: 'Saved on this device. Open Projects to refresh.' })
          return
        }
      }
      if (response.conflict) {
        set({
          conflict: true,
          message: 'Another device saved changes. Keep both versions to resume syncing.',
        })
        notify('Sync paused. Open Projects → Cloud sync to keep both versions.')
        return
      }
      let message = 'Up to date'
      if (response.cloud) {
        if (
          response.projects !== snapshot &&
          JSON.stringify(response.projects) !== JSON.stringify(snapshot)
        ) {
          if (current.current.projects !== snapshot || !current.current.browsing) {
            set({ message: 'New edits detected. Refresh in Projects.' })
            return
          }
          setProjects(response.projects)
        }
        setAccount(response.cloud)
        if (action === 'create') message = 'Library created. Save your key to connect another device.'
      }
      set({ message })
    } catch (error) {
      const message =
        error instanceof TypeError || error.name === 'TimeoutError'
          ? 'Could not reach storage. Check your connection and retry.'
          : error.message
      set({ error: true, message })
      if (!current.current.browsing) notify('Cloud sync paused. Check Projects for details.')
    } finally {
      running.current = false
      if (current.current.projects !== snapshot) schedule()
    }
  }
  useEffect(() => {
    if (account) schedule(browsing ? 450 : 1800)
    const resume = () => schedule(100)
    const visible = () => {
      if (document.visibilityState === 'visible' && browsing) resume()
    }
    window.addEventListener('online', resume)
    document.addEventListener('visibilitychange', visible)
    return () => {
      clearTimeout(timer.current)
      window.removeEventListener('online', resume)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [projects, browsing])
  return { account, ...state, run }
}
