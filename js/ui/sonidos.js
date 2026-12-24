// Sonidos de toque de Luka$: cristal, en Re mayor pentatónica, todo sintetizado. Se conecta solo; nadie más tiene que llamarlo.
const ESC = [587.33, 659.25, 739.99, 880, 987.77, 1174.66, 1318.51, 1479.98, 1760, 1975.53, 2349.32];
const [RE5, , FA5, LA5, , RE6, , FA6, LA6, , RE7] = ESC;
const CRISTAL = [[1, 1, 1], [2.76, .35, .5], [5.4, .12, .25]]; // múltiplo, volumen, duración: lo agudo se apaga antes
const PURA = [CRISTAL[0]];
// Ganancia de cada receta, calibrada midiendo su pico (dBFS): toque -20, teclas y fichas -16, premio -10. Así se oyen con el mismo volumen con que suena bien la animación.
const VOL = {
  toque: .088, elegir: .118, seccion: .118, anotar: .14, tecla: .118, abrir: .093, cerrar: .065, prender: .113, apagar: .113,
  guardado: .18, celebrar: .143, aviso: .13, borrado: .135, error: .25,
};

let azar = 77; // azar fijo: las pruebas oyen siempre lo mismo
const alAzar = () => (azar = (azar * 16807) % 2147483647) / 2147483647;

const equipos = new WeakMap();
// Salida de cada contexto: tope suave (nunca pasa de -6 dBFS, sin el retraso ni la subida de volumen del compresor), eco y ruido.
function equipo(ctx) {
  let e = equipos.get(ctx);
  if (e) return e;
  const tope = ctx.createWaveShaper(), K = .316, T = .5;
  tope.curve = Float32Array.from({ length: 4097 }, (_, i) => {
    const x = i / 2048 - 1, a = Math.abs(x);
    return a <= K ? x : Math.sign(x) * (K + (T - K) * Math.tanh((a - K) / (T - K)));
  });
  tope.connect(ctx.destination);
  const eco = ctx.createDelay(), vuelta = ctx.createGain(), baja = ctx.createGain();
  eco.delayTime.value = .085; vuelta.gain.value = .25; baja.gain.value = .22;
  eco.connect(vuelta); vuelta.connect(eco); eco.connect(baja); baja.connect(tope);
  const ruido = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .2), ctx.sampleRate), d = ruido.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = alAzar() * 2 - 1;
  e = { tope, eco, ruido, voces: [] };
  equipos.set(ctx, e);
  return e;
}

// Una nota: entra en 2 ms, cae exponencial y termina en cero (sin clic). f2 la desliza; corte la vuelve opaca.
function nota(ctx, t, f, dur, v, { f2, en = dur, tipo = 'sine', parc = CRISTAL, eco, corte, at = .002 } = {}) {
  const eq = equipo(ctx), general = ctx.createGain();
  eq.voces = eq.voces.filter((x) => x.fin > ctx.currentTime);
  while (eq.voces.length >= 8) { const g = eq.voces.shift().g.gain; g.cancelScheduledValues(t); g.setTargetAtTime(0, t, .004); }
  eq.voces.push({ g: general, fin: t + dur });
  general.connect(eq.tope);
  if (eco) general.connect(eq.eco);
  let salida = general;
  if (corte) { salida = ctx.createBiquadFilter(); salida.frequency.value = corte; salida.connect(general); }
  for (const [m, a, d] of parc) {
    const o = ctx.createOscillator(), g = ctx.createGain(), fin = t + Math.max(dur * d, at + .01);
    o.type = tipo;
    o.frequency.setValueAtTime(f * m, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2 * m, t + en);
    g.gain.value = 0;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v * a, t + at);
    g.gain.exponentialRampToValueAtTime(v * a * .001, fin);
    g.gain.linearRampToValueAtTime(0, fin + .004);
    o.connect(g); g.connect(salida);
    o.start(t); o.stop(fin + .006);
  }
}

function soplo(ctx, t, de, a, dur, v) {
  const { tope, ruido } = equipo(ctx), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = ruido; f.type = 'bandpass'; f.Q.value = 1.2;
  f.frequency.setValueAtTime(de, t); f.frequency.exponentialRampToValueAtTime(a, t + dur);
  g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + dur * .4); g.gain.linearRampToValueAtTime(0, t + dur);
  s.connect(f); f.connect(g); g.connect(tope);
  s.start(t); s.stop(t + dur);
}

