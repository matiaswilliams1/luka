// Luka$ — ayudantes de interfaz (pieza 4). Todo texto del usuario pasa por html`` (escapa).
import { revisarPesos, formatoMiles, formatoPesos, formatearEnVivo } from '../core/dinero.js';

// ---------- Seguridad ----------
class HtmlSeguro {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}

export function esc(s) {
  if (s === null || s === undefined) return '';
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function aTexto(v) {
  if (v === null || v === undefined || v === false || v === true) return '';
  if (v instanceof HtmlSeguro) return v.s;
  if (Array.isArray(v)) return v.map(aTexto).join('');
  return esc(String(v));
}

export function html(strings, ...valores) {
  let out = strings[0];
  for (let i = 0; i < valores.length; i++) out += aTexto(valores[i]) + strings[i + 1];
  return new HtmlSeguro(out);
}

// SOLO para texto constante del programador.
export function crudo(s) { return new HtmlSeguro(String(s)); }

export function montar(el, contenido) {
  el.innerHTML = contenido instanceof HtmlSeguro ? contenido.s : esc(contenido);
  activarCamposDinero(el);
}

// Atributos extra: { 'data-accion': 'x', disabled: true }. Ignora nombres raros y onXxx.
function atr(attrs) {
  if (!attrs) return '';
  let out = '';
  for (const [k, v] of Object.entries(attrs)) {
    if (!/^[a-zA-Z][\w:-]*$/.test(k) || /^on/i.test(k)) continue;
    if (v === false || v === null || v === undefined) continue;
    out += v === true ? ` ${k}` : ` ${k}="${esc(v)}"`;
  }
  return out;
}
const A = (attrs) => new HtmlSeguro(atr(attrs));

// ---------- DOM ----------
export const $ = (sel, raiz = document) => raiz.querySelector(sel);
export const $$ = (sel, raiz = document) => Array.from(raiz.querySelectorAll(sel));

export function delegar(raiz, evento, selector, fn) {
  const manejador = (ev) => {
    const objetivo = ev.target instanceof Element ? ev.target.closest(selector) : null;
    if (objetivo && raiz.contains(objetivo)) fn(ev, objetivo);
  };
  raiz.addEventListener(evento, manejador);
  return () => raiz.removeEventListener(evento, manejador);
}

// ---------- Toast ----------
function capaToasts() {
  let c = document.getElementById('toasts');
  if (!c) {
    c = document.createElement('div');
    c.id = 'toasts'; c.className = 'toasts';
    c.setAttribute('aria-live', 'polite');
    document.body.append(c);
  }
  return c;
}

// Al marcar algo, la lista puede subir y un segundo toque en el mismo sitio caería sobre otra persona: ese toque no cuenta.
let ultimoToque = null;
export function toqueRepetido(ev, ahora = Date.now()) {
  if (!ev?.detail) return false; // teclado o lector de pantalla: no hay sitio
  const y = window.scrollY, u = ultimoToque;
  const rep = !!u && ahora - u.t < 2500 && Math.abs(y - u.y) < 20 && Math.hypot(ev.clientX - u.cx, ev.clientY - u.cy) < 48;
  ultimoToque = rep ? null : { t: ahora, y, cx: ev.clientX, cy: ev.clientY };
  if (rep) toast('Acabas de tocar aquí. Si es otro, toca otra vez', { duracion: 4000 });
  return rep;
}

let ultimoAviso = null;
export function toast(mensaje, { tipo = 'info', duracion = 3000, accion, enlace, fijo = false, cede = false } = {}) {
  // Uno solo a la vez: el nuevo reemplaza al viejo, salvo que el viejo (recién salido) traiga «Deshacer» y el nuevo no traiga botón o ceda el paso.
  const u = ultimoAviso;
  if (u && (!accion || cede) && Date.now() - u.t < 1000 && u.nodo.isConnected !== false && (u.fijo || (u.deshacer && tipo !== 'error' && u.nodo.querySelector?.('.toast__accion') !== null))) return;
  const t = document.createElement('div');
  t.className = `toast toast--${tipo}`;
  t.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
  const txt = document.createElement('span');
  txt.textContent = mensaje;
  t.append(txt);
  let cerrado = false;
  const quitar = () => {
    if (cerrado) return; cerrado = true;
    if (ultimoAviso?.nodo === t) ultimoAviso = null; // ya tocado o vencido: no frena al siguiente
    t.classList.add('toast--sale');
    setTimeout(() => t.remove(), 220);
  };
  if (accion) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'toast__accion'; b.textContent = accion.texto;
    b.addEventListener('click', () => { quitar(); accion.alTocar?.(); });
    t.append(b);
  }
  if (enlace) { // va después de «Deshacer»: { texto, url }
    const a = document.createElement('a');
    a.className = 'toast__accion toast__enlace'; a.href = enlace.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = enlace.texto;
    t.append(a);
  }
  const c = capaToasts();
  while (c.children.length) c.firstChild.remove();
  c.append(t);
  ultimoAviso = { nodo: t, t: Date.now(), fijo, deshacer: accion?.texto === 'Deshacer' };
  setTimeout(quitar, enlace ? Math.max(duracion, 12000) : accion ? Math.max(duracion, 8000) : duracion);
}

