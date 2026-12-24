// Stable transport. Browser worker updates wait for existing clients and never
// install application bytes over a previously installed release.
const scope = self.registration.scope;
const channel = "production";
const bridge = "// Inline in both the installed app and the cached pre-migration shell.\n(() => {\n  // The bootstrap owns registration. Only talk to the worker serving this\n  // release, never a parent registration on a first visit to Style Lab.\n  function request(type, id) {\n    const worker = navigator.serviceWorker?.controller;\n    if (worker?.scriptURL !== new URL('./sw.js', location.href).href) {\n      throw new Error('Offline access is unavailable. Reopen MyMap online.');\n    }\n    return new Promise((resolve, reject) => {\n      const channel = new MessageChannel();\n      const timer = setTimeout(() => {\n        channel.port1.close();\n        reject(new Error('No response. Close other MyMap windows and try again.'));\n      }, type === 'update' ? 180000 : 30000);\n      channel.port1.onmessage = ({data}) => {\n        clearTimeout(timer);\n        channel.port1.close();\n        resolve(data);\n      };\n      try {\n        worker.postMessage({type, id}, [channel.port2]);\n      } catch (error) {\n        clearTimeout(timer);\n        channel.port1.close();\n        reject(error);\n      }\n    });\n  }\n\n  function label({version, styleRevision}) {\n    return styleRevision ? version + ' · style ' + styleRevision : version;\n  }\n\n  function mount(connection) {\n    const settings = document.createElement('details');\n    settings.innerHTML = `\n      <summary class=\"text-button\">App settings</summary>\n      <p role=\"status\">Setting up offline access…</p>\n      <button type=\"button\" class=\"button button-secondary\">Check for updates</button>\n      <p role=\"status\"></p>`;\n    connection.after(settings);\n    const [readiness, feedback] = settings.querySelectorAll('p');\n    const check = settings.querySelector('button');\n    const dialog = document.createElement('dialog');\n    dialog.setAttribute('aria-labelledby', 'update-title');\n    dialog.innerHTML = `\n      <div class=\"dialog-inner\">\n        <header class=\"dialog-header\"><h2 id=\"update-title\">Update available</h2></header>\n        <p></p><p></p>\n        <p class=\"source-note\">Updating reloads MyMap. Finish any map transfers first.</p>\n        <p class=\"source-note\" role=\"status\"></p>\n        <div class=\"dialog-footer\">\n          <button type=\"button\" class=\"button button-secondary\" autofocus>Later</button>\n          <button type=\"button\" class=\"button button-primary\">Update now</button>\n        </div>\n      </div>`;\n    document.body.append(dialog);\n    const [installed, available] = dialog.querySelectorAll('p');\n    const progress = dialog.querySelector('[role=\"status\"]');\n    const [later, update] = dialog.querySelectorAll('button');\n\n    function showReadiness(result) {\n      readiness.textContent = (result.installed ? 'MyMap ' + label(result.installed) + ' · ' : '') +\n        (result.ready ? 'Offline ready' : 'Not ready offline');\n      window.dispatchEvent(new CustomEvent('mymap-ready', {detail: Boolean(result.ready)}));\n    }\n\n    let candidate;\n    async function checkRelease(manual) {\n      check.disabled = true;\n      feedback.textContent = manual ? 'Checking for updates…' : '';\n      let status;\n      try {\n        status = await request('status');\n        showReadiness(status);\n        const result = await request('check');\n        if (result.error) throw new Error(result.error);\n        if (!result.available) {\n          if (manual) feedback.textContent = 'MyMap is up to date.';\n          return;\n        }\n        candidate = result.available;\n        installed.textContent = 'Installed version: ' + label(result.installed);\n        available.textContent = 'Available version: ' + label(candidate);\n        progress.textContent = feedback.textContent = '';\n        dialog.showModal();\n      } catch (error) {\n        if (!status) showReadiness({});\n        if (manual) feedback.textContent = error.message;\n      } finally {\n        check.disabled = false;\n      }\n    }\n\n    later.onclick = () => dialog.close();\n    dialog.oncancel = event => {\n      if (update.disabled) event.preventDefault();\n    };\n    update.onclick = async () => {\n      update.disabled = later.disabled = true;\n      progress.textContent = 'Downloading and verifying update…';\n      try {\n        const result = await request('update', candidate.id);\n        if (result.error) throw new Error(result.error);\n        if (!result.ready || result.installed?.id !== candidate.id) throw new Error('Check for updates again.');\n        location.reload();\n      } catch (error) {\n        progress.textContent = error.message;\n        update.disabled = later.disabled = false;\n      }\n    };\n    check.onclick = () => checkRelease(true);\n    void checkRelease(false);\n    navigator.storage?.persist?.().catch(() => {});\n  }\n\n  // The application can still be awaiting its style when DOMContentLoaded fires.\n  document.addEventListener('DOMContentLoaded', () => {\n    const observer = new MutationObserver(attach);\n    function attach() {\n      const connection = document.getElementById('connection');\n      if (!connection) return;\n      observer.disconnect();\n      mount(connection);\n    }\n    observer.observe(document.getElementById('app'), {childList: true});\n    attach();\n  }, {once: true});\n})();\n";
const prefix = 'mymap-runtime:' + scope + ':';
const stateKey = scope + 'installed';
const legacyId = {production: '3d13e93cc95c07d9', lab: 'e3c5d103b2cac58d'}[channel];
const legacyCache = 'mymap:' + scope + ':' + legacyId;
const cacheName = id => id === legacyId ? legacyCache : prefix + id;
const local = path => scope + path;
const locked = fn => navigator.locks.request(prefix, fn);
const writing = fn => navigator.locks.request(prefix + 'writer', fn);
const invalid = 'Incomplete or invalid MyMap release.';
const summary = ({id, version, styleRevision}) => ({id, version, styleRevision});

