// SPDX-License-Identifier: Apache-2.0
// Install whole releases. A new worker waits for previous Play tabs to close.
const prefix = 'bunla-play-' + self.registration.scope + '-'
const version = '9935e0e42087d480483953fa'
const keys = [
  'index.html',
  'play.css',
  'devices.js',
  'instrument.js',
  'performance.js',
  'practice.js',
  'effects.js',
  'surfaces.js',
  '../studio/engine/bank.bin',
  '../studio/engine/NOTICE.txt',
  '../studio/engine/FluidR3-License.txt',
  '../studio/engine/LICENSE',
].map((path) => new URL(path, self.location.href).href)

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(prefix + version)
      .then((cache) => cache.addAll(keys.map((url) => new Request(url, { cache: 'reload' })))),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== prefix + version) await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || event.request.headers.has('Range')) return
  const url = new URL(event.request.url)
  url.hash = url.search = ''
  const key = url.href === self.registration.scope ? keys[0] : url.href
  if (!keys.includes(key)) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(prefix + version)
      const hit = await cache.match(key)
      if (hit) return hit
      const response = await fetch(event.request)
      if (response.ok) await cache.put(key, response.clone()).catch(() => {})
      return response
    })(),
  )
})
