// Luka$ — arranque: service worker, modo, módulos, store, sincronización, barra y navegación dinámica.
import * as store from './data/store.js';
import * as sync from './data/sync.js';
import * as auth from './data/auth.js';
import * as registro from './modulos/registro.js';
import { iniciarRouter, alCambiarRuta, repintar, atras } from './ui/router.js';
import { html, montar, icono, $, $$, toast, delegar } from './ui/ui.js';

// Pantallas y módulos se cargan por separado con import(): si uno falla, el resto de la app sigue.
const PANTALLAS = [
  'entrada', 'inicio', 'ajustes', 'cuentas', 'clientes', 'prestamos', 'prestamo-form', 'prestamo-acciones',
  'registrar', 'importar', 'guia', 'modulos', 'mas', 'agenda', 'recurrentes', 'movimientos',
];
const MODULOS = [
  'personal', 'prestamos', 'compraventa', 'servicios', 'comisiones', 'deudas', 'tarjetas', 'calendario', 'metas', 'motivacion', 'didactica',
];
const SIN_MARCO = new Set(['entrada', 'guia']); // pantallas completas: sin barra ni navegación

const CLASE_PILL = {
  local: 'off', sincronizado: 'ok', pendiente: 'pendiente', subiendo: 'pendiente',
  'sin-conexion': 'off', reconectar: 'error', 'otra-cuenta': 'error', error: 'error', 'actualizar-app': 'error',
};

let pestanaActual = null;
let firmaNav = '';

function registrarSW() {
  if (!('serviceWorker' in navigator)) return;
  const habiaControlador = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').catch((e) => console.error('No se pudo registrar el service worker:', e?.message));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!habiaControlador) return; // primera instalación: nada que actualizar
    toast('Hay una versión nueva de Luka$', { duracion: 15000, accion: { texto: 'Actualizar', alTocar: () => location.reload() } });
  });
}

function pintarEsqueleto(conIndicador) {
  montar($('#barra'), html`
    <div class="barra__in">
      <button type="button" class="btn btn--texto btn--icono" id="btn-atras" aria-label="Volver" hidden>${icono('atras')}</button>
      <span class="logo" id="logo" aria-label="Luka$">Luka<b>$</b></span>
      <h1 class="barra__titulo" id="titulo-barra"></h1>
      ${conIndicador ? html`<button type="button" class="btn btn--primario btn--chico" id="btn-anotar">+ Anotar</button>` : ''}
      ${conIndicador ? html`<button type="button" class="pill pill--off" id="indicador"></button>` : ''}
    </div>`);
  $('#btn-atras').addEventListener('click', () => atras());
  $('#btn-anotar')?.addEventListener('click', abrirAnotar);
}

// La hoja «Anotar» se carga al tocar: si falla, la app sigue y se avisa.
async function abrirAnotar() {
  try { await (await import('./screens/registrar.js')).abrirRegistrar(); }
  catch (e) { console.error('Anotar:', e?.message); toast('No se pudo abrir «Anotar». Intenta de nuevo', { tipo: 'error' }); }
}

// Navegación: móvil = Inicio · 1.ª pestaña · «+ Anotar» al centro · Cuentas · Más. Computador (riel) = todo, y «+ Anotar» va en la barra de arriba.
function itemsNav(d) {
  const pests = registro.pestanas(d);
  const items = [
    { id: 'inicio', texto: 'Inicio', icono: 'inicio', ruta: 'inicio' },
    ...pests.map((p, i) => ({ id: p.id, texto: p.texto, icono: p.icono, ruta: p.ruta, soloRiel: i >= 1 })),
    { id: 'cuentas', texto: 'Cuentas', icono: 'cuentas', ruta: 'cuentas' },
    ...(registro.modulo('didactica') ? [{ id: 'reportes', texto: 'Reportes', icono: 'reportes', ruta: 'reportes', soloRiel: true }] : []),
    { id: 'mas', texto: 'Más', icono: 'menu', ruta: 'mas' },
    { id: 'ajustes', texto: 'Ajustes', icono: 'ajustes', ruta: 'ajustes', soloRiel: true },
  ];
  // El botón central va después de ceil(k/2) ítems visibles en el celular.
  const k = items.filter((i) => !i.soloRiel).length;
  const tras = Math.ceil(k / 2);
  let vistos = 0, pos = items.length;
  for (let i = 0; i < items.length; i++) { if (!items[i].soloRiel && ++vistos === tras) { pos = i + 1; break; } }
  items.splice(pos, 0, { id: 'anotar', texto: 'Anotar', icono: 'mas', anotar: true });
  return items;
}

