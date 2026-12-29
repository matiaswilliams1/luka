// Sonido de la entrada: tres cerrojos de bóveda y un acorde. Todo sintetizado; los tiempos salen de tiempos.js.
import { M } from './tiempos.js';

/** Programa lo que ocurre desde el segundo `desde`; el segundo 0 es ctx.currentTime === t0. Devuelve el volumen general. */
export function programar(ctx, salida, t0, desde = 0) {
  const general = ctx.createGain(); general.gain.value = .6; general.connect(salida);
  const nota = (t, f, v, dur, tipo = 'sine', f2) => {
    if (t < desde || t0 + t < ctx.currentTime) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), a = t0 + t;
    o.type = tipo; o.frequency.setValueAtTime(f, a); if (f2) o.frequency.exponentialRampToValueAtTime(f2, a + dur);
    g.gain.setValueAtTime(.0001, a); g.gain.exponentialRampToValueAtTime(v, a + .012); g.gain.exponentialRampToValueAtTime(.0001, a + dur);
    o.connect(g); g.connect(general); o.start(a); o.stop(a + dur + .05);
  };
  for (const t of M.puertas) {
    nota(t + .02, 1900, .12, .05, 'square'); nota(t + M.cerrojo, 150, .7, .35, 'triangle', 55); // la rueda suelta y el golpe del cerrojo
    nota(t + M.cerrojo, 70, .25, M.corre, 'sawtooth', 45); // la puerta rodando
  }
  for (const [i, f] of [293.66, 440, 554.37, 739.99].entries()) nota(M.marca + i * .07, f, .16, 2.4 - i * .2);
  return general;
}

export function crearSonido() {
  let ctx;
  try { const AC = globalThis.AudioContext || globalThis.webkitAudioContext; ctx = AC && new AC(); } catch { }
  if (!ctx) return null;
  let cero = null, bus = null, muerto = false; // cero: instante de performance.now() que es el segundo 0
  const intentar = (f) => { try { f(); } catch (e) { console.warn('Sonido:', e.message); } };
  const bajar = (seg) => {
    if (!bus) return;
    const g = bus.gain, a = ctx.currentTime;
    g.cancelScheduledValues(a); g.setValueAtTime(g.value, a); g.linearRampToValueAtTime(0, a + seg);
  };
  const arrancar = () => intentar(() => {
    if (muerto || bus || cero === null || ctx.state !== 'running') return;
    const t = (performance.now() - cero) / 1000;
    if (t < 5.3) bus = programar(ctx, ctx.destination, ctx.currentTime + .015 - t, Math.max(0, t - .015));
  });
  const activar = () => intentar(() => {
    if (muerto) return;
    if (ctx.state === 'running') arrancar(); else ctx.resume().then(arrancar, () => { });
  });
  intentar(() => ctx.addEventListener('statechange', arrancar));
  return {
    desde(t) { intentar(() => { if (muerto) return; bajar(.05); bus = null; cero = performance.now() - t * 1000; activar(); }); },
    activar,
    get suena() { return !muerto && ctx.state === 'running'; },
    callar() {
      if (muerto) return;
      muerto = true;
      intentar(() => bajar(.08));
      setTimeout(() => intentar(() => { ctx.close()?.catch(() => { }); }), 120);
    },
  };
}
