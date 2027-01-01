// This worker only handles the application document, its manifest and icons.
// Do not add runtime asset discovery. Authorizations, Drive, and user data bypass this cache.
const revision = '76c72081333ceccfad8a2da9'
const base = self.registration.scope
const prefix = 'studyspace-' + encodeURIComponent(base) + ':'
const label = prefix + revision
const assets = ["manifest.webmanifest","icon-180.png","icon-192.png","icon-512.png"].map((path) => new URL(path, base).href)
const entry = new URL('index.html', base).href
async function verified(url) {
  const response = await fetch(url, { cache: 'no-store', redirect: 'error', credentials: 'same-origin' })
  if (response.status !== 200 || response.url !== url) throw Error('Unusable resource')
  const type = response.headers.get('Content-Type') || ''
  if (url === base) {
    const html = await response.clone().text()
    if (
      !type.startsWith('text/html') ||
      !html.includes('<meta name="study-build" content="' + revision + '">') ||
      !html.trimEnd().endsWith('</html>')
    )
      throw Error('Unexpected page')
  } else if (url.endsWith('.webmanifest')) {
    if ((await response.clone().json()).short_name !== '学习空间') throw Error('Unexpected manifest')
  } else if (!type.startsWith('image/png')) throw Error('Unexpected icon')
  return response
}
async function install() {
  const urls = [base, ...assets]
  const responses = await Promise.all(urls.map(verified))
  const cache = await caches.open(label)
  await Promise.all(urls.map((url, i) => cache.put(url, responses[i])))
  await self.skipWaiting()
}
self.addEventListener('install', (event) => event.waitUntil(install()))
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys.filter((k) => k.startsWith(prefix) && k !== label).map((k) => caches.delete(k)),
      )
      await self.clients.claim()
    })(),
  ),
)
function cached(url) {
  return caches.match(url, { cacheName: label, ignoreVary: true })
}
self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  url.hash = ''
  const page = req.mode === 'navigate' && (url.href === base || url.href === entry)
  if (!page && !assets.includes(url.href)) return
  event.respondWith(cached(page ? base : url.href).then((hit) => hit || fetch(req)))
})
self.addEventListener('message', (event) => {
  if (event.data !== 'study-offline-check' || !event.ports[0]) return
  event.waitUntil(
    (async () => {
      let ready = !!(await cached(base))
      // Repair a cleared CacheStorage without replacing an existing working installation.
      if (!ready) {
        try {
          await install()
          ready = true
        } catch {
          /* Offline or waiting for a newer release. */
        }
      }
      event.ports[0].postMessage({ revision, ready })
    })(),
  )
})
