// Luka$ — service worker. Cambiar VERSION en cada publicación (luka-v28, luka-v27…; también en ajustes.js).
const VERSION = 'luka-v42';

const ARCHIVOS = [
  './', './index.html', './manifest.webmanifest', './config.js',
  './css/luka.css', './css/pantallas.css', './css/nucleo.css', './css/negocios.css', './css/deudas.css', './css/calendario.css', './css/motivacion.css', './css/didactica.css', './css/inicio.css', './css/cobros.css', './css/recordatorios.css', './css/importar.css', './css/anotar.css', './css/atajos.css', './css/cobranza.css', './css/ruta-cobro.css', './css/perfiles.css', './css/cierre.css', './css/equipo.css', './css/apertura.css', './css/onest.woff2', './css/unbounded.woff2',
  './icons/icon-192.png', './icons/logo.webp', './icons/moneda.webp',
  './js/app.js',
  './js/apertura/cubierta.js', './js/apertura/abrir.js', './js/apertura/entrada.js', './js/apertura/tiempos.js', './js/apertura/escena.js', './js/apertura/ciudad.js', './js/apertura/logo3d.js', './js/apertura/nombre.js', './js/apertura/sonido.js',
  './js/modulos/registro.js', './js/modulos/personal.js', './js/modulos/prestamos.js', './js/modulos/compraventa.js', './js/modulos/servicios.js',
  './js/modulos/comisiones.js', './js/modulos/deudas.js', './js/modulos/tarjetas.js', './js/modulos/calendario.js', './js/modulos/metas.js',
  './js/modulos/equipo.js', './js/modulos/motivacion.js', './js/modulos/didactica.js',
  './js/data/esquema.js', './js/data/union.js', './js/data/db.js', './js/data/store.js', './js/data/drive.js', './js/data/sync.js', './js/data/auth.js', './js/data/calendario.js',
  './js/core/dinero.js', './js/core/fechas.js', './js/core/festivos.js', './js/core/prestamos.js', './js/core/tasa.js', './js/core/racha.js', './js/core/capital.js', './js/core/movimientos.js', './js/core/nota.js', './js/core/ics.js',
  './js/core/recurrentes.js', './js/core/inventario.js', './js/core/servicios.js', './js/core/comisiones.js', './js/core/deudas.js', './js/core/tarjetas.js', './js/core/eventos.js',
  './js/core/metas.js', './js/core/resumen.js', './js/core/explicaciones.js', './js/core/consejos.js', './js/core/reportes.js', './js/core/clientes.js', './js/core/inicio.js', './js/core/anotar.js', './js/core/atajos.js', './js/core/bancos.js', './js/core/reloj.js', './icons/bancos/addi.webp', './icons/bancos/banco-contactar.webp', './icons/bancos/bancoldex.webp', './icons/bancos/bold.webp', './icons/bancos/btg-pactual.webp', './icons/bancos/cfa.webp', './icons/bancos/coink.webp', './icons/bancos/confiar.webp', './icons/bancos/cotrafa.webp', './icons/bancos/crezcamos.webp', './icons/bancos/fna.webp', './icons/bancos/jfk.webp', './icons/bancos/juriscoop.webp', './icons/bancos/mercado-pago.webp', './icons/bancos/plata.webp', './icons/bancos/revolut.webp', './icons/bancos/tuya.webp', './icons/bancos/ban100.webp', './icons/bancos/bancamia.webp', './icons/bancos/banco-agrario.webp', './icons/bancos/banco-caja-social.webp', './icons/bancos/banco-de-occidente.webp', './icons/bancos/banco-mundo-mujer.webp', './icons/bancos/banco-serfinanza.webp', './icons/bancos/banco-union.webp', './icons/bancos/dale.webp', './icons/bancos/daviplata.webp', './icons/bancos/banco-av-villas.webp', './icons/bancos/banco-coopcentral.webp', './icons/bancos/banco-de-bogota.webp', './icons/bancos/banco-falabella.webp', './icons/bancos/banco-finandina.webp', './icons/bancos/banco-gnb-sudameris.webp', './icons/bancos/banco-pichincha.webp', './icons/bancos/banco-popular.webp', './icons/bancos/banco-santander.webp', './icons/bancos/banco-w.webp', './icons/bancos/bancolombia.webp', './icons/bancos/bancoomeva.webp', './icons/bancos/bbva.webp', './icons/bancos/coltefinanciera.webp', './icons/bancos/davibank.webp', './icons/bancos/davivienda.webp', './icons/bancos/lulo-bank.webp', './icons/bancos/mibanco.webp', './icons/bancos/movii.webp', './icons/bancos/nequi.webp', './icons/bancos/nu.webp', './icons/bancos/pibank.webp', './icons/bancos/rappipay.webp', './icons/bancos/uala.webp', './js/core/perfil.js', './js/core/fiado.js', './js/core/equipo.js', './js/core/repartir.js', './js/core/cierre.js', './js/core/promesa.js', './js/core/pin.js', './js/screens/candado.js',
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
    // Sin skipWaiting: la versión nueva espera a que se cierre la app o a que toquen «Actualizar». Si entrara antes, la página abierta mezclaría archivos de las dos.
    // La 39 y anteriores no traen ese botón y esperan que la nueva entre sola; sin esto, en el iPhone se quedan pegadas en la vieja.
    if ((await caches.keys()).some((n) => n.startsWith('luka-v') && Number(n.slice(6)) < 40)) await self.skipWaiting();
  })());
});

self.addEventListener('message', (ev) => { if (ev.data === 'actualizar') self.skipWaiting(); });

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
    // La página guardada primero, como los demás archivos: abre al instante y sigue abriendo aunque el sitio ya no exista. Lo nuevo llega por este archivo, que el navegador revisa solo en cada visita.
    const esLaApp = /\/(index\.html)?$/.test(url.pathname);
    ev.respondWith((async () => {
      const pagina = await (await caches.open(VERSION)).match('./index.html');
      return (esLaApp && pagina) || fetch(req).catch(() => pagina || Response.error());
    })());
    return;
  }
  ev.respondWith((async () => {
    const c = await caches.open(VERSION); // solo lo suyo: mientras una versión nueva espera, hay dos guardadas
    const guardado = await c.match(req, { ignoreSearch: true });
    if (guardado) return guardado;
    try {
      const resp = await fetch(req);
      if (resp.ok) c.put(req, resp.clone());
      return resp;
    } catch {
      return Response.error();
    }
  })());
});