const serie = (ctx, t, v, notas, paso, dur, o) => notas.forEach((f, i) => nota(ctx, t + i * paso, f, dur, v, o));

const RECETAS = {
  toque: (c, t, v) => nota(c, t, LA6, .065, v),
  elegir: (c, t, v, { puesto = 0 }) => nota(c, t, ESC[puesto % ESC.length], .11, v),
  seccion: (c, t, v, { puesto = 0 }) => { const f = [RE5, FA5, LA5, RE6][puesto % 4]; serie(c, t, v, [f, f * 1.5], .055, .16); },
  anotar: (c, t, v) => serie(c, t, v, [RE5, LA5, RE6], .035, .14),
  // 1..9 suben por la escala (son nueve: la última llega a La6), 0 es La4, 000 son tres Re5, borrar es un «tuk».
  tecla: (c, t, v, { tecla = '1' }) => {
    if (tecla === 'borrar') nota(c, t, 300, .08, v * 1.4, { f2: 170, tipo: 'triangle', parc: PURA, corte: 700 });
    else if (tecla === '000') serie(c, t, v, [RE5, RE5, RE5], .04, .07);
    else nota(c, t, tecla === '0' ? 440 : ESC[tecla - 1] || RE5, .11, v);
  },
  abrir: (c, t, v) => { nota(c, t, RE5, .16, v, { f2: LA5, en: .13, at: .01 }); soplo(c, t, 900, 2600, .14, v * .25); },
  cerrar: (c, t, v) => nota(c, t, LA5, .1, v, { f2: RE5, en: .09, at: .006 }),
  prender: (c, t, v) => serie(c, t, v, [RE6, LA6], .05, .09),
  apagar: (c, t, v) => serie(c, t, v, [LA6, RE6], .05, .09),
  guardado: (c, t, v) => serie(c, t, v, [RE6, FA6, LA6], .045, .35, { eco: true }),
  celebrar: (c, t, v) => {
    serie(c, t, v, [RE6, FA6, LA6, RE7], .045, .45, { eco: true });
    for (let i = 0; i < 3; i++) nota(c, t + .2 + i * .07, ESC[5 + Math.floor(alAzar() * 6)], .16, v * .3, { eco: true });
  },
  aviso: (c, t, v) => nota(c, t, FA6, .16, v, { at: .006 }),
  borrado: (c, t, v) => serie(c, t, v, [LA5, FA5, RE5], .06, .14, { parc: PURA, corte: 1500 }),
  error: (c, t, v) => serie(c, t, v, [293.66, 277.18], .13, .12, { tipo: 'triangle', parc: PURA, corte: 900, at: .006 }),
};

/** Programa el sonido en cualquier contexto (también OfflineAudioContext, para medirlo). */
export function pintar(ctx, nombre, opciones = {}, t = ctx.currentTime) {
  RECETAS[nombre]?.(ctx, t, VOL[nombre], opciones);
}

export function sonidosPrendidos() {
  try { return localStorage.getItem('luka.sonidos') !== 'no'; } catch { return true; }
}
export function ponerSonidos(si) {
  try { if (si) localStorage.removeItem('luka.sonidos'); else localStorage.setItem('luka.sonidos', 'no'); } catch { /* sin almacenamiento */ }
  if (si) sonar('prender'); // el toque llegó cuando todavía estaban apagados
}

let ctx = null, sueno = 0;
const dormir = () => { try { ctx?.suspend().catch(() => { }); } catch { /* ya cerrado */ } };
const enApertura = () => !!document.querySelector('.ap') || document.documentElement.matches('.cubre, .vuela');

export function sonar(nombre, opciones) {
  try {
    if (!sonidosPrendidos() || document.hidden || enApertura()) return;
    if (!ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return;
      // iPhone: no corta la música y respeta el botón de silencio.
      try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* no se deja */ }
      ctx = new AC({ latencyHint: 'interactive' });
    }
    ctx.resume().catch(() => { }); // siempre: puede estar a medio suspender
    pintar(ctx, nombre, opciones, ctx.currentTime + .005);
    clearTimeout(sueno);
    sueno = setTimeout(dormir, 30000);
  } catch { /* sin sonido la app sigue igual */ }
}