// ---------- Hojas ----------
let hojasAbiertas = 0;
let esperandoAtras = false;
let contadorHoja = 0;
const cierresPorHash = new Set();

window.addEventListener('popstate', () => { esperandoAtras = false; });
// Se recargó con una ventana abierta: se quitan sus pasos del historial para que «atrás» no quede muerto.
if (globalThis.history?.state?.hoja) { esperandoAtras = true; history.go(-(history.state.nivel || 1)); }
window.addEventListener('hashchange', () => { for (const f of [...cierresPorHash]) f(); });

// Las filas que hacen de botón se abren también con Enter y Espacio.
document.addEventListener('keydown', (ev) => {
  if ((ev.key !== 'Enter' && ev.key !== ' ') || ev.defaultPrevented || ev.repeat || !ev.target?.matches?.('[role="button"][tabindex="0"]:not(button, a, input)')) return;
  ev.preventDefault();
  ev.target.click();
});

const FOCO = 'summary, a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function abrirHoja({ titulo = '', contenido, alAbrir, ancho = 'normal' } = {}) {
  const idHoja = ++contadorHoja;
  const previo = document.activeElement;
  const fondo = document.createElement('div');
  fondo.className = 'hoja__fondo';
  const hoja = document.createElement('div');
  hoja.className = 'hoja' + (ancho === 'normal' ? '' : ` hoja--${ancho}`); // ancho o noche
  hoja.setAttribute('role', 'dialog');
  hoja.setAttribute('aria-modal', 'true');
  hoja.setAttribute('aria-label', titulo || 'Ventana');
  hoja.tabIndex = -1;
  const cabeza = document.createElement('div');
  cabeza.className = 'hoja__cabeza';
  const h = document.createElement('h2');
  h.textContent = titulo;
  const x = document.createElement('button');
  x.type = 'button'; x.className = 'btn btn--texto btn--icono'; x.setAttribute('aria-label', 'Cerrar');
  x.innerHTML = String(icono('cerrar'));
  cabeza.append(h, x);
  const cuerpo = document.createElement('div');
  cuerpo.className = 'hoja__cuerpo';
  hoja.append(cabeza, cuerpo);
  fondo.append(hoja);
  if (contenido !== undefined) montar(cuerpo, contenido);

  let empujada = false;
  const hashAlAbrir = globalThis.location?.hash;
  if (!esperandoAtras) {
    try { history.pushState({ hoja: idHoja, nivel: hojasAbiertas + 1 }, ''); empujada = true; } catch { /* sin historial: se cierra igual */ }
  }
  hojasAbiertas++;
  document.body.classList.add('hoja-abierta');
  document.body.append(fondo);

  let resolver;
  const cerrada = new Promise((r) => { resolver = r; });
  let cerrando = false;

  function limpiar() {
    document.removeEventListener('keydown', teclas, true);
    window.removeEventListener('popstate', alAtras);
    cierresPorHash.delete(cerrarSinHistorial);
    fondo.remove();
    hojasAbiertas = Math.max(0, hojasAbiertas - 1);
    if (!hojasAbiertas) document.body.classList.remove('hoja-abierta');
    if (previo && previo.isConnected) { try { previo.focus({ preventScroll: true }); } catch { /* nada */ } }
    resolver();
  }
  function cerrar() {
    if (cerrando) return; cerrando = true;
    limpiar();
    if (empujada) { esperandoAtras = true; history.back(); }
  }
  function cerrarSinHistorial() { if (cerrando) return; cerrando = true; empujada = false; limpiar(); }
  // Solo cuenta lo que la persona toca (isTrusted): los valores puestos por el código no.
  let escrito = false, preguntando = false;
  const alEscribir = (ev) => { if (ev.isTrusted && ev.target.type !== 'search') escrito = true; };
  hoja.addEventListener('input', alEscribir);
  hoja.addEventListener('change', alEscribir);
  hoja.addEventListener('hoja:limpia', () => { escrito = false; }); // la lanza quien guarda y deja la hoja abierta
  hoja.addEventListener('hoja:sucia', () => { escrito = true; }); // la lanza quien escoge algo con botones
  async function preguntarCierre() {
    if (preguntando) return; preguntando = true;
    const si = await confirmar({ titulo: '¿Cerrar sin guardar?', aceptar: 'Cerrar sin guardar', cancelar: 'Seguir escribiendo', peligro: true });
    preguntando = false;
    if (!si) return;
    // La pregunta aún está volviendo en el historial: se espera para no pisar los dos «atrás».
    if (esperandoAtras) window.addEventListener('popstate', () => cerrar(), { once: true }); else cerrar();
  }
  function alAtras() {
    if (cerrando || !empujada) return;
    if (idHoja <= (history.state?.hoja ?? 0)) return;
    // Si cambió la dirección no fue «atrás» sino un enlace: no se pregunta ni se vuelve a empujar el paso.
    if (escrito && globalThis.location?.hash === hashAlAbrir) { history.pushState({ hoja: idHoja, nivel: hojasAbiertas }, ''); preguntarCierre(); return; }
    cerrando = true; empujada = false; limpiar();
  }
  function teclas(ev) {
    if (!fondo.isConnected) return;
    // solo la hoja más alta reacciona
    const todas = document.querySelectorAll('.hoja__fondo');
    if (todas[todas.length - 1] !== fondo) return;
    if (ev.key === 'Escape') { ev.stopPropagation(); if (escrito) preguntarCierre(); else cerrar(); return; }
    if (ev.key === 'Tab') {
      // Lo de un desplegable cerrado no cuenta: si no, el «último» nunca recibe el foco y el Tab se sale.
      const f = $$(FOCO, hoja).filter((e) => e.offsetParent !== null && !e.closest('details:not([open]) > :not(summary)'));
      if (!f.length) { ev.preventDefault(); return; }
      const primero = f[0], ultimo = f[f.length - 1];
      if (ev.shiftKey && (document.activeElement === primero || document.activeElement === hoja)) { ev.preventDefault(); ultimo.focus(); }
      else if (!ev.shiftKey && document.activeElement === ultimo) { ev.preventDefault(); primero.focus(); }
    }
  }
  document.addEventListener('keydown', teclas, true);
  window.addEventListener('popstate', alAtras);
  cierresPorHash.add(cerrarSinHistorial);
  x.addEventListener('click', cerrar);
  let pulsoEnFondo = false;
  fondo.addEventListener('pointerdown', (e) => { pulsoEnFondo = e.target === fondo; });
  fondo.addEventListener('click', (e) => {
    if (e.target !== fondo || !pulsoEnFondo) return;
    if (escrito) toast('Toca la X para cerrar sin guardar'); else cerrar();
  });
  hoja.addEventListener('click', (e) => { if (e.target instanceof Element && e.target.closest('[data-cerrar]')) cerrar(); });
  // Un enlace dentro de la ventana ocupa el paso de la ventana en el historial: así «atrás» no queda muerto.
  hoja.addEventListener('click', async (e) => {
    const a = e.target instanceof Element ? e.target.closest('a[href^="#/"]') : null;
    if (!a || a.target || e.defaultPrevented || !empujada || cerrando) return;
    e.preventDefault();
    const irA = () => location.replace(a.getAttribute('href'));
    if (!escrito) { irA(); return; }
    if (!await confirmar({ titulo: '¿Cerrar sin guardar?', aceptar: 'Cerrar sin guardar', cancelar: 'Seguir escribiendo', peligro: true })) return;
    if (esperandoAtras) window.addEventListener('popstate', irA, { once: true }); else irA();
  });

  // T15: el primer campo de escribir queda listo en todos los anchos (en el celular abre el teclado).
  const foco = $('[autofocus]', cuerpo) || $$('input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]):not([type="date"]), textarea', cuerpo).find((e) => !e.disabled && e.offsetParent !== null);
  if (foco) foco.focus({ preventScroll: true }); else hoja.focus({ preventScroll: true });
  try { alAbrir?.(hoja, cerrar); } catch (e) { console.error('Error al abrir la hoja:', e?.message); toast('Este formulario no abrió bien. Ciérralo e intenta de nuevo', { tipo: 'error' }); }
  return { el: hoja, cerrar, cerrada };
}