async function state() {
  const response = await caches.match(stateKey, {cacheName: prefix + 'state'});
  return response?.json();
}

async function commit(active, previous) {
  // Cache.put replaces one record atomically. Never edit a live generation.
  const cache = await caches.open(prefix + 'state');
  await cache.put(stateKey, Response.json({active, previous}));
}

async function sha(bytes) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
}

async function remote(path) {
  const response = await fetch(local(path), {
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20000),
  });
  if (response.status !== 200) throw Error('Could not retrieve ' + path);
  return response;
}

async function descriptor() {
  const {id, ...release} = await (await remote('release.json')).json();
  const {version, styleRevision, hashes} = release;
  const paths = Object.keys(hashes);
  if (release.format !== 1 || release.channel !== channel || release.mapData !== 'preserve' ||
      typeof version !== 'string' ||
      !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version) ||
      !Number.isSafeInteger(styleRevision) || styleRevision < 0 ||
      id !== await sha(new TextEncoder().encode(JSON.stringify(release))) ||
      !['app.html', 'manifest.webmanifest', 'release-style.json', 'licenses.txt'].every(p => paths.includes(p)) ||
      !['index-', 'maplibre-gl-worker-', 'storage.worker-', 'trails.worker-', 'mbtiles.worker-',
        'cop30.worker-', 'otm-converter.worker-', 'wa-sqlite-', 'default-style-']
        .every(stem => paths.some(p => p.startsWith('assets/' + stem))) ||
      !paths.some(p => p.endsWith('.css')) || !paths.some(p => p.endsWith('.wasm')) ||
      !paths.some(p => p.startsWith('icons/')) ||
      paths.some(p => !/^(?:app\.html|release-style\.json|manifest\.webmanifest|licenses\.txt|(?:assets|icons)\/[\w-][\w.-]*)$/.test(p) ||
        !/^[a-f0-9]{64}$/.test(hashes[p]))) throw Error(invalid);
  return {...release, id};
}

function newer(next, current) {
  const parts = r => [...r.version.split('.').map(Number), r.styleRevision];
  const old = parts(current);
  for (const [i, n] of parts(next).entries()) if (n !== old[i]) return n > old[i];
  return false;
}

