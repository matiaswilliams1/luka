// Sonidos de Luka$: solo en lo importante (al anotar algo nuevo o cobrar, al celebrar y cuando algo falla). Tocar, escribir y moverse no suena.
// Cristal, en Re mayor pentatónica, todo sintetizado. Se conecta solo; nadie más tiene que llamarlo.
import { suscribir } from '../data/store.js';

const BRILLO = [1174.66, 1318.51, 1479.98, 1760, 1975.53, 2349.32];
const [RE6, , FA6, LA6, , RE7] = BRILLO;
const CRISTAL = [[1, 1, 1], [2.76, .35, .5], [5.4, .12, .25]]; // múltiplo, volumen, duración: lo agudo se apaga antes
// Calibrada midiendo su pico (-10 dBFS el premio): se oyen con el mismo volumen con que suena bien la animación.
const VOL = { guardado: .18, celebrar: .143, error: .25 };

let azar = 77; // azar fijo: las pruebas oyen siempre lo mismo
const alAzar = () => (azar = (azar * 16807) % 2147483647) / 2147483647;

const equipos = new WeakMap();
// Salida de cada contexto: tope suave (nunca pasa de -6 dBFS, sin el retraso ni la subida de volumen del compresor) y eco.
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
  e = { tope, eco, voces: [] };
  equipos.set(ctx, e);
  return e;
}

// Una nota: entra en 2 ms, cae exponencial y termina en cero (sin clic). corte la vuelve opaca.
function nota(ctx, t, f, dur, v, { tipo = 'sine', parc = CRISTAL, eco, corte, at = .002 } = {}) {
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
    o.frequency.value = f * m;
    g.gain.value = 0;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v * a, t + at);
    g.gain.exponentialRampToValueAtTime(v * a * .001, fin);
    g.gain.linearRampToValueAtTime(0, fin + .004);
    o.connect(g); g.connect(salida);
    o.start(t); o.stop(fin + .006);
  }
}

const serie = (ctx, t, v, notas, paso, dur, o) => notas.forEach((f, i) => nota(ctx, t + i * paso, f, dur, v, o));

const RECETAS = {
  guardado: (c, t, v) => serie(c, t, v, [RE6, FA6, LA6], .045, .35, { eco: true }),
  celebrar: (c, t, v) => {
    serie(c, t, v, [RE6, FA6, LA6, RE7], .045, .45, { eco: true });
    for (let i = 0; i < 3; i++) nota(c, t + .2 + i * .07, BRILLO[Math.floor(alAzar() * 6)], .16, v * .3, { eco: true });
  },
  error: (c, t, v) => serie(c, t, v, [293.66, 277.18], .13, .12, { tipo: 'triangle', parc: [CRISTAL[0]], corte: 900, at: .006 }),
};

export function sonidosPrendidos() {
  try { return localStorage.getItem('luka.sonidos') !== 'no'; } catch { return true; }
}
export function ponerSonidos(si) {
  try { if (si) localStorage.removeItem('luka.sonidos'); else localStorage.setItem('luka.sonidos', 'no'); } catch { /* sin almacenamiento */ }
  if (si) sonar('guardado'); // una muestra
}

let ctx = null, sueno = 0;
const dormir = () => { try { ctx?.suspend().catch(() => { }); } catch { /* ya cerrado */ } };
const enApertura = () => !!document.querySelector('.ap') || document.documentElement.matches('.cubre, .vuela');

function despertar() {
  if (!sonidosPrendidos() || document.hidden || enApertura()) return false;
  if (!ctx) {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return false;
    // iPhone: no corta la música y respeta el botón de silencio.
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* no se deja */ }
    ctx = new AC({ latencyHint: 'interactive' });
  }
  ctx.resume().catch(() => { }); // siempre: puede estar a medio suspender
  clearTimeout(sueno);
  sueno = setTimeout(dormir, 5000);
  return true;
}

function sonar(nombre) {
  try { if (despertar()) RECETAS[nombre](ctx, ctx.currentTime + .005, VOL[nombre]); } catch { /* sin sonido la app sigue igual */ }
}

// ---------- Cuándo suena ----------
let tocado = -1e9, anotado = -1e9;
const reciente = (t) => performance.now() - t < 1500;
suscribir((ev) => { if (ev.anoto) anotado = performance.now(); });
document.addEventListener('click', (ev) => {
  if (!ev.isTrusted) return;
  if (!ev.target.closest('.campo')) tocado = performance.now(); // tocar un campo no cuenta: ahí el error sale en vivo, con cada número
  // iPhone solo deja abrir el audio dentro de un toque, y el aviso sale después: el primer toque lo abre callado.
  try { if (!ctx || ctx.state === 'interrupted') despertar(); } catch { /* nunca estorba al toque */ }
}, true);
document.addEventListener('visibilitychange', () => { if (document.hidden) dormir(); });

// Acompaña lo que se ve: el aviso rojo, el confeti o el aviso de algo recién anotado. Uno solo por vez.
new MutationObserver((cambios) => {
  const sale = (sel) => cambios.some((c) => [...c.addedNodes].some((n) => n instanceof Element && n.matches(sel)));
  if (reciente(tocado) && sale('.toast--error, .campo__error')) { tocado = -1e9; sonar('error'); }
  else if (reciente(tocado) && sale('.confeti')) sonar('celebrar');
  else if (reciente(anotado) && sale('.toast')) sonar('guardado');
  else return;
  anotado = -1e9;
}).observe(document.body, { childList: true, subtree: true });
