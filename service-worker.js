// Generated at build time with a content-specific cache name.
const version = __VERSION__
const resources = __FILES__
const hostWidget = '/.netlify/scripts/hud?variant=public'
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(version).then(async (cache) => {
      // Leave bandwidth for the editor and user actions during the first visit.
      // A failed fetch rejects installation, leaving the current version active.
      const pending = [...resources]
      const fill = async () => {
        while (pending.length) await cache.add(pending.shift())
      }
      await Promise.all(Array.from({ length: 4 }, fill))
      const html = await cache.match('/index.html')
      if ((await html.text()).includes(hostWidget)) await cache.add(hostWidget).catch(() => {})
      // Take over only once the complete offline build is ready. Never reload an active drawing.
      await self.skipWaiting()
    }),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('crackup-shell-') && k !== version).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== location.origin || event.request.method !== 'GET') return
  const widget = url.pathname + url.search === hostWidget
  const path = widget ? hostWidget : url.pathname === '/' ? '/index.html' : url.pathname
  if (path === '/index.html' && event.request.mode === 'navigate') {
    // Online launches get the current HTML even with another tab open.
    event.respondWith(
      fetch(event.request, { cache: 'no-cache' })
        .then((response) => {
          if (!response.ok) throw Error('Navigation unavailable')
          return response
        })
        .catch(async () => (await caches.open(version)).match('/index.html')),
    )
    return
  }
  if (!widget && !resources.includes(path)) return
  event.respondWith(
    caches
      .open(version)
      .then((cache) => cache.match(path))
      .then((response) => response || fetch(event.request)),
  )
})
