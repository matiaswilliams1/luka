// Luka$ — arranque: service worker, modo, módulos, store, sincronización, barra y navegación dinámica.
import * as store from './data/store.js';
import * as sync from './data/sync.js';
import * as auth from './data/auth.js';
import * as candado from './screens/candado.js'; // fijo también: si no carga, la app no abre saltándose el PIN
import * as registro from './modulos/registro.js';
import { iniciarRouter, alCambiarRuta, repintar, atras } from './ui/router.js';
import { html, montar, icono, crudo, $, $$, toast, delegar } from './ui/ui.js';
import { nomSvg } from './apertura/nombre.js';
import { hoy, horaBogota, formatoHora, formatoCorto } from './core/fechas.js';
import { enlaceAlEnviar } from './core/clientes.js';
import { INSTALADA } from '../config.js';

// Pantallas y módulos se cargan por separado con import(): si uno falla, el resto de la app sigue.
const PANTALLAS = [
  'entrada', 'inicio', 'ajustes', 'cuentas', 'clientes', 'prestamos', 'prestamo-form', 'prestamo-acciones',
  'registrar', 'importar', 'guia', 'modulos', 'agenda', 'recurrentes', 'movimientos', 'equipo',
];
const MODULOS = [
  'personal', 'prestamos', 'compraventa', 'servicios', 'comisiones', 'deudas', 'tarjetas', 'calendario', 'metas', 'equipo', 'motivacion', 'didactica',
];
const SIN_MARCO = new Set(['entrada', 'guia']); // pantallas completas: sin barra ni navegación

const CLASE_PILL = {
  local: 'off', sincronizado: 'ok', pendiente: 'pendiente', subiendo: 'pendiente',
  'sin-conexion': 'off', reconectar: 'error', 'otra-cuenta': 'error', error: 'error', 'actualizar-app': 'error',
};

let pestanaActual = null, rutaVisible = '', tituloVisible = '';
let firmaNav = '';

