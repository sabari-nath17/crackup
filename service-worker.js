// Generated at build time with a content-specific cache name.
const version = __VERSION__
const resources = __FILES__
const hostWidget = '/.netlify/scripts/hud?variant=public'
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(version).then(async (cache) => {
      await cache.addAll(resources)
      const html = await cache.match('/index.html')
      if ((await html.text()).includes(hostWidget)) await cache.add(hostWidget).catch(() => {})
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
  if (!widget && !resources.includes(path)) return
  event.respondWith(
    caches
      .open(version)
      .then((cache) => cache.match(path))
      .then((response) => response || fetch(event.request)),
  )
})
