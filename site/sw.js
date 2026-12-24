const scope = self.registration.scope;
const prefix = `mymap:${scope}:`;
const cacheName = prefix + ("6fe18ea29f476b9e");
const files = (["assets/contour-pilot-Boc350fm.js","assets/cop30-gOpWNjMF.js","assets/cop30.worker-Dr15WWNU.js","assets/default-style-CP9Qd-yz.js","assets/dist-DTgBqpd4.js","assets/il-cop30-v2-D08PhVk6.js","assets/index-CUOcFc79.css","assets/index-DTlv4U-m.js","assets/maplibre-gl-worker-Cz3vIE41.mjs","assets/mbtiles.worker-RjhosTCg.js","assets/otm-contour-source-Cz9D1e3_.js","assets/otm-converter.worker-DD7pxPsC.js","assets/storage.worker-BNUFRECb.js","assets/trails.worker-D0MXphJI.js","assets/wa-sqlite-D2ImeIJ1.wasm","icons/mymap-180.png","icons/mymap-192.png","icons/mymap-512.png","index.html","licenses.txt","manifest.webmanifest","style.json"]).map((path) => new URL(path, scope).href);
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
    // A tab loaded before skipWaiting still imports the previous hashed
    // workers on demand. Retain one generation of application assets.
    const previous = names.filter(name => name.startsWith(prefix) && name !== cacheName).at(-1);
    await Promise.all(names
      .filter((name) => name.startsWith(prefix) && name !== cacheName && name !== previous)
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
  const replaceableStyle = url.origin === new URL(scope).origin &&
    url.pathname === new URL('style.json', scope).pathname;
  if (request.url.startsWith(new URL('assets/', scope).href) && !files.includes(request.url)) {
    event.respondWith((async () => {
      const names = await caches.keys();
      const previous = names.filter(name => name.startsWith(prefix) && name !== cacheName).at(-1);
      return (previous && await caches.match(request, {cacheName: previous})) || fetch(request);
    })());
    return;
  }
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
              display.overlays?.items?.hiking?.routeLabel &&
              display.overlays.items.cycling?.routeIcon && display.overlays.items.mtb?.routeIcon &&
              display.overlays.templates?.routeLabel && display.overlays.templates.routeIcon &&
              Object.values(display.overlays.items).every(item => typeof item.color === 'string' && Number.isFinite(item.minzoom)) &&
              Number.isFinite(display.overlays.sourceMaxZoom) && icons?.paths && icons.poi && icons.control &&
              Number.isFinite(icons.carto?.size) && icons.carto.size > 0 && icons.carto.size <= 4 &&
              Object.keys(icons.carto.rules).length > 0 &&
              Object.values(icons.carto.rules).every(group => Object.values(group).every(rule =>
                /^[a-z_]+\/[a-z0-9_-]+$/.test(rule.symbol) && /^#[0-9a-f]{6}$/i.test(rule.color))) &&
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
