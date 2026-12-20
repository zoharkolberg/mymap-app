const scope = self.registration.scope;
const prefix = `mymap:${scope}:`;
const cacheName = prefix + ("99d6c1cd856f824d");
const files = (["assets/default-style-BR8kXABt.js","assets/dist-DTgBqpd4.js","assets/index-1QLaomXq.js","assets/index-BvIDYrOh.css","assets/maplibre-gl-worker-Cz3vIE41.mjs","assets/mbtiles.worker-CZu0-JpI.js","assets/otm-contour-source-Cz9D1e3_.js","assets/otm-converter.worker-DD7pxPsC.js","assets/storage.worker-lt9YUiMb.js","assets/trails.worker-BqyEl4UX.js","assets/wa-sqlite-D2ImeIJ1.wasm","icons/mymap-180.png","icons/mymap-192.png","icons/mymap-512.png","index.html","licenses.txt","manifest.webmanifest","style.json"]).map((path) => new URL(path, scope).href);
const shell = new URL('index.html', scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(files.map((url) => new Request(url, {cache: 'reload'})));
    if (true) await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith(prefix) && name !== cacheName)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const {request} = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const navigation = request.mode === 'navigate'
    && (url.pathname === new URL(scope).pathname || url.pathname === new URL(shell).pathname);
  const replaceableStyle = url.pathname.endsWith('/style.json');
  if (!navigation && !replaceableStyle && !files.includes(request.url)) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    if (replaceableStyle) {
      try {
        const fresh = await fetch(new Request(request, {
          cache: 'no-cache', signal: AbortSignal.timeout(5000),
        }));
        if (fresh.ok) {
          try {
            const config = await fresh.clone().json();
            const display = config?.display;
            const icons = display?.icons;
            const valid = config?.schemaVersion === 2 && typeof config.experiment === 'string' &&
              config.basemap?.classic?.schemaVersion === 1 && display?.view &&
              display.contours.vector?.line && display.contours.vector?.label &&
              display.overlays?.items && display.overlays?.templates &&
              Object.values(display.overlays.items).every(item => typeof item.color === 'string' && Number.isFinite(item.minzoom)) &&
              Number.isFinite(display.overlays.sourceMaxZoom) && icons?.paths && icons.poi && icons.control &&
              Object.values(icons.paths).every(path => typeof path === 'string') && display.coverage;
            if (valid) await cache.put(new URL('style.json', scope), fresh.clone());
          } catch {
            // Keep the last cached JSON if the replacement cannot be parsed.
          }
        }
        return fresh;
      } catch {
        return await cache.match(new URL('style.json', scope)) ?? Response.error();
      }
    }
    return await cache.match(navigation ? shell : request) ?? fetch(request);
  })());
});