function marcarNav() {
  const items = $$('.nav__item');
  items.forEach((a) => { a.removeAttribute('aria-current'); a.removeAttribute('data-resalta'); });
  if (document.activeElement?.classList?.contains('nav__item')) document.activeElement.blur(); // R6 #11: el ítem tocado antes no se queda marcado junto al nuevo
  const mas = items.find((a) => a.dataset.pestana === 'mas');
  const el = items.find((a) => a.dataset.pestana === pestanaActual);
  if (el) {
    el.setAttribute('aria-current', 'page');
    if (el.classList.contains('n-solo-riel')) mas?.setAttribute('data-resalta', 'movil'); // T21: solo en el celular, donde ese ítem no se ve
  } else mas?.setAttribute('data-resalta', '1'); // sin pestaña (Logros, Resumen, Comisiones…) o colgada de «Más»: se resalta «Más» (C24)
}

function pintarNav() {
  if (!store.listo()) return;
  const items = itemsNav(store.datos());
  const firma = JSON.stringify(items);
  if (firma === firmaNav) return; // nada cambió: no se repinta
  firmaNav = firma;
  montar($('#nav'), html`${items.map((p) => p.anotar ? html`
    <button type="button" class="nav__item nav__anotar" data-anotar>${icono('mas')}<span>Anotar</span></button>` : html`
    <a class="nav__item${p.soloRiel ? ' n-solo-riel' : ''}" href="#/${p.ruta}" data-pestana="${p.id}">${icono(p.icono)}<span>${p.texto}</span></a>`)}`);
  marcarNav();
}

function pintarIndicador(est) {
  const b = $('#indicador');
  if (!b || !est) return;
  const local = est.tipo === 'local'; // en modo local no se muestra la píldora: el texto vive en Ajustes
  b.hidden = local; b.style.display = local ? 'none' : '';
  b.className = `pill pill--${CLASE_PILL[est.tipo] || 'off'}`;
  const mensaje = est.mensaje || '';
  // En celular solo cabe una palabra corta: el mensaje largo va en title y aria-label.
  const corto = { local: 'Prueba', sincronizado: '', pendiente: est.pendientes ? String(est.pendientes) : '…', subiendo: '…', 'sin-conexion': 'Sin señal', reconectar: 'Drive', 'otra-cuenta': 'Cuenta', error: 'Error', 'actualizar-app': 'Actualizar' }[est.tipo] ?? '';
  const largo = document.createElement('span'); largo.className = 'pill__largo'; largo.textContent = mensaje;
  const cortoEl = document.createElement('span'); cortoEl.className = 'pill__corto'; cortoEl.textContent = corto;
  b.replaceChildren(largo, cortoEl);
  const ultima = est.ultima ? `Última sincronización: ${new Date(est.ultima).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}` : '';
  b.title = [mensaje, ultima].filter(Boolean).join(' · ');
  b.setAttribute('aria-label', mensaje);
  b.disabled = est.tipo === 'local';
}

function conectarRutas() {
  alCambiarRuta(({ nombre, def, titulo }) => {
    document.body.dataset.pantalla = nombre;
    document.body.classList.toggle('sin-shell', SIN_MARCO.has(nombre));
    const tieneAtras = !!def.atras;
    const atrasBtn = $('#btn-atras'); const logo = $('#logo'); const tit = $('#titulo-barra');
    if (!atrasBtn) return;
    atrasBtn.hidden = !tieneAtras;
    logo.hidden = tieneAtras || nombre !== 'inicio';
    tit.textContent = nombre === 'inicio' ? '' : (titulo || '');
    document.title = nombre === 'inicio' || !titulo ? 'Luka$' : `${titulo} · Luka$`;
    pestanaActual = def.pestaña;
    marcarNav();
  });
}