export async function confirmar({ titulo = '¿Seguro?', mensaje = '', aceptar = 'Sí', cancelar = 'Cancelar', peligro = false } = {}) {
  let resultado = false;
  const { cerrada } = abrirHoja({
    titulo,
    contenido: html`
      ${mensaje ? html`<p class="texto-2">${mensaje}</p>` : ''}
      <div class="hoja__pie">
        ${boton(cancelar, { variante: 'secundario', attrs: { 'data-cerrar': true } })}
        ${boton(aceptar, { variante: peligro ? 'peligro' : 'primario', attrs: { 'data-ok': true } })}
      </div>`,
    alAbrir: (el, cerrar) => {
      $('[data-ok]', el).addEventListener('click', () => { resultado = true; cerrar(); });
    },
  });
  await cerrada;
  return resultado;
}

// ---------- Celebración ----------
export function celebrar(mensaje = '¡Registrado!') {
  toast(mensaje, { tipo: 'ok' });
  try { navigator.vibrate?.(15); } catch { /* sin vibración */ }
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('div');
  c.className = 'confeti'; c.setAttribute('aria-hidden', 'true');
  const colores = ['#FBF1E0', '#C9774F', '#EDB665', '#A9B463'];
  for (let i = 0; i < 16; i++) {
    const p = document.createElement('span');
    p.className = 'confeti__pieza';
    p.style.setProperty('--x', `${8 + Math.random() * 84}%`);
    p.style.setProperty('--dx', `${Math.round((Math.random() - .5) * 120)}px`);
    p.style.setProperty('--rot', `${Math.round(180 + Math.random() * 540)}deg`);
    p.style.setProperty('--d', `${Math.round(Math.random() * 120)}ms`);
    p.style.setProperty('--c', colores[i % 3]);
    c.append(p);
  }
  document.body.append(c);
  setTimeout(() => c.remove(), 1100);
}

