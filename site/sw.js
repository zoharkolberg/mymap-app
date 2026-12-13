const scope = self.registration.scope;
const prefix = `mymap:${scope}:`;
const cacheName = prefix + ("c9bc5f0dd78ac444");
const files = (["assets/basedecoder-Dx75wktK.js","assets/contours.worker-B5vaVxRh.js","assets/deflate-CYXN6sQQ.js","assets/index-DZYJUvd8.js","assets/index-bt1Edr5J.css","assets/jpeg-DY6pp3Km.js","assets/lerc-PmrV9Rb8.js","assets/lzw-CWcLLbBI.js","assets/maplibre-gl-worker-Cz3vIE41.mjs","assets/mbtiles.worker-CZu0-JpI.js","assets/packbits-Cp0FZ9Sj.js","assets/pako.esm-B6VxO94S.js","assets/raw-CYI6PcUr.js","assets/wa-sqlite-D2ImeIJ1.wasm","assets/webimage-Deq5AgEy.js","assets/zstd-C_thhmOF.js","index.html","licenses.txt"]).map((path) => new URL(path, scope).href);
const shell = new URL('index.html', scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(files.map((url) => new Request(url, {cache: 'reload'})));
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
  if (!navigation && !files.includes(request.url)) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(navigation ? shell : request) ?? fetch(request);
  })());
});