function mostrarFallo(mensaje) { // mensaje: texto o lista de párrafos
  montar($('#vista'), html`
    <div class="pantalla"><div class="vacia">
      <div class="vacia__emoji">😕</div>
      <div class="vacia__titulo">No pudimos abrir Luka$</div>
      ${[].concat(mensaje).map((m) => html`<p class="vacia__texto">${m}</p>`)}
      <button type="button" class="btn btn--primario">Volver a intentar</button>
    </div></div>`);
  $('#vista .btn').addEventListener('click', () => location.reload());
}

async function cargarTodo() {
  const pedidos = [
    ...PANTALLAS.map((n) => [`screens/${n}`, import(`./screens/${n}.js`)]),
    ...MODULOS.map((n) => [`modulos/${n}`, import(`./modulos/${n}.js`)]),
    ['ui/ayuda', import('./ui/ayuda.js')],
  ];
  const res = await Promise.allSettled(pedidos.map(([, p]) => p));
  res.forEach((r, i) => { if (r.status === 'rejected') console.error('No se pudo cargar', pedidos[i][0], r.reason?.message); });
  const ayuda = res[res.length - 1];
  if (ayuda.status === 'fulfilled') { try { ayuda.value.instalarAyuda(); } catch (e) { console.error('Ayuda:', e?.message); } }
}

async function arrancar() {
  registrarSW();
  const modo = localStorage.getItem('luka.modo');
  let perfil = null;
  if (modo === 'local') perfil = 'local';
  else if (modo === 'google') { const s = auth.sesionGuardada(); if (s?.email) perfil = `g:${s.email}`; }

  await cargarTodo();
  pintarEsqueleto(!!perfil);
  conectarRutas();

  if (!perfil) { // sin modo elegido: solo la pantalla de entrada
    if (location.hash !== '#/entrada') history.replaceState(null, '', `${location.pathname}${location.search}#/entrada`);
    window.addEventListener('hashchange', () => { if (location.hash !== '#/entrada') location.hash = '#/entrada'; });
    iniciarRouter({ inicial: 'entrada' });
    return;
  }

  try {
    await store.iniciar({ perfil });
  } catch (e) {
    console.error('No se pudo abrir el almacenamiento:', e?.message);
    document.body.classList.add('sin-shell');
    const aviso = e?.name === 'LukaBloqueada' ? ['Luka$ está abierta en otra pestaña: ciérrala y vuelve a intentar.']
      : /versión más nueva/.test(e?.message || '') ? [e.message, 'Cierra y vuelve a abrir la app para que se actualice.']
      : ['No pudimos abrir tus datos en este aparato.', 'Si estás en una ventana privada, ábrela en una normal.'];
    mostrarFallo(aviso);
    return;
  }

  sync.iniciar();
  pintarIndicador(sync.estado());
  sync.suscribir(pintarIndicador);
  $('#indicador').addEventListener('click', () => {
    sync.sincronizar({ interactivo: true }).catch(() => toast('No se pudo sincronizar. Intenta de nuevo', { tipo: 'error' }));
  });

  // Cada módulo arranca lo suyo (suscripciones, calendario…); si uno falla, los demás siguen.
  for (const m of registro.modulos()) {
    try { m.iniciar?.(); } catch (e) { console.error(`No arrancó el módulo «${m.id}»:`, e?.message); }
  }

  const aplicarLetra = () => document.documentElement.classList.toggle('letra-grande', !!store.ajustes()?.letraGrande);
  aplicarLetra();
  delegar($('#nav'), 'click', '[data-anotar]', abrirAnotar);
  pintarNav();
  let pendiente = null;
  store.suscribir(() => {
    aplicarLetra();
    clearTimeout(pendiente);
    pendiente = setTimeout(() => { pintarNav(); repintar(); }, 120);
  });

  iniciarRouter({ inicial: 'inicio' });
}

arrancar().catch((e) => {
  console.error('Error de arranque:', e?.message);
  document.body.classList.add('sin-shell');
  mostrarFallo('Ocurrió un error al arrancar. Tus datos no se tocaron.');
});