// ---------- Escuchas ----------
const PRIORIDAD = ['cerrar', 'abrir', 'aviso', 'borrado', 'guardado', 'celebrar', 'error'];
let tocado = -1e9, anoto = -1e9, cola = null;
// Lo que pasa a raíz de un toque se junta 40 ms y suena solo lo más importante.
function pedir(nombre) {
  if (performance.now() - tocado > 1500) return;
  if (nombre === 'abrir' && performance.now() - anoto < 600) return; // el + ya sonó
  if (cola === null) setTimeout(() => { const n = cola; cola = null; sonar(n); }, 40);
  else if (PRIORIDAD.indexOf(cola) > PRIORIDAD.indexOf(nombre)) return;
  cola = nombre;
}

const apagado = (el) => el.matches(':disabled') || !!el.closest('[aria-disabled="true"], [disabled]');
const esTecla = (el) => !!el.closest('.p-teclas');
const tecla = (el) => ({ tecla: el.hasAttribute('aria-label') ? 'borrar' : el.textContent.trim() });
const OPCION = 'input[type="radio"], input[type="checkbox"], [aria-pressed], .n-pestana, .in-bola';

function alTocar(ev) {
  const t = ev.target instanceof Element ? ev.target : null;
  let el = t?.closest('button, a[href], [role="button"], [role="radio"], [role="switch"], summary, label, input, select, textarea');
  if (!el || apagado(el)) return;
  if (el.tagName === 'LABEL') { // el click de la casilla llega enseguida: suena ese, no los dos
    if (el.control?.type !== 'file' || t === el.control) return;
  }
  if (esTecla(el)) { if (!ev.detail) sonar('tecla', tecla(el)); return; } // con el dedo ya sonó al bajar
  if (el.matches('[data-anotar]')) { anoto = performance.now(); sonar('anotar'); }
  else if (el.matches('.nav__item')) sonar('seccion', { puesto: [...el.parentElement.querySelectorAll('.nav__item:not([data-anotar])')].indexOf(el) });
  else if (el.matches('[role="switch"], .n-switch, .cal-switch')) {
    // En captura, una casilla ya trae el valor nuevo; un botón todavía trae el viejo.
    sonar((el.type === 'checkbox' ? el.checked : el.getAttribute('aria-checked') !== 'true') ? 'prender' : 'apagar');
  } else if (el.tagName === 'SUMMARY') sonar(el.parentElement.open ? 'apagar' : 'prender');
  else if (el.matches(OPCION)) {
    const grupo = el.closest('.chips, [role="group"], [role="radiogroup"], .n-pestanas, .n-guia__opciones, .in-reloj') || el.parentElement;
    sonar('elegir', { puesto: Math.max(0, [...grupo.querySelectorAll(OPCION)].indexOf(el)) });
  } else sonar('toque');
}

document.addEventListener('click', (ev) => {
  if (ev.isTrusted) tocado = performance.now();
  // Un click() del código no suena, salvo las filas-botón activadas con Enter.
  else if (!ev.target?.matches?.('[role="button"]')) return;
  try { alTocar(ev); } catch { /* nunca estorba al toque */ }
}, true);
document.addEventListener('change', (ev) => { if (ev.isTrusted && ev.target.tagName === 'SELECT') sonar('elegir', { puesto: ev.target.selectedIndex }); }, true);
document.addEventListener('pointerdown', (ev) => {
  const b = ev.target instanceof Element ? ev.target.closest('.p-teclas button') : null;
  if (!b || ev.button > 0 || apagado(b)) return;
  tocado = performance.now();
  sonar('tecla', tecla(b));
}, true);
// pointerup y no pointerdown: deslizar la pantalla no cuenta como toque. popstate: el «atrás» del celular.
for (const [donde, evento] of [[document, 'pointerup'], [document, 'keydown'], [window, 'popstate']]) {
  donde.addEventListener(evento, () => { tocado = performance.now(); }, true);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) dormir(); });

new MutationObserver((cambios) => {
  for (const c of cambios) {
    for (const n of c.addedNodes) {
      if (!(n instanceof Element)) continue;
      if (n.matches('.hoja__fondo')) pedir('abrir');
      else if (n.matches('.confeti')) pedir('celebrar');
      else if (n.matches('.toast')) {
        pedir(n.matches('.toast--error') ? 'error' : /borrad|quitad|deshizo/i.test(n.textContent) ? 'borrado' : n.matches('.toast--ok') ? 'guardado' : 'aviso');
      } else if (n.matches('.campo__error') || n.querySelector('.campo__error, .toast--error')) pedir('error');
    }
    for (const n of c.removedNodes) if (n instanceof Element && n.matches('.hoja__fondo')) pedir('cerrar');
  }
}).observe(document.body, { childList: true, subtree: true });