// ---------- Formularios ----------
export function leerFormulario(form) {
  const out = {};
  for (const el of Array.from(form.elements)) {
    const n = el.name;
    if (!n || el.disabled || el.type === 'file' || el.type === 'button' || el.type === 'submit') continue;
    if (el.type === 'radio') { if (el.checked) out[n] = el.value; else if (!(n in out)) out[n] = undefined; continue; }
    if (el.type === 'checkbox') { out[n] = el.checked; continue; }
    if (el.hasAttribute('data-dinero')) { out[n] = el.value.trim() === '' ? null : (revisarPesos(el.value).valor ?? NaN); continue; }
    if (el.type === 'number') { out[n] = el.value === '' ? null : Number(el.value); continue; }
    out[n] = String(el.value).trim();
  }
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}

export function mostrarErrores(form, errores = {}) {
  $$('.campo--error', form).forEach((c) => c.classList.remove('campo--error'));
  $$('.campo__error', form).forEach((e) => e.remove());
  let primero = null;
  let arriba = null; // X39: si ningún campo a la vista tiene el error, se muestra arriba
  const oculto = [];
  for (const [campo, mensaje] of Object.entries(errores)) {
    const el = form.elements[campo];
    const nodo = el instanceof RadioNodeList ? el[0] : el;
    const caja = nodo?.closest?.('.campo') || null;
    const msg = document.createElement('div');
    msg.className = 'campo__error'; msg.setAttribute('role', 'alert'); msg.textContent = mensaje;
    if (caja?.closest('[hidden]')) oculto.push(msg);
    else if (caja) { caja.classList.add('campo--error'); caja.append(msg); primero = primero || nodo; }
    else { form.prepend(msg); arriba = msg; }
  }
  if (!primero && !arriba && oculto.length) { form.prepend(oculto[0]); arriba = oculto[0]; }
  if (primero) { primero.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); primero.focus?.({ preventScroll: true }); }
  else arriba?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
}

function quitarError(el) {
  const caja = el.closest?.('.campo--error');
  if (!caja) return;
  caja.classList.remove('campo--error');
  $$('.campo__error', caja).forEach((e) => e.remove());
}

function ponerError(el, mensaje) {
  quitarError(el);
  const caja = el.closest('.campo');
  if (!caja) return;
  const msg = document.createElement('div');
  msg.className = 'campo__error'; msg.setAttribute('role', 'alert'); msg.textContent = mensaje;
  caja.classList.add('campo--error'); caja.append(msg);
}

