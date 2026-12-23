// Sonido de la entrada de Luka$: todo sintetizado, en Re mayor. Los tiempos salen de tiempos.js.
import { M } from './tiempos.js';

const sonCache = new WeakMap();
const sonAzar = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647; // azar fijo: siempre suena igual

// Ruido base y respuesta de sala (1,6 s), una sola vez por contexto.
function sonBufs(ctx) {
  let b = sonCache.get(ctx);
  if (b) return b;
  const az = sonAzar(77), sr = ctx.sampleRate;
  const crear = (seg, canales, forma) => {
    const buf = ctx.createBuffer(canales, Math.ceil(seg * sr), sr);
    for (let c = 0; c < canales; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = (az() * 2 - 1) * forma(i / d.length);
    }
    return buf;
  };
  b = { ruido: crear(1.2, 1, () => 1), sala: crear(1.6, 2, (x) => (1 - x) ** 3.2 * Math.min(1, x * 90)) };
  sonCache.set(ctx, b);
  return b;
}

/** Programa lo que ocurre desde el segundo `desde`; el segundo 0 es ctx.currentTime === t0. Devuelve el volumen general. */
export function programar(ctx, salida, t0, desde = 0) {
  const { ruido, sala } = sonBufs(ctx), [V0, V1] = M.vuelo, corte = M.golpe - .04;
  const nodo = (n, a) => { n.connect(a); return n; };
  const ganancia = (v, a) => { const g = ctx.createGain(); g.gain.value = v; return nodo(g, a); };
  const comp = nodo(ctx.createDynamicsCompressor(), salida);
  comp.threshold.value = -12; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = .003; comp.release.value = .2;
  const general = ganancia(.6, comp);
  const vol = (v, t) => general.gain.linearRampToValueAtTime(v, Math.max(0, t0 + t));
  // 40 ms de silencio antes del golpe (también calla el eco anterior).
  if (desde < M.golpe && t0 + corte - .012 > ctx.currentTime) {
    general.gain.setValueAtTime(.6, t0 + corte - .012); vol(0, corte);
    general.gain.setValueAtTime(0, t0 + M.golpe - .004); vol(.6, M.golpe);
  }
  general.gain.setValueAtTime(.6, Math.max(0, t0 + 5.3)); vol(0, 5.85);
  const sol = ctx.createConvolver(), eco = ganancia(.5, sol);
  sol.buffer = sala; sol.connect(general);

  // Envolvente con paneo y envío al eco. Devuelve la entrada donde se conecta la fuente.
  const voz = (t, { v, at = .005, dur, rev = 0, pan = 0, pan2, cae = true }) => {
    const a = t0 + t, g = ctx.createGain(), p = ctx.createStereoPanner();
    g.gain.value = 0; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(v, a + at);
    if (cae) g.gain.exponentialRampToValueAtTime(v * .002, a + dur);
    else g.gain.setValueAtTime(v, a + dur - .02);
    g.gain.linearRampToValueAtTime(0, a + dur + .012);
    p.pan.setValueAtTime(pan, a); if (pan2 !== undefined) p.pan.linearRampToValueAtTime(pan2, a + dur);
    g.connect(p); p.connect(general); if (rev) p.connect(ganancia(rev, eco));
    return g;
  };
  const vale = (t) => t >= desde && t0 + t >= ctx.currentTime;
  // Nota: oscilador de frecuencia f, con deslizamiento opcional hasta f2.
  const tono = (t, f, o) => {
    if (!vale(t)) return;
    const s = ctx.createOscillator(), a = t0 + t;
    s.type = o.tipo || 'sine'; s.detune.value = o.det || 0;
    s.frequency.setValueAtTime(f, a); if (o.f2) s.frequency.exponentialRampToValueAtTime(o.f2, a + (o.en || o.dur));
    if (o.giro) {
      const am = nodo(ctx.createGain(), voz(t, o)), l = ctx.createOscillator();
      am.gain.value = .65; l.frequency.value = 9;
      l.connect(ganancia(.35, am.gain)); l.connect(ganancia(60, s.detune)); s.connect(am);
      l.start(a); l.stop(a + o.dur + .03);
    } else s.connect(voz(t, o));
    s.start(a); s.stop(a + o.dur + .03);
  };
  // Soplo: ruido por un filtro que se mueve de f a f2.
  const soplo = (t, f, f2, o) => {
    if (!vale(t)) return;
    const s = ctx.createBufferSource(), q = ctx.createBiquadFilter(), a = t0 + t;
    s.buffer = ruido; s.loop = true; q.type = o.tipo || 'bandpass'; q.Q.value = o.q || 1;
    q.frequency.setValueAtTime(f, a); q.frequency.exponentialRampToValueAtTime(f2, a + o.dur);
    s.connect(q); q.connect(voz(t, o)); s.start(a); s.stop(a + o.dur + .03);
  };
  // Moneda: parciales inarmónicos (el giro le pone temblor de 9 Hz).
  const clin = (t, k, v, dur, rev, giro) => [2600, 4100, 5900, 8300].forEach((f, i) =>
    tono(t, f * k, { v: v * [1, .7, .35, .16][i], at: .002, dur: dur * (1 - i * .15), rev, giro, det: [0, 7, -9, 5][i], pan: [-.15, .2, -.25, .3][i] }));

  // Colchón Re-La-Mi: es largo, así que si se entra tarde arranca donde vaya.
  const ini = Math.max(0, desde);
  if (ini < corte - .2 && t0 + ini >= ctx.currentTime) {
    const q = nodo(ctx.createBiquadFilter(), voz(ini, { v: 1, at: Math.min(.6, (corte - ini) / 2), dur: corte - ini, rev: .4, cae: false }));
    q.frequency.setValueAtTime(350, t0 + ini); q.frequency.exponentialRampToValueAtTime(2400, t0 + corte);
    for (const f of [146.83, 220, 329.63]) for (const det of [-7, 7]) {
      const s = ctx.createOscillator(); s.type = 'sawtooth'; s.frequency.value = f; s.detune.value = det;
      s.connect(ganancia(.018, q)); s.start(t0 + ini); s.stop(t0 + corte + .05);
    }
  }
  // Luz por la avenida y hilo de neón.
  soplo(M.pulso[0], 7000, 500, { v: .16, at: .12, dur: M.pulso[1] - M.pulso[0] + .1, pan: -.6, pan2: .15, rev: .3 });
  const [Z0, Z1] = M.traza, dz = Z1 - Z0 + .15;
  tono(Z0, 587.33, { f2: 1174.66, en: Z1 - Z0, v: .07, at: .15, dur: dz, rev: .6, pan: -.2, pan2: .2 });
  tono(Z0, 590, { f2: 1180, en: Z1 - Z0, v: .05, at: .2, dur: dz, rev: .6, pan: .3 });
  tono(Z0, 2349.3, { f2: 4698.6, en: Z1 - Z0, v: .012, at: .3, dur: dz, rev: .7 });
  clin(M.lanza, 1, .075, .85, .35, true);
  tono(M.infla[0], 210, { f2: 560, en: .14, v: .17, at: .025, dur: .24, rev: .2 });
  // Crecida: acorde "al revés" y ruido que sube, cortados en seco.
  const cr = M.golpe - .75;
  for (const f of [293.66, 440, 554.37, 659.25]) tono(cr, f, { v: .055, at: corte - cr - .03, dur: corte - cr, cae: false, rev: .3 });
  soplo(cr, 300, 5000, { v: .2, at: corte - cr - .03, dur: corte - cr, cae: false, q: .8 });

  // Golpe: grave, cuerpo para parlante de celular, moneda y campanas Dmaj9.
  const G = M.golpe;
  tono(G, 140, { f2: 45, en: .3, v: .8, at: .004, dur: .6 });
  tono(G, 370, { f2: 185, en: .14, v: .5, at: .003, dur: .3, tipo: 'triangle' });
  soplo(G, 500, 220, { v: .7, at: .003, dur: .16, q: .7, rev: .25 });
  clin(G, 1, .17, .7, .5);
  [146.83, 293.66, 369.99, 440, 554.37, 659.25].forEach((f, i) => {
    tono(G, f, { v: i ? .105 : .14, at: .006, dur: 1.7 - i * .1, rev: .5, pan: (i % 2 ? -1 : 1) * i * .08 });
    if (i) tono(G, f * 2.01, { v: .022, dur: .8, rev: .5 });
  });
  M.botes.forEach((t, i) => clin(t, 1.06 + i * .06, .07 - i * .018, .22, .25));
  // Letras: marimba.
  [587.33, 739.99, 880, 987.77, 1174.66].forEach((f, i) => {
    const t = M.letras + i * M.paso, pan = -.4 + i * .2;
    tono(t, f, { v: .3, at: .004, dur: .32, rev: .25, pan });
    tono(t, f * 3.93, { v: .07, at: .002, dur: .07, pan });
  });
  // Ventanas que se encienden.
  const az = sonAzar(2024), penta = [1174.66, 1318.51, 1479.98, 1760, 1975.53, 2349.32];
  for (let i = 0; i < 18; i++) tono(G + .04 + (i + az()) * .048, penta[Math.floor(az() * 6)], { v: .016 + az() * .012, dur: .14 + az() * .1, rev: .7, pan: az() * 1.8 - .9 });
  [2349.32, 2959.96, 3520, 4698.63].forEach((f, i) => tono(M.brillo + i * .035, f, { v: .016, at: .02, dur: .25, rev: .7, pan: -.45 + i * .3 }));
  // Vuelo y canto de la moneda.
  soplo(V0, 350, 3200, { v: .15, at: .4, dur: V1 - V0, pan: -.3, pan2: .5, rev: .3 });
  tono(V0, 293.66, { f2: 880, v: .07, at: .35, dur: V1 - V0, rev: .35 });
  soplo((V0 + V1) / 2, 1500, 5500, { v: .45, at: .02, dur: .11, q: 3, pan: .2 });
  // Aterrizaje y bolitas.
  tono(V1, 110, { f2: 73.42, en: .2, v: .4, at: .008, dur: .5 });
  [293.66, 440, 739.99, 1174.66].forEach((f, i) => {
    tono(V1, f, { v: [.16, .13, .1, .07][i], at: .01, dur: 1.7 - i * .15, rev: .45, pan: (i - 1.5) * .15 });
    tono(V1, f, { v: .04, at: .01, dur: 1, det: 8, tipo: 'triangle', rev: .3 });
  });
  [1174.66, 1318.51, 1479.98, 1760, 1975.53, 2349.32].forEach((f, i) => tono(M.bolas + i * .07, f, { v: .06, dur: .2, rev: .45, pan: -.5 + i * .2 }));
  return general;
}

/** Reproductor en vivo; null si no hay Web Audio. */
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
  intentar(() => sonBufs(ctx)); // desde ya, mientras la pantalla está en oscuro
  intentar(() => ctx.addEventListener('statechange', arrancar));
  return {
    desde(t) { intentar(() => { if (muerto) return; bajar(.05); bus = null; cero = performance.now() - t * 1000; activar(); }); },
    activar,
    get suena() { return !muerto && ctx.state === 'running'; },
    /** Pasa al aterrizaje, que ocurrirá dentro de `en` segundos. */
    saltar(en = .15) {
      intentar(() => {
        const V = M.vuelo[1], ahora = performance.now();
        if (muerto || cero === null || (ahora - cero) / 1000 >= V - .15) return;
        cero = ahora + (en - V) * 1000;
        bajar(.12); bus = null;
        if (ctx.state === 'running') bus = programar(ctx, ctx.destination, ctx.currentTime + en - V, V);
        else activar();
      });
    },
    callar() {
      if (muerto) return;
      muerto = true;
      intentar(() => bajar(.08));
      setTimeout(() => intentar(() => { ctx.close()?.catch(() => { }); }), 120);
    },
  };
}