async function complete(release) {
  if (!release || !(await caches.has(cacheName(release.id)))) return false;
  const cache = await caches.open(cacheName(release.id));
  const urls = new Set((await cache.keys()).map(r => r.url));
  return release.paths.every(path => urls.has(local(path)));
}

async function stage(release, previous) {
  const {hashes, ...info} = release;
  const paths = Object.keys(hashes);
  const name = cacheName(release.id);
  const cache = await caches.open(name);
  try {
    for (const path of paths) {
      // In particular, style-only releases reuse installed application bytes.
      const cached = previous && await caches.match(local(path), {cacheName: cacheName(previous.id)});
      let response = cached;
      let bytes = cached && await cached.clone().arrayBuffer();
      if (!bytes || await sha(bytes) !== hashes[path]) {
        response = await remote(path);
        bytes = await response.clone().arrayBuffer();
        if (await sha(bytes) !== hashes[path]) throw Error(invalid);
      }
      const text = () => new TextDecoder().decode(bytes);
      if (path === 'app.html') {
        const {'app.html': shell, 'release-style.json': style, ...dependencies} = hashes;
        const inventory = await sha(new TextEncoder().encode(JSON.stringify(dependencies)));
        if (!text().includes('<meta name="mymap-assets" content="' + inventory + '">')) throw Error(invalid);
        const refs = [...text().matchAll(/(?:src|href)="\.\/([^"]+)"/g)].map(m => m[1]);
        if (!refs.some(p => p.endsWith('.js')) || !refs.every(p => paths.includes(p))) throw Error(invalid);
      }
      if (path === 'release-style.json') {
        const style = JSON.parse(text());
        if (style.schemaVersion !== 2 || !style.basemap?.classic || !style.display?.view ||
            !style.display.icons?.carto || !style.display.overlays?.items) throw Error(invalid);
      }
      if (path === 'manifest.webmanifest' && JSON.parse(text()).icons.some(i => !paths.includes(i.src))) throw Error(invalid);
      if (/\.m?js$/.test(path) && !/javascript/i.test(response.headers.get('content-type'))) throw Error(invalid);
      if (path.endsWith('.css') && !/^text\/css/i.test(response.headers.get('content-type'))) throw Error(invalid);
      if (path.endsWith('.wasm') && !/^application\/wasm/i.test(response.headers.get('content-type'))) throw Error(invalid);
      await cache.put(local(path), response);
    }
    const active = {...info, paths};
    if (!await complete(active)) throw Error(invalid);
    await locked(async () => {
      if (previous && (await state())?.active.id !== previous.id) throw Error('Installed release changed. Retry.');
      await commit(active, previous && previous.id !== active.id && await complete(previous) ? previous : undefined);
    });
    return active;
  } catch (error) {
    await caches.delete(name);
    throw error;
  }
}

async function install() {
  if (await state()) return;
  const names = await caches.keys();
  if (legacyId && names.includes(legacyCache)) {
    const cache = await caches.open(legacyCache);
    const paths = (await cache.keys()).map(request => request.url.slice(scope.length));
    if (paths.length !== 22 || !paths.includes('index.html') || !paths.includes('style.json') ||
        !paths.includes('assets/index-Bpq97DUo.js')) throw Error(invalid);
    return commit({id: legacyId, version: '1.0.39', styleRevision: 0, paths});
  }
  // Fail closed on ambiguous older installations. A failed install leaves
  // Chrome's current registration and caches intact.
  if (self.registration.active || names.some(n => n.startsWith('mymap:' + scope + ':'))) throw Error(invalid);
  await stage(await descriptor());
}

self.addEventListener('install', event => event.waitUntil(writing(install)));