// E18: el rojo se quita apenas la persona vuelve a escribir. E37: la rueda no cambia números.
// Ningún formulario de Luka$ se envía al navegador: aunque falle el código de una hoja, los datos nunca van a la dirección.
document.addEventListener('submit', (ev) => ev.preventDefault(), true);
function quitarErroresDe(form) {
  form.querySelectorAll('.campo--error').forEach((c) => c.classList.remove('campo--error'));
  form.querySelectorAll('.campo__error').forEach((e) => e.remove());
}
// Corre en captura, antes que los del form: un formulario puede volver a poner su error en vivo.
const alCambiarCampo = (ev) => {
  if (!(ev.target instanceof Element)) return;
  const form = ev.target.closest('form');
  if (form) quitarErroresDe(form); else quitarError(ev.target);
  // T26: al ser por formulario, corregir el valor ya limpia también el aviso «Elige otra cuenta».
};
document.addEventListener('input', alCambiarCampo, true);
document.addEventListener('change', alCambiarCampo, true);
// Pone (mensaje) o quita (null/'') el error de UN campo. Acepta Element, RadioNodeList o null.
export function errorCampo(el, mensaje) {
  const nodo = el instanceof RadioNodeList ? el[0] : el;
  if (!nodo) return;
  if (mensaje) ponerError(nodo, mensaje); else quitarError(nodo);
}
// Un número que ya viene puesto queda seleccionado: al escribir 3 sobre un 1 queda 3, no 13.
document.addEventListener('focusin', (ev) => {
  const t = ev.target;
  if (t instanceof HTMLInputElement && t.type === 'number' && t.value !== '') setTimeout(() => { if (document.activeElement === t) t.select(); }, 0);
});
// En una cantidad (unidades, cuotas) «1.000» es mil, como se escribe aquí; el navegador entiende 1.
document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t instanceof HTMLInputElement && t.type === 'number' && t.inputMode === 'numeric' && /^\d+(\.\d{3})+$/.test(t.value)) t.value = t.value.replace(/\./g, '');
}, true);
document.addEventListener('wheel', (ev) => {
  const t = ev.target;
  if (t instanceof HTMLInputElement && t.type === 'number' && t === document.activeElement) t.blur();
}, { passive: true });

export function activarCamposDinero(raiz) {
  $$('input[data-dinero]', raiz).forEach((inp) => {
    if (!inp.hasAttribute('inputmode')) inp.setAttribute('inputmode', 'numeric'); // «Anotar» trae el suyo: tiene teclado propio
    inp.setAttribute('autocomplete', 'off');
    // Lo que no se entiende NO se borra: se avisa. Al escribir se ponen los puntos si el texto son puros dígitos (formatearEnVivo); lo demás («50k») se lee al salir del campo.
    const formatear = (final) => {
      const { valor, aviso } = revisarPesos(inp.value);
      if (valor !== null) {
        quitarError(inp);
        const nuevo = formatoMiles(valor);
        if (nuevo !== inp.value) inp.value = nuevo;
      } else if (final && aviso) {
        ponerError(inp, aviso);
      }
    };
    if (!inp.dataset.dineroActivo) {
      inp.dataset.dineroActivo = '1';
      inp.addEventListener('input', () => {
        const r = formatearEnVivo(inp.value, inp.selectionStart ?? inp.value.length);
        if (!r || r.texto === inp.value) return;
        inp.value = r.texto;
        try { inp.setSelectionRange(r.cursor, r.cursor); } catch { /* tipo sin selección */ }
      });
      inp.addEventListener('change', () => formatear(true));
      inp.addEventListener('focus', () => { if (inp.value !== '') setTimeout(() => { if (document.activeElement === inp) inp.select(); }, 0); });
    }
    formatear(true);
  });
}

/** Perla = lo que pagas; moneda = lo que te llega. Los mismos signos del reloj de Inicio. */
export const signo = (entra) => html`<i class="signo${entra ? ' signo--entra' : ''}"></i>`;

/** Ancho aproximado de una cifra en letras (--n): con él las cifras grandes se encogen antes de salirse. */
export const anchoCifra = (texto) => [...String(texto)].reduce((s, x) => s + (x === '.' ? 0.3 : 0.74), 0).toFixed(2);

// Marca visual de los chips tipo radio (sin depender de :has). Quien marque un radio por código, la llama.
export function marcarChips(radio) {
  const chips = radio.closest('.chips');
  if (!chips) return;
  $$('input[type="radio"]', chips).forEach((o) => o.closest('.chip')?.classList.toggle('chip--activo', o.checked));
}
document.addEventListener('change', (ev) => {
  const r = ev.target;
  if (r instanceof HTMLInputElement && r.type === 'radio') marcarChips(r);
});

