// Luka$ — service worker. Cambiar VERSION en cada publicación (luka-v2, luka-v3…).
const VERSION = 'luka-v3';

const ARCHIVOS = [
  './', './index.html', './manifest.webmanifest', './config.js',
  './css/luka.css', './css/pantallas.css',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
  './js/app.js',
  './js/data/esquema.js', './js/data/union.js', './js/data/db.js', './js/data/store.js', './js/data/drive.js', './js/data/sync.js', './js/data/auth.js',
  './js/core/dinero.js', './js/core/fechas.js', './js/core/festivos.js', './js/core/prestamos.js', './js/core/tasa.js', './js/core/racha.js', './js/core/capital.js', './js/core/nota.js', './js/core/ics.js',
  './js/ui/ui.js', './js/ui/router.js',
  './js/screens/entrada.js', './js/screens/inicio.js', './js/screens/ajustes.js', './js/screens/cuentas.js', './js/screens/clientes.js',
  './js/screens/prestamos.js', './js/screens/prestamo-form.js', './js/screens/prestamo-acciones.js', './js/screens/registrar.js', './js/screens/importar.js',
];

self.addEventListener('install', (ev) => {
  ev.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // Todo o nada: si falla un archivo, la versión nueva no se instala y la vieja sigue sirviendo (se reintenta en la próxima visita).
    await cache.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    const nombres = await caches.keys();
    await Promise.all(nombres.filter((n) => n.startsWith('luka-') && n !== VERSION).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Google y demás pasan directo
  if (req.mode === 'navigate') {
    ev.respondWith(fetch(req).catch(async () => (await caches.match('./index.html')) || (await caches.match('./')) || Response.error()));
    return;
  }
  ev.respondWith((async () => {
    const guardado = await caches.match(req, { ignoreSearch: true });
    if (guardado) return guardado;
    try {
      const resp = await fetch(req);
      if (resp.ok) { const c = await caches.open(VERSION); c.put(req, resp.clone()); }
      return resp;
    } catch {
      return Response.error();
    }
  })());
});
