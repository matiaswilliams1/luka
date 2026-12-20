// Luka$ — arranque (pieza 4): service worker, modo, store, sincronización, barra, navegación.
import * as store from './data/store.js';
import * as sync from './data/sync.js';
import * as auth from './data/auth.js';
import { iniciarRouter, alCambiarRuta, repintar, atras } from './ui/router.js';
import { html, montar, icono, $, $$, toast } from './ui/ui.js';
import './screens/entrada.js';
import './screens/inicio.js';
import './screens/ajustes.js';

// Las pantallas de las otras piezas se cargan por separado: si una falla, el resto de la app sigue.
const OTRAS = [
  () => import('./screens/cuentas.js'), () => import('./screens/clientes.js'), () => import('./screens/prestamos.js'),
  () => import('./screens/prestamo-form.js'), () => import('./screens/prestamo-acciones.js'),
  () => import('./screens/registrar.js'), () => import('./screens/importar.js'),
];

const PESTANAS = [
  { id: 'inicio', texto: 'Inicio', icono: 'inicio' },
  { id: 'prestamos', texto: 'Préstamos', icono: 'prestamos' },
  { id: 'clientes', texto: 'Clientes', icono: 'clientes' },
  { id: 'cuentas', texto: 'Cuentas', icono: 'cuentas' },
  { id: 'ajustes', texto: 'Ajustes', icono: 'ajustes' },
];

const CLASE_PILL = {
  local: 'off', sincronizado: 'ok', pendiente: 'pendiente', subiendo: 'pendiente',
  'sin-conexion': 'off', reconectar: 'error', 'otra-cuenta': 'error', error: 'error', 'actualizar-app': 'error',
};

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
      ${conIndicador ? html`<button type="button" class="pill pill--off" id="indicador"></button>` : ''}
    </div>`);
  montar($('#nav'), html`${PESTANAS.map((p) => html`
    <a class="nav__item" href="#/${p.id}" data-pestana="${p.id}">${icono(p.icono)}<span>${p.texto}</span></a>`)}`);
  $('#btn-atras').addEventListener('click', () => atras());
}

function pintarIndicador(est) {
  const b = $('#indicador');
  if (!b || !est) return;
  b.className = `pill pill--${CLASE_PILL[est.tipo] || 'off'}`;
  b.textContent = est.mensaje || '';
  b.title = est.ultima ? `Última sincronización: ${new Date(est.ultima).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}` : '';
  b.disabled = est.tipo === 'local';
}

function conectarRutas() {
  alCambiarRuta(({ nombre, def, titulo }) => {
    document.body.classList.toggle('sin-shell', nombre === 'entrada');
    const tieneAtras = !!def.atras;
    const atrasBtn = $('#btn-atras'); const logo = $('#logo'); const tit = $('#titulo-barra');
    if (!atrasBtn) return;
    atrasBtn.hidden = !tieneAtras;
    logo.hidden = tieneAtras || nombre !== 'inicio';
    tit.textContent = nombre === 'inicio' ? '' : (titulo || '');
    document.title = nombre === 'inicio' || !titulo ? 'Luka$' : `${titulo} · Luka$`;
    $$('.nav__item').forEach((a) => {
      if (a.dataset.pestana === def.pestaña) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  });
}

function mostrarFallo(mensaje) {
  montar($('#vista'), html`
    <div class="pantalla"><div class="vacia">
      <div class="vacia__emoji">😕</div>
      <div class="vacia__titulo">No pudimos abrir Luka$</div>
      <p class="vacia__texto">${mensaje}</p>
      <button type="button" class="btn btn--primario">Reintentar</button>
    </div></div>`);
  $('#vista .btn').addEventListener('click', () => location.reload());
}

async function arrancar() {
  registrarSW();
  const modo = localStorage.getItem('luka.modo');
  let perfil = null;
  if (modo === 'local') perfil = 'local';
  else if (modo === 'google') { const s = auth.sesionGuardada(); if (s?.email) perfil = `g:${s.email}`; }

  await Promise.allSettled(OTRAS.map((f) => f().catch((e) => { console.error('Pantalla no disponible:', e?.message); })));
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
    mostrarFallo('No se pudo abrir el almacenamiento de este aparato. Si estás en una ventana privada, ábrela en una normal.');
    return;
  }

  sync.iniciar();
  pintarIndicador(sync.estado());
  sync.suscribir(pintarIndicador);
  $('#indicador').addEventListener('click', () => {
    sync.sincronizar({ interactivo: true }).catch(() => toast('No se pudo sincronizar. Intenta de nuevo', { tipo: 'error' }));
  });

  let pendiente = null;
  store.suscribir(() => { clearTimeout(pendiente); pendiente = setTimeout(repintar, 120); });

  iniciarRouter({ inicial: 'inicio' });
}

arrancar().catch((e) => {
  console.error('Error de arranque:', e?.message);
  document.body.classList.add('sin-shell');
  mostrarFallo('Ocurrió un error al arrancar. Tus datos no se tocaron.');
});