// ---------- Íconos ----------
const ICONOS = {
  inicio: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>',
  prestamos: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.8"/><path d="M6 9.5v.01M18 14.5v.01"/>',
  clientes: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.6a3.5 3.5 0 010 6.8"/><path d="M18 14.4c2.2.7 3.5 2.6 3.5 5.6"/>',
  cuentas: '<path d="M3 7a2 2 0 012-2h12v3"/><path d="M3 7v11a2 2 0 002 2h14a1 1 0 001-1V9a1 1 0 00-1-1H5a2 2 0 01-2-1z"/><circle cx="16.5" cy="14" r="1.2"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  atras: '<path d="M15 5l-7 7 7 7"/>',
  cerrar: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  editar: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
  borrar: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  whatsapp: '<path d="M3 21l1.6-4.8A8.5 8.5 0 1 1 8 19.6L3 21z"/><path d="M9 9.5c.5 2.5 2.5 4.5 5 5l1.5-1.5-2-1-1 .8c-1-.5-1.8-1.3-2.3-2.3l.8-1-1-2L9 9.5z"/>',
  telefono: '<path d="M6.2 3.5h2.9l1.6 4.2-2 1.6a12 12 0 006 6l1.6-2 4.2 1.6v2.9a2 2 0 01-2.2 2A16.6 16.6 0 014.200 5.700a2 2 0 012-2.200z"/>',
  camara: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  nube: '<path d="M7 18a4 4 0 010-8 5.5 5.5 0 0110.7 1.3A3.4 3.4 0 0117 18H7z"/>',
  'sin-red': '<path d="M2 8.8a15 15 0 0120 0M5 12.5a10 10 0 0114 0M8.5 16a5 5 0 017 0M12 19.5h.01M3 3l18 18"/>',
  flecha: '<path d="M9 5l7 7-7 7"/>',
  // v2: módulos
  negocio: '<path d="M4 9l1.5-5h13L20 9"/><path d="M4 9a2.7 2.7 0 005.3 0 2.7 2.7 0 005.4 0A2.7 2.7 0 0020 9"/><path d="M5 12v8h14v-8"/><path d="M10 20v-4h4v4"/>',
  servicios: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M9 7V5a1.5 1.5 0 011.5-1.5h3A1.5 1.5 0 0115 5v2"/><path d="M3 13h18"/>',
  deudas: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  tarjeta: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/>',
  metas: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  reportes: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  calendario: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  menu: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>',
  // accesos a un toque
  transferencia: '<path d="M4 8h15M15 4l4 4-4 4"/><path d="M20 16H5M9 12l-4 4 4 4"/>',
  fijos: '<path d="M4 11a8 8 0 0114-5l2 2"/><path d="M20 3v5h-5"/><path d="M20 13a8 8 0 01-14 5l-2-2"/><path d="M4 21v-5h5"/>',
  movimientos: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  comision: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-7 7M9 9h.01M15 15h.01"/>',
  equipo: '<circle cx="12" cy="7" r="3"/><circle cx="5" cy="10" r="2.2"/><circle cx="19" cy="10" r="2.2"/><path d="M7.5 20c0-3.6 2-6 4.5-6s4.500 2.4 4.500 6M2 19c0-2.800 1.300-4.500 3.500-4.500M22 19c0-2.800-1.300-4.500-3.500-4.500"/>',
  racha: '<path d="M12 3c1 4 6 6 6 11a6 6 0 01-12 0c0-2 1-4 2.500-5 0 2 1 3 2 3 1.500-2 .5-6 1.500-9z"/>',
  resumen: '<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 3h6v3H9zM9 11h6M9 15h4"/>',
  'compra-tarjeta': '<path d="M12 19H5a2.500 2.500 0 01-2.500-2.500v-9A2.500 2.500 0 015 5h14a2.500 2.500 0 012.500 2.500V12M2.500 10h19"/><path d="M18 15v7M14.500 18.500h7"/>',
  'pago-tarjeta': '<path d="M12 19H5a2.500 2.500 0 01-2.500-2.500v-9A2.500 2.500 0 015 5h14a2.500 2.500 0 012.500 2.500V12M2.500 10h19"/><path d="M14.500 18l2.500 2.500 4.500-5"/>',
  cuadrar: '<path d="M12 4v16M7 20h10M5 7h14"/><path d="M5 7l-2.500 6.500a2.600 2.600 0 005 0zM19 7l-2.500 6.500a2.600 2.600 0 005 0z"/>',
  'trabajo-nuevo': '<path d="M12 20H5.500A2.500 2.500 0 013 17.500v-8A2.500 2.500 0 015.500 7h13A2.500 2.500 0 0121 9.500V12"/><path d="M9 7V5a1.500 1.500 0 011.500-1.500h3A1.500 1.500 0 0115 5v2M18 15v7M14.500 18.500h7"/>',
  gasto: '<path d="M7 17L17 7M8 7h9v9"/>',
  ingreso: '<path d="M17 7L7 17M16 17H7V8"/>',
  'pago-deuda': '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M8.500 10.500l2.500 2.500 4.500-5"/>',
  ahorro: '<path d="M4 12a7 6 0 017-6h3a6 6 0 015 3h2v5h-2l-2 2v3h-3v-2h-3v2H8v-3a6 6 0 01-4-4z"/><path d="M10 9.500h4M16 11h.01"/>',
  venta: '<path d="M3 4h2l2.500 11h10l2.500-8H6"/><circle cx="9" cy="19.500" r="1.500"/><circle cx="17" cy="19.500" r="1.500"/>',
  mercancia: '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9z"/><path d="M4 7.500l8 4.500 8-4.500M12 12v9"/>',
  fiado: '<path d="M6 3h11a2 2 0 012 2v16H6a2 2 0 01-2-2V5a2 2 0 012-2z"/><path d="M4 17h15M9 8h6M9 12h4"/>',
  cobro: '<circle cx="12" cy="7" r="4.500"/><path d="M12 5v4"/><path d="M3 17h4l3 1.500h4a1.500 1.500 0 010 3H9M3 21.500h13l5-4.500a1.600 1.600 0 00-2.300-2L16 17"/>',
  surtido: '<path d="M2.500 6h11v11h-11zM13.500 10h4l3 3.500V17h-7"/><circle cx="7" cy="18" r="1.800"/><circle cx="17" cy="18" r="1.800"/>',
  producto: '<path d="M3 12V4h8l10 10-7 7z"/><path d="M7.500 8.500h.01"/>',
  'cliente-nuevo': '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c0-3.600 2.900-6 6.500-6s6.500 2.400 6.500 6M19 7v6M16 10h6"/>',
};

