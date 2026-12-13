import { test, expect } from '@playwright/test'

test('migrates the old snapshot, saves changed rows only, keeps ordering and recovers failed writes', async ({
  page,
}) => {
  await page.goto('/tests/mount.js')
  const result = await page.evaluate(async () => {
    const { saveProjects, loadLibrary } = await import('/src/io.js')
    const request = (req) =>
      new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    const open = indexedDB.open('crackup', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('library')
    const db = await request(open)
    const store = () => db.transaction('library', 'readwrite').objectStore('library')
    const cloud = { revision: 'rev1' }
    const p = { id: 'p', name: 'Sketch', items: [], folderId: 3 }
    const f = { id: 3, name: 'Folder', items: [], isFolder: true }
    const old = { projects: [p, f], savedAt: 20, cloud }
    await request(store().put(old, 'projects'))
    const restored = await loadLibrary()
    const nativePut = IDBObjectStore.prototype.put
    const writes = []
    let fail = false
    IDBObjectStore.prototype.put = function (data, key) {
      if (key === 'projects' && fail) throw Error('simulated quota failure')
      if (Array.isArray(key)) writes.push(key[1])
      return nativePut.apply(this, arguments)
    }
    await saveProjects(restored.projects, cloud)
    const migrated = writes.splice(0)
    const [first, folder] = restored.projects
    const renamed = { ...first, name: 'Changed' }
    await saveProjects([folder, renamed], cloud)
    const changes = writes.splice(0)
    await saveProjects([renamed, folder], { revision: 'rev2' })
    const reordered = writes.splice(0)
    const current = await loadLibrary()
    const [saved, other] = current.projects
    const last = { ...saved, name: 'Latest' }
    fail = true
    await saveProjects([last], cloud)
    const fallback = await loadLibrary()
    const untouched = await request(store().get(['project', 'p']))
    const retained = await request(store().get(['project', 3]))
    fail = false
    await saveProjects([last], cloud)
    const recovered = await loadLibrary()
    const removed = await request(store().get(['project', other.id]))
    const cleared = localStorage.getItem('crackup.projects.v1')
    await saveProjects([])
    const empty = await loadLibrary()
    const count = await request(store().count())
    db.close()
    return {
      restored,
      migrated,
      changes,
      reordered,
      current,
      fallback,
      untouched,
      retained,
      recovered,
      removed,
      cleared,
      empty,
      count,
    }
  })
  expect(result.restored.projects.map((p) => p.id)).toEqual(['p', 3])
  expect(result.restored.cloud.revision).toBe('rev1')
  expect(result.migrated).toEqual(['p', 3])
  expect(result.changes).toEqual(['p'])
  expect(result.reordered).toEqual([])
  expect(result.current.projects.map((p) => p.name)).toEqual(['Changed', 'Folder'])
  expect(result.current.cloud.revision).toBe('rev2')
  expect(result.fallback.projects[0].name).toBe('Latest')
  expect(result.untouched.name).toBe('Changed')
  expect(result.retained.isFolder).toBe(true)
  expect(result.recovered.projects[0].name).toBe('Latest')
  expect(result.removed).toBeUndefined()
  expect(result.cleared).toBeNull()
  expect(result.empty.projects).toEqual([])
  expect(result.count).toBe(1)
})