async function command({type, id}) {
  const active = (await state())?.active;
  const installedInfo = active ? summary(active) : {version: 'Unavailable'};
  if (type === 'status') return {ready: await complete(active), installed: installedInfo};
  const next = await descriptor();
  const repair = !active || (next.id === active.id && !await complete(active));
  const available = repair || newer(next, active) ? summary(next) : undefined;
  if (type === 'check') return {installed: installedInfo, available};
  if (!available || available.id !== id) throw Error('Release changed. Check for updates again.');
  const installed = await stage(next, active);
  return {installed: summary(installed), ready: true};
}

self.addEventListener('message', event => {
  const {data, ports, source} = event;
  if (!ports[0] || source?.type !== 'window' ||
      ![scope, scope + 'index.html', scope + 'app.html'].includes(source.url.split(/[?#]/)[0]) ||
      !['check', 'status', 'update'].includes(data?.type)) return;
  const work = data.type === 'update' ? writing(() => command(data)) : command(data);
  event.waitUntil(work.catch(error => ({error: error.message || 'Update failed. Try again.'}))
    .then(reply => ports[0].postMessage(reply)));
});

// A navigation snapshots one generation. The URL itself pins every module,
// worker and lazy import, even after a worker restart or a concurrent update.
async function navigate() {
  let {active, previous} = await state() ?? {};
  if (!await complete(active)) {
    if (!await complete(previous)) {
      return new Response(`<!doctype html><html lang="en"><title>Restore MyMap</title>
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <body><div id="app"><p id="connection">Offline files missing. Connect and approve an update to restore MyMap.</p></div>
        <script>${bridge}</script></body></html>`, {headers: {'Content-Type': 'text/html; charset=utf-8'}});
    }
    await commit(previous);
    active = previous;
    previous = undefined;
  }
  // Only collect orphans when there are no existing windows using old URLs.
  const windows = await self.clients.matchAll({type: 'window'});
  if (!windows.length) {
    await navigator.locks.request(prefix + 'writer', {ifAvailable: true}, async lock => {
      if (!lock) return;
      for (const name of await caches.keys()) {
        if (name.startsWith(prefix) && ![prefix + 'state', cacheName(active.id), previous && cacheName(previous.id)].includes(name)) {
          await caches.delete(name);
        }
      }
    });
  }
  const legacy = active.id === legacyId;
  const shell = await caches.match(local(legacy ? 'index.html' : 'app.html'), {cacheName: cacheName(active.id)});
  const base = './runtime/' + active.id + '/';
  let html = (await shell.text()).replaceAll('./assets/', base + 'assets/').replaceAll('./icons/', base + 'icons/')
    .replace('./manifest.webmanifest"', './manifest.webmanifest?release=' + active.id + '"')
    .replace('<head>', '<head><meta name="mymap-release" content="' + base + '">');
  if (legacy) html = html.replace('</body>', () => '<script>' + bridge + '</script></body>');
  return new Response(html, {headers: {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}});
}

async function asset(id, path) {
  if (!id) id = (await state()).active.id;
  if (path === 'style.json' && id !== legacyId) path = 'release-style.json';
  const hit = await caches.match(local(path), {cacheName: cacheName(id)});
  // Drop the original network URL so import.meta.url stays release-relative.
  return hit ? new Response(hit.body, {headers: hit.headers}) : Response.error();
}

self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  const path = request.url.slice(scope.length).split('?')[0];
  if (request.mode === 'navigate' && ['', 'index.html', 'app.html'].includes(path)) {
    event.respondWith(locked(navigate));
    return;
  }
  const pinned = /^runtime\/([a-f0-9]{16}|[a-f0-9]{64})\/(.+)$/.exec(path);
  if (pinned) event.respondWith(asset(pinned[1], pinned[2]));
  else if (path === 'style.json') event.respondWith(asset(legacyId, path));
  else if (path === 'manifest.webmanifest') {
    const id = new URL(request.url).searchParams.get('release');
    event.respondWith(asset(/^(?:[a-f0-9]{16}|[a-f0-9]{64})$/.test(id) ? id : null, path));
  } else if (path.startsWith('icons/')) event.respondWith(asset(null, path));
});
