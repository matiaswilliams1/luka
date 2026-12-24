// Luka$ — service worker. Cambiar VERSION en cada publicación (luka-v28, luka-v27…; también en ajustes.js).
const VERSION = 'luka-v39';

const ARCHIVOS = [
  './', './index.html', './manifest.webmanifest', './config.js',
  './css/luka.css', './css/pantallas.css', './css/nucleo.css', './css/negocios.css', './css/deudas.css', './css/calendario.css', './css/motivacion.css', './css/didactica.css', './css/inicio.css', './css/cobros.css', './css/recordatorios.css', './css/importar.css', './css/anotar.css', './css/atajos.css', './css/cobranza.css', './css/ruta-cobro.css', './css/perfiles.css', './css/cierre.css', './css/equipo.css', './css/apertura.css', './css/onest.woff2', './css/unbounded.woff2',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png', './icons/logo.png', './icons/moneda.png',
  './js/app.js',
  './js/apertura/cubierta.js', './js/apertura/abrir.js', './js/apertura/entrada.js', './js/apertura/tiempos.js', './js/apertura/escena.js', './js/apertura/ciudad.js', './js/apertura/logo3d.js', './js/apertura/nombre.js', './js/apertura/sonido.js',
  './js/modulos/registro.js', './js/modulos/personal.js', './js/modulos/prestamos.js', './js/modulos/compraventa.js', './js/modulos/servicios.js',
  './js/modulos/comisiones.js', './js/modulos/deudas.js', './js/modulos/tarjetas.js', './js/modulos/calendario.js', './js/modulos/metas.js',
  './js/modulos/equipo.js', './js/modulos/motivacion.js', './js/modulos/didactica.js',
  './js/data/esquema.js', './js/data/union.js', './js/data/db.js', './js/data/store.js', './js/data/drive.js', './js/data/sync.js', './js/data/auth.js', './js/data/calendario.js',
  './js/core/dinero.js', './js/core/fechas.js', './js/core/festivos.js', './js/core/prestamos.js', './js/core/tasa.js', './js/core/racha.js', './js/core/capital.js', './js/core/movimientos.js', './js/core/nota.js', './js/core/ics.js',
  './js/core/recurrentes.js', './js/core/inventario.js', './js/core/servicios.js', './js/core/comisiones.js', './js/core/deudas.js', './js/core/tarjetas.js', './js/core/eventos.js',
  './js/core/metas.js', './js/core/resumen.js', './js/core/explicaciones.js', './js/core/consejos.js', './js/core/reportes.js', './js/core/clientes.js', './js/core/inicio.js', './js/core/anotar.js', './js/core/atajos.js', './js/core/bancos.js', './js/core/reloj.js', './icons/bancos/addi.png', './icons/bancos/banco-contactar.png', './icons/bancos/bancoldex.png', './icons/bancos/bold.png', './icons/bancos/btg-pactual.png', './icons/bancos/cfa.png', './icons/bancos/coink.png', './icons/bancos/confiar.png', './icons/bancos/cotrafa.png', './icons/bancos/crezcamos.png', './icons/bancos/fna.png', './icons/bancos/jfk.png', './icons/bancos/juriscoop.png', './icons/bancos/mercado-pago.png', './icons/bancos/plata.png', './icons/bancos/revolut.png', './icons/bancos/tuya.png', './icons/bancos/ban100.png', './icons/bancos/bancamia.png', './icons/bancos/banco-agrario.png', './icons/bancos/banco-caja-social.png', './icons/bancos/banco-de-occidente.png', './icons/bancos/banco-mundo-mujer.png', './icons/bancos/banco-serfinanza.png', './icons/bancos/banco-union.png', './icons/bancos/dale.png', './icons/bancos/daviplata.png', './icons/bancos/banco-av-villas.png', './icons/bancos/banco-coopcentral.png', './icons/bancos/banco-de-bogota.png', './icons/bancos/banco-falabella.png', './icons/bancos/banco-finandina.png', './icons/bancos/banco-gnb-sudameris.png', './icons/bancos/banco-pichincha.png', './icons/bancos/banco-popular.png', './icons/bancos/banco-santander.png', './icons/bancos/banco-w.png', './icons/bancos/bancolombia.png', './icons/bancos/bancoomeva.png', './icons/bancos/bbva.png', './icons/bancos/coltefinanciera.png', './icons/bancos/davibank.png', './icons/bancos/davivienda.png', './icons/bancos/lulo-bank.png', './icons/bancos/mibanco.png', './icons/bancos/movii.png', './icons/bancos/nequi.png', './icons/bancos/nu.png', './icons/bancos/pibank.png', './icons/bancos/rappipay.png', './icons/bancos/uala.png', './js/core/perfil.js', './js/core/fiado.js', './js/core/equipo.js', './js/core/repartir.js', './js/core/cierre.js', './js/core/promesa.js',
  './js/ui/ui.js', './js/ui/router.js', './js/ui/ayuda.js', './js/ui/graficas.js', './js/ui/saldo.js', './js/ui/sonidos.js', './js/ui/recordatorios.js',
  './js/screens/entrada.js', './js/screens/inicio.js', './js/screens/ajustes.js', './js/screens/cuentas.js', './js/screens/clientes.js',
  './js/screens/prestamos.js', './js/screens/prestamo-form.js', './js/screens/prestamo-acciones.js', './js/screens/registrar.js', './js/screens/importar.js',
  './js/screens/guia.js', './js/screens/fiado.js', './js/screens/quien-debe.js', './js/screens/modulos.js', './js/screens/agenda.js', './js/screens/recurrentes.js', './js/screens/movimientos.js',
  './js/screens/inventario.js', './js/screens/servicios.js', './js/screens/comisiones.js', './js/screens/deudas.js', './js/screens/tarjetas.js',
  './js/screens/calendario-ajustes.js', './js/screens/metas.js', './js/screens/logros.js', './js/screens/resumen.js', './js/screens/reportes.js',
  './js/screens/equipo.js', './js/screens/repartir.js', './js/screens/cierre.js', './js/screens/rapido.js', './js/screens/factura.js',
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