function registrarSW() {
  if (INSTALADA || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  let tocada = false;
  const avisar = (alTocar) => toast('Hay una versión nueva de Luka$', { duracion: 15000, accion: { texto: 'Actualizar', alTocar } });
  const habia = !!sw.controller; // sin nada antes es la primera instalación: nada que actualizar
  sw.addEventListener('controllerchange', () => { if (tocada) location.reload(); else if (habia) avisar(() => location.reload()); }); // el segundo caso: la actualizaron desde otra ventana
  sw.register('./sw.js').then((reg) => {
    const lista = () => {
      if (reg.waiting && sw.controller) avisar(() => { if (!reg.waiting) return location.reload(); tocada = true; reg.waiting.postMessage('actualizar'); });
    };
    lista();
    reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', lista));
  }).catch((e) => console.error('No se pudo registrar el service worker:', e?.message));
}

function pintarEsqueleto(conIndicador) {
  montar($('#barra'), html`
    <div class="barra__in">
      <button type="button" class="redondo" id="btn-atras" aria-label="Volver" hidden>${icono('atras')}</button>
      <button type="button" class="logo" id="logo" aria-label="Luka$, ver la animación">
        <img src="./icons/logo.webp" alt="" width="42" height="42"><span id="nombre">${crudo(nomSvg())}</span></button>
      <h1 class="barra__titulo" id="titulo-barra"></h1>
      ${conIndicador ? html`<button type="button" class="pill pill--off" id="indicador"></button>` : ''}
    </div>`);
  const tabs = document.createElement('nav');
  tabs.id = 'pestanas'; tabs.className = 'n-pestanas'; tabs.hidden = true;
  $('#barra').after(tabs);
  $('#btn-atras').addEventListener('click', () => atras());
  $('#logo').addEventListener('click', async () => { try { (await import('./apertura/abrir.js')).repetir(); } catch (e) { console.error('Animación:', e?.message); } });
}

// La hoja «Anotar» se carga al tocar: si falla, la app sigue y se avisa.
async function abrirAnotar() {
  try { await (await import('./screens/registrar.js')).abrirRegistrar(); }
  catch (e) { console.error('Anotar:', e?.message); toast('No se pudo abrir «Anotar». Intenta de nuevo', { tipo: 'error' }); }
}

// Botones fijos, iguales en celular y computador, con «Anotar» en el centro.
function pintarNav() {
  if (!store.listo()) return;
  const secs = registro.secciones(store.datos());
  const firma = JSON.stringify(secs);
  if (firma !== firmaNav) { // si nada cambió, no se repinta
    firmaNav = firma;
    const items = secs.map((s) => html`<a class="nav__item" href="#/${s.ruta}" data-seccion="${s.id}">${icono(s.icono)}<span>${s.texto}</span></a>`);
    items.splice(2, 0, html`<button type="button" class="nav__item nav__anotar" data-anotar aria-label="Anotar" title="Anotar">${icono('mas', { tam: 34 })}</button>`);
    montar($('#nav'), html`${items}`);
  }
  marcarNav(secs);
}

// Señal de que hay más pestañas a un lado (se difumina ese borde).
function marcarDesliz(c) {
  const izq = c.scrollLeft > 4, der = c.scrollLeft + c.clientWidth < c.scrollWidth - 4;
  c.dataset.mas = `${izq ? 'izq ' : ''}${der ? 'der' : ''}`.trim();
}

// Resalta la sección, pinta sus pestañas y pone el título. Lo que no es de ninguna sección cuelga de «Menú» (la última).
function marcarNav(secs) {
  const sec = secs.find((s) => s.pantallas.includes(pestanaActual)) || secs.at(-1);
  if (document.activeElement?.classList?.contains('nav__item')) document.activeElement.blur(); // R6 #11: el botón tocado antes no se queda marcado junto al nuevo
  $$('.nav__item').forEach((a) => { if (a.dataset.seccion === sec.id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const enPestana = sec.tabs.length > 1 && sec.tabs.some((t) => t.ruta === rutaVisible);
  const caja = $('#pestanas');
  caja.hidden = !enPestana;
  $('#titulo-barra').textContent = enPestana ? sec.texto : tituloVisible;
  if (!enPestana) return;
  caja.setAttribute('aria-label', sec.texto);
  montar(caja, html`${sec.tabs.map((t) => html`<a class="n-pestana" href="#/${t.ruta}"${t.ruta === rutaVisible ? html` aria-current="page"` : ''}>${t.texto}</a>`)}`);
  caja.onscroll = () => marcarDesliz(caja);
  requestAnimationFrame(() => marcarDesliz(caja));
  const activa = $('[aria-current]', caja);
  if (activa) caja.scrollLeft = activa.offsetLeft - (caja.clientWidth - activa.offsetWidth) / 2; // la activa siempre a la vista
}

function pintarIndicador(est) {
  const b = $('#indicador');
  if (!b || !est) return;
  const local = est.tipo === 'local'; // en modo local no se muestra la píldora: el texto vive en Ajustes
  b.hidden = local; b.style.display = local ? 'none' : '';
  b.className = `pill pill--${CLASE_PILL[est.tipo] || 'off'}`;
  const mensaje = est.mensaje || '';
  // En celular solo cabe una palabra corta: el mensaje largo va en title y aria-label.
  const corto = { sincronizado: '', pendiente: est.pendientes ? String(est.pendientes) : '…', subiendo: '…', 'sin-conexion': 'Sin señal', reconectar: 'Drive', 'otra-cuenta': 'Cuenta', error: 'Error', 'actualizar-app': 'Actualizar' }[est.tipo] ?? '';
  const largo = document.createElement('span'); largo.className = 'pill__largo'; largo.textContent = mensaje;
  const cortoEl = document.createElement('span'); cortoEl.className = 'pill__corto'; cortoEl.textContent = corto;
  b.replaceChildren(largo, cortoEl);
  const ultima = est.ultima ? `Última vez: ${formatoCorto(hoy(new Date(est.ultima)))}, ${formatoHora(horaBogota(new Date(est.ultima)))}` : '';
  b.title = [mensaje, ultima].filter(Boolean).join(' · ');
  b.setAttribute('aria-label', mensaje);
  b.disabled = est.tipo === 'local';
}

function conectarRutas() {
  alCambiarRuta(({ nombre, def, titulo }) => {
    document.body.dataset.pantalla = nombre;
    document.body.classList.toggle('sin-shell', SIN_MARCO.has(nombre));
    // Todo lo que no se abre desde los botones de abajo ni es una pestaña lleva la flecha para volver.
    const raices = store.listo() ? registro.secciones(store.datos()).flatMap((s) => [s.ruta, ...s.tabs.map((t) => t.ruta)]) : ['inicio'];
    const tieneAtras = !SIN_MARCO.has(nombre) && !raices.includes(nombre);
    const atrasBtn = $('#btn-atras'); const logo = $('#logo'); const tit = $('#titulo-barra');
    if (!atrasBtn) return;
    atrasBtn.hidden = !tieneAtras;
    logo.hidden = tieneAtras || nombre !== 'inicio';
    tituloVisible = nombre === 'inicio' ? '' : (titulo || '');
    tit.textContent = tituloVisible;
    document.title = nombre === 'inicio' || !titulo ? 'Luka$' : `${titulo} · Luka$`;
    pestanaActual = def.pestaña; rutaVisible = nombre;
    pintarNav();
  });
}

function mostrarFallo(mensaje) { // mensaje: texto o lista de párrafos
  montar($('#vista'), html`
    <div class="pantalla"><div class="vacia">
      <div class="vacia__icono">${icono('alerta', { tam: 40 })}</div>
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
  const letraDelCelular = !!globalThis.LukaAndroid?.letraGrande(); // en el APK, quien ya usa letra grande en su celular la encuentra puesta
  document.documentElement.classList.toggle('letra-grande', letraDelCelular);
  await candado.alAbrir($('#vista')); // con PIN, nada de la app se carga ni se pinta hasta acertarlo
  // Se cerró o cambió la cuenta en otra pestaña: esta se recarga, para no mezclar los datos de dos personas.
  window.addEventListener('storage', (e) => { if (e.key === 'luka.sesion' || e.key === 'luka.modo') location.reload(); });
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

  if (modo === 'google' && localStorage.getItem('luka.pasar')) {
    try { await store.traerSinCuenta(); localStorage.removeItem('luka.pasar'); }
    catch (e) { console.error('Pasar a la cuenta:', e?.message); toast('No pudimos pasar lo que anotaste sin cuenta. Sigue guardado aquí', { tipo: 'error', fijo: true }); }
  }

  sync.iniciar();
  pintarIndicador(sync.estado());
  sync.suscribir(pintarIndicador);
  $('#indicador').addEventListener('click', () => {
    sync.sincronizar({ interactivo: true }).catch(() => toast('No se pudo guardar en Drive. Intenta de nuevo', { tipo: 'error' }));
  });

  // Cada módulo arranca lo suyo (suscripciones, calendario…); si uno falla, los demás siguen.
  for (const m of registro.modulos()) {
    try { m.iniciar?.(); } catch (e) { console.error(`No arrancó el módulo «${m.id}»:`, e?.message); }
  }

  const aplicarLetra = () => document.documentElement.classList.toggle('letra-grande', store.ajustes()?.letraGrande ?? letraDelCelular);
  aplicarLetra();
  delegar($('#nav'), 'click', '[data-anotar]', abrirAnotar);
  pintarNav();
  let pendiente = null;
  store.suscribir(({ tipo }) => {
    if (tipo === 'ya-borrado') toast('Esto ya se había borrado', { tipo: 'error', fijo: true });
    aplicarLetra();
    clearTimeout(pendiente);
    pendiente = setTimeout(() => { pintarNav(); repintar(); }, 120);
  });

  // Los WhatsApp salen con el saludo y el «hoy» o «mañana» del momento en que se envían.
  const alTocarWa = (ev) => {
    const a = ev.target.closest?.('a[href^="https://wa.me/"]');
    if (!a) return;
    a.dataset.borrador ||= a.getAttribute('href');
    a.href = enlaceAlEnviar(a.dataset.borrador);
  };
  for (const tipo of ['click', 'auxclick', 'contextmenu']) document.addEventListener(tipo, alTocarWa, true);

  // La app puede quedar abierta varios días: al volver con otra fecha, lo que se ve se pone al día.
  let dia = hoy();
  const otroDia = () => { if (document.hidden || dia === hoy()) return; dia = hoy(); pintarNav(); repintar(); };
  document.addEventListener('visibilitychange', otroDia);
  window.addEventListener('focus', otroDia);

  iniciarRouter({ inicial: 'inicio' });
}

arrancar().catch((e) => {
  console.error('Error de arranque:', e?.message);
  document.body.classList.add('sin-shell');
  mostrarFallo('Algo falló al abrir Luka$. Tus datos no se tocaron.');
});