export function icono(nombre, { tam = 24 } = {}) {
  const p = ICONOS[nombre] || '';
  return new HtmlSeguro(`<svg xmlns="http://www.w3.org/2000/svg" width="${Number(tam) || 24}" height="${Number(tam) || 24}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${p}</svg>`);
}

// ---------- Componentes ----------
export function boton(texto, { variante = 'primario', tipo = 'button', bloque = false, chico = false, icono: ic, attrs } = {}) {
  const tipoSeguro = ['button', 'submit', 'reset'].includes(tipo) ? tipo : 'button';
  const clases = `btn btn--${esc(variante)}${bloque ? ' btn--bloque' : ''}${chico ? ' btn--chico' : ''}`;
  return html`<button type="${tipoSeguro}" class="${clases}"${A(attrs)}>${ic ? icono(ic, { tam: 20 }) : ''}${texto}</button>`;
}

export function tarjeta({ titulo, contenido, clase = '', attrs } = {}) {
  return html`<section class="tarjeta ${clase}"${A(attrs)}>${titulo ? html`<h3 class="tarjeta__titulo">${titulo}</h3>` : ''}${contenido}</section>`;
}

export function cifra(pesos, { tam = 'm', signo = false } = {}) {
  const n = Math.round(Number(pesos) || 0);
  const tono = signo ? (n < 0 ? ' negativo' : n > 0 ? ' positivo' : '') : '';
  const texto = signo && n > 0 ? `+${formatoPesos(n)}` : formatoPesos(n);
  return html`<span class="cifra cifra--${esc(tam)}${tono}">${texto}</span>`;
}

export function etiqueta(texto, tono = 'neutro') {
  return html`<span class="etiqueta etiqueta--${esc(tono)}">${texto}</span>`;
}

export function avatar(nombre) {
  const partes = String(nombre ?? '').replace(/[^\p{L}\p{N}\s]/gu, '').trim().split(/\s+/).filter(Boolean);
  const ini = ((partes[0]?.[0] || '') + (partes.length > 1 ? partes[1][0] : '')).toUpperCase() || '?';
  return html`<span class="avatar" aria-hidden="true">${ini}</span>`;
}

export function fila({ titulo, subtitulo, derecha, ruta, attrs, avatar: av } = {}) {
  const cuerpo = html`
    ${av !== undefined && av !== null && av !== '' ? html`<span class="fila__avatar" aria-hidden="true">${av}</span>` : ''}
    <div class="fila__cuerpo"><div class="fila__titulo">${titulo}</div>${subtitulo ? html`<div class="fila__sub">${subtitulo}</div>` : ''}</div>
    ${derecha !== undefined && derecha !== null && derecha !== '' ? html`<span class="fila__der">${derecha}</span>` : ''}`;
  if (ruta) return html`<a class="fila" href="#/${ruta}"${A(attrs)}>${cuerpo}</a>`;
  if (attrs && Object.keys(attrs).some((k) => k.startsWith('data-'))) {
    return html`<div class="fila" role="button" tabindex="0"${A(attrs)}>${cuerpo}</div>`;
  }
  return html`<div class="fila"${A(attrs)}>${cuerpo}</div>`;
}

export function listaVacia({ icono: emoji = '✨', titulo = '', texto = '', accion } = {}) {
  let a = '';
  if (accion?.ruta) a = html`<a class="btn btn--primario" href="#/${accion.ruta}">${accion.texto}</a>`;
  else if (accion) a = boton(accion.texto, { attrs: accion.attrs });
  return html`<div class="vacia"><div class="vacia__emoji" aria-hidden="true">${emoji}</div><div class="vacia__titulo">${titulo}</div>${texto ? html`<p class="vacia__texto">${texto}</p>` : ''}${a}</div>`;
}

let contadorCampo = 0;
function campoBase({ nombre, etiqueta: et, requerido, ayuda, control }) {
  const id = `c-${String(nombre).replace(/\W/g, '')}-${++contadorCampo}`;
  return html`<div class="campo"><label class="campo__etiqueta" for="${id}">${et}${requerido ? ' *' : ''}</label>${control(id)}${ayuda ? html`<div class="campo__ayuda">${ayuda}</div>` : ''}</div>`;
}

export function campoTexto({ nombre, etiqueta: et, valor = '', requerido = false, tipo = 'text', placeholder = '', ayuda = '', attrs } = {}) {
  const t = ['text', 'tel', 'email', 'number', 'time', 'search', 'url', 'password'].includes(tipo) ? tipo : 'text';
  return campoBase({ nombre, etiqueta: et, requerido, ayuda, control: (id) =>
    html`<input class="campo__control" id="${id}" name="${nombre}" type="${t}" value="${valor ?? ''}" placeholder="${placeholder}"${requerido ? A({ required: true, 'aria-required': 'true' }) : ''}${A(attrs)}>` });
}

export function campoDinero({ nombre, etiqueta: et, valor, requerido = false, ayuda = '', attrs } = {}) {
  const v = valor === null || valor === undefined || valor === '' ? '' : formatoMiles(valor);
  return campoBase({ nombre, etiqueta: et, requerido, ayuda, control: (id) =>
    html`<div class="campo--dinero"><span class="campo__prefijo" aria-hidden="true">$</span><input class="campo__control" id="${id}" name="${nombre}" type="text" autocomplete="off" data-dinero value="${v}" placeholder="0"${requerido ? A({ required: true, 'aria-required': 'true' }) : ''}${A({ inputmode: 'numeric', ...attrs })}></div>` });
}

// `max`: si lo guardado ya era posterior, el tope es esa fecha, para poder corregir lo demás.
export function campoFecha({ nombre, etiqueta: et, valor, requerido = false, min, max } = {}) {
  return campoBase({ nombre, etiqueta: et, requerido, control: (id) =>
    html`<input class="campo__control" id="${id}" name="${nombre}" type="date" value="${valor ?? ''}"${A({ min, max: max && valor > max ? valor : max, required: requerido || null })}>` });
}

export function campoArea({ nombre, etiqueta: et, valor = '', filas = 3, placeholder = '' } = {}) {
  return campoBase({ nombre, etiqueta: et, control: (id) =>
    html`<textarea class="campo__control" id="${id}" name="${nombre}" rows="${Number(filas) || 3}" placeholder="${placeholder}">${valor ?? ''}</textarea>` });
}

export function selector({ nombre, etiqueta: et, opciones = [], valor, requerido = false } = {}) {
  return campoBase({ nombre, etiqueta: et, requerido, control: (id) =>
    html`<select class="campo__control" id="${id}" name="${nombre}"${requerido ? A({ required: true }) : ''}>${opciones.map((o) => html`<option value="${o.valor}"${String(o.valor) === String(valor) ? A({ selected: true }) : ''}>${o.texto}</option>`)}</select>` });
}

export function segmentado({ nombre, etiqueta: et, opciones = [], valor } = {}) {
  return html`<div class="campo" role="radiogroup"${A({ 'aria-label': et })}>${et ? html`<span class="campo__etiqueta">${et}</span>` : ''}<div class="chips">${opciones.map((o) => {
    const act = String(o.valor) === String(valor);
    return html`<label class="chip${act ? ' chip--activo' : ''}"><input class="solo-lector" type="radio" name="${nombre}" value="${o.valor}"${act ? A({ checked: true }) : ''}><span>${o.texto}</span></label>`;
  })}</div></div>`;
}
