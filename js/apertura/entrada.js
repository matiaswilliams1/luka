// Animación de entrada: una luz corre por la ciudad, dibuja la L, cae la moneda, todo se enciende y la L se vuelve el reloj de Inicio.
import { M, crearReloj, esperaToque } from './tiempos.js';
import { crearEscena } from './escena.js';
import { LOGO, logArcos, logRot } from './logo3d.js';
import { crearSonido } from './sonido.js';
import { NOM_X, NOM_CENTRO } from './nombre.js';

const lim = (x) => Math.max(0, Math.min(1, x)), tr = (t, a, b) => lim((t - a) / (b - a)), mez = (a, b, k) => a + (b - a) * k;
const suave = (x) => x * x * x * (x * (6 * x - 15) + 10), sale = (x) => 1 - (1 - x) ** 4, rebota = (x) => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2, cam = (x) => (x < .5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2);
const LISTO = 3.16; // el logo ya está completo: hasta aquí puede llegar sin la app
const DISCO = .5365, ARO = .482, ANILLO = DISCO * 157 / 126, HILO = DISCO * 2.5 / 126, TOCA = .278; // medidas del reloj de Inicio: disco, aro, anillo y su grosor; y dónde toca el rayo el pie de la L

/** Todo lo que se ve en el segundo t. W y H son la pantalla; `d` es el reloj donde aterriza (centro y radio) y `d.nombre`, el sitio del nombre en el encabezado. */
export function instante(t, W, H, d) {
  const an = lim((W / H - .6) / .6), f = Math.min(1.45 * W, .95 * H), e0 = Math.min(W * .27, H * mez(.175, .165, an)), yL = H * mez(.335, .37, an), yHo = H * mez(.665, .69, an), D0 = 13; // an: 0 celular, 1 computador
  const u = t - M.golpe, va = suave(tr(t, M.vuelo[0] + .02, M.vuelo[1])), k = suave(tr(t, M.vuelo[0], M.vuelo[1] - .10)), ido = cam(tr(t, M.vuelo[0] - .08, M.vuelo[1] - .02));
  const llega = sale(tr(t, 0, 1.7)), choque = u > 0 ? Math.exp(-6 * u) * Math.sin(u * 46) : 0;
  // cámara: arranca a ras de calle, sube y se queda empujando despacio; al final la ciudad se va hacia abajo
  const E = [mez(-.42, 0, llega) + .10 * Math.sin(t * .9), mez(.55, 2.6, llega) + 5 * ido, mez(16.4, D0 + .25, llega) - .16 * t - .70 * suave(tr(t, 1.0, 2.2)) + (u > 0 ? .38 * (1 - Math.exp(-7 * u)) : 0)], hb = mez(mez(H * mez(.735, .60, an), yHo, llega), 1.75 * H, ido);
  const alto = 2.6 + (yHo - yL) * D0 / f, em = e0 * D0 / f, px = f / E[2], ho = hb + choque * H * .0045 + (yHo - yL) * (D0 / E[2] - 1) * suave(tr(t, .9, 1.4)) * (1 - ido); // al empujar, la cámara mira un poco más arriba: la L no se sale
  const c = { E, giro: mez(.05, 0, llega), f, cx: W / 2 + choque * W * .003, hy: H - ho };
  // la L y la moneda flotan sobre la plaza (0, alto, 0); de ahí salen su sitio y su tamaño en pantalla
  const x0 = c.cx - E[0] * px, y0 = c.hy + (alto - E[1] + 5 * ido) * px + (1.75 * H - yHo) * ido, plaza = [x0, c.hy - E[1] * px];
  const reposo = { x: x0, y: H - yL + (y0 - (H - yL)) * (1 - ido), p: em * px }, cx = mez(reposo.x, d.x, va), cy = mez(reposo.y, H - d.y, va), p = mez(reposo.p, d.r / DISCO, va) * (1 - .035 * Math.sin(tr(t, 3.18, M.vuelo[0] + .12) * Math.PI) + .05 * Math.sin(Math.PI * tr(t, 3.78, M.vuelo[1])));

  // la L: hilo de neón que se dibuja, se infla y al final se cierra en anillo
  const hecha = 1 - (1 - tr(t, M.traza[0] + .05, M.traza[1])) ** 2.2, in_ = tr(t, ...M.infla), golpe = u > 0 ? Math.exp(-8.5 * u) * Math.sin(27 * u) : 0, mira = suave(tr(t, 1.3, 1.72)) * (1 - suave(tr(t, 1.9, 2.26))), flota = tr(t, 1.7, 2.1) * (1 - va);
  const gr = mez(mez(.026, LOGO.gr, in_ ? rebota(in_) : 0) * (1 + .05 * golpe), HILO - .5 / p, 1 - (1 - suave(tr(t, M.vuelo[0] - .14, M.vuelo[1] - .16))) ** 1.8), neon = 1 - suave(tr(t, M.infla[0] + .02, M.infla[1] - .06));
  const gira = sale(tr(t, .82, 1.75)), fin = suave(tr(t, 3.72, 4.03));
  const l = {
    cx, cy, p, sl: 1, sc: LOGO.sc, gr, neon: Math.max(neon, .85 * Math.sin(Math.PI * tr(t, 3.45, 4.05)) * .5), ver: t > .865 ? 1 : 0, verm: tr(t, M.lanza, M.lanza + .025), luzc: 0, bri: 0, aro: mez(ARO, .486, fin), esm: t > M.vuelo[0] - .1 ? 1 : 0, fin,
    rl: [mez(LOGO.rl[0] - .13 * mira + golpe * .12 + flota * .012 * Math.sin(t * 2.1), 0, va), mez(mez(-.55, LOGO.rl[1], gira) + .24 * mira + flota * .035 * Math.sin(t * 1.5), 0, va), mez(golpe * -.075 - .045 * mira, 0, va)],
    tl: [0, mez(-.17 * golpe - .05 * Math.sin(Math.PI * tr(t, 1.95, 2.3)) - .10 * Math.sin(tr(t, 3.16, 3.42) * Math.PI) ** 2 + flota * .018 * Math.sin(t * 2.4), 0, va), 0], arcos: logArcos(k, mez(TOCA, 1, hecha), ANILLO, Math.PI * .34, TOCA * (1 - lim(hecha * 2.6))), // el rayo toca el pie y la luz corre a los dos lados
  };
  // la moneda: sale de la plaza, da la vuelta arriba, cae con la misma gravedad con que rebota
  const tope = Math.min(1.42, (yL / (e0 * 1.06) - .18) / 1.138 - .53 - LOGO.tc[1]), G = 2 * tope / (M.golpe - M.cima) ** 2, piso = (plaza[1] - cy) / p; // sube lo que quepa en la pantalla
  let y, x = LOGO.tc[0], z = 0, rx = LOGO.rc[0], ry = LOGO.rc[1], rz = 0, sc = LOGO.sc;
  if (u < 0) { const s = tr(t, M.lanza, M.golpe), a = Math.sin(Math.PI * s); y = LOGO.tc[1] + tope - (t < M.cima ? (LOGO.tc[1] + tope - piso) * lim((M.cima - t) / (M.cima - M.lanza)) ** 2 : G / 2 * (t - M.cima) ** 2); x = mez(0, x, suave(lim(s * 2.6))) + .52 * a; z = .85 * a; const fi = (M.golpe - t) / (M.golpe - M.cima); rx -= Math.PI * fi - .275 * Math.sin(2 * Math.PI * fi); ry += .10 * a; sc *= mez(.16, 1, sale(tr(t, M.lanza, 1.45))); }
  else { y = LOGO.tc[1]; let a = M.golpe; for (const b of M.botes) { const T = b - a, s = tr(t, a, b); y += G * T * T / 8 * 4 * s * (1 - s); x += .055 * 4 * s * (1 - s) * T / .3; a = b; }
    y += l.tl[1] * .9; rx += .20 * Math.exp(-5 * u) * Math.sin(17 * u); ry += .42 * Math.exp(-3.6 * u) * Math.sin(10.5 * u); rz = -.10 * Math.exp(-5 * u) * Math.sin(13 * u); }
  const vo = suave(tr(t, M.vuelo[0] + .02, M.vuelo[1] - .03));
  const salto = Math.sin(Math.PI * tr(t, M.vuelo[0], M.vuelo[0] + .45)); l.tc = [mez(x, 0, va) - .06 * salto, mez(y, 0, va) + .10 * salto, z]; l.rc = [mez(rx, 0, va), mez(ry, Math.PI, vo), rz * (1 - va)]; l.sc = sc;

  const luz = sale(tr(u, 0, .95)), dest = u >= 0 ? Math.exp(-u * 6.5) : 0, cima = Math.exp(-(((t - M.cima) / .13) ** 2));
  l.luzc = luz * (1 - va); l.bri = 1.1 * (u >= 0 ? Math.exp(-u * 4.5) : 0) + .30 * cima + (t > M.lanza ? .75 * Math.exp(-(t - M.lanza) * 5) : 0) + .30 * Math.sin(Math.PI * tr(t, 3.4, 4.05));
  // destellos: la punta que dibuja, la plaza, el haz, el golpe y el brillo que recorre el logo
  const R = logRot(...l.rl), sitio = (a, b, q, r = R, o = l.tl, e = 1) => { const w = [0, 1, 2].map((i) => r[i * 3] * a * e + r[i * 3 + 1] * b * e + r[i * 3 + 2] * q * e + o[i]), z7 = 7 / (7 - w[2]); return [cx + w[0] * p * z7, cy + w[1] * p * z7]; };
  const detras = [], delante = [], traza = tr(t, M.traza[0], M.traza[1] + .1);
  const nace = tr(t, .855, .90), brota = t > M.lanza ? Math.exp(-(t - M.lanza) * 6.5) : 0, sube = tr(t, .80, .95), haz = Math.sin(Math.PI * tr(t, .80, 1.55)) ** .7;
  if (haz > 0 && t < 1.55) { const alt = (sitio(0, -.56, 0)[1] - plaza[1]) / 2 * mez(.08, 1, sale(sube)); detras.push([...plaza, alt, haz * .85, .80, .62, 1, 2], [plaza[0], plaza[1], e0 * .9, haz * .75, 1, .72, .62, 1]); }
  if (traza > 0 && hecha < .4) delante.push([...sitio(...l.arcos.otra, 0), e0 * .34, .8 * nace * (1 - lim(hecha * 2.6)), 1, .80, .92, 0]);
  if (traza > 0 && t < M.traza[1] + .12 && l.arcos.punta) delante.push([...sitio(...l.arcos.punta, 0), e0 * .62, 1.1 * nace * (1 - tr(t, M.traza[1], M.traza[1] + .12)), 1, .88, .92, 0]);
  if (brota > .02) { detras.push([plaza[0], plaza[1], e0 * 1.35, .55 * brota, 1, .74, .46, 1]); delante.push([cx + l.tc[0] * p, cy + l.tc[1] * p, e0 * .55, .8 * brota, 1, .84, .62, 0]); }
  if (cima > .02) delante.push([cx + (l.tc[0] - .30) * p * 7 / (7 - z), cy + (l.tc[1] + .34) * p * 7 / (7 - z), e0 * .95 * cima, .55 * cima, 1, .90, .74, 0]);
  if (u >= 0 && u < .4) delante.push([...sitio(.33, -.27, .25), e0 * 2.1 * (1 - .5 * tr(u, 0, .4)), 1.25 * Math.exp(-u * 9), 1, .82, .60, 0]);
  const b1 = Math.sin(Math.PI * tr(t, M.brillo - .12, M.brillo + .24)), b2 = Math.sin(Math.PI * tr(t, M.brillo + .02, M.brillo + .40));
  if (b1 > 0) delante.push([...sitio(-.60, .98, .22), e0 * .85 * b1, 1.0 * b1, 1, .96, 1, 0]); if (b2 > 0) delante.push([cx + (l.tc[0] - .27) * p, cy + (l.tc[1] + .40) * p, e0 * .75 * b2, 1.0 * b2, 1, .92, .78, 0]);
  // el nombre: cada letra se dibuja con luz, se infla y al final vuela al encabezado
  const p5 = [], lugar = new Float32Array(20), estilo = new Float32Array(20), s0 = e0 * .62 / 101, nx = c.cx, ny = H - yL - 1.55 * e0;
  for (let i = 0; i < 5; i++) {
    const ti = M.letras + i * M.paso, sa = tr(t, ti - .03, ti + .23), po = rebota(sa), ki = suave(tr(t, 3.30 + i * .006, 3.90 + i * .006)), dn = d.nombre, s1 = dn ? dn.alto / 101 : s0, s = mez(s0 * mez(.72, 1, po), s1, ki);
    p5.push(sale(tr(t, ti - .03, ti + .13)));
    lugar.set([mez(nx, dn ? dn.x : nx, ki) + (NOM_X[i] - NOM_CENTRO) * s - Math.sin(Math.PI * ki) * W * mez(.16, .06, an), mez(ny - 15 * s0 * (1 - po) + .8 * s0 * Math.sin(t * 2 + i * .7) * lim((t - ti - .3) * 3) * (1 - ki), dn ? H - dn.y : ny, ki), s, t > ti - .03 ? (dn ? 1 : 1 - ki) : 0], i * 4);
    estilo.set([mez(1.9, i === 4 ? 8.6 : 9.4, rebota(tr(t, ti + .05, ti + .27))), 1 - suave(tr(t, ti + .08, ti + .28)), mez(-90, 460, tr(t, M.brillo, M.brillo + .5)) - NOM_X[i], suave(tr(t, 3.72 + i * .025, 3.95 + i * .025))], i * 4);
  }
  return {
    nombre: t > M.letras - .03 ? { p: p5, lugar, estilo } : null,
    t, cam: c, onda: t < M.golpe ? -9 : u, luz, pulso: mez(15.2, 14.9, an) * (1 - tr(t, ...M.pulso) ** .92), fpul: Math.min(1, t * 5 + .35) * (1 - tr(t, .86, 1.05)), faro: (hecha * neon * 1.5 + in_ * .85) * (1 - ido), farol: [0, alto, 1.2], dest, fondo: 1 - suave(tr(t, 3.46, 3.74)),
    rizo: u > 0 ? Math.exp(-u * 3) * lim(u * 20) : 0, radio: .015 + Math.max(u, 0) * .55, gol: sitio(.33, -.27, .25), halo: [cx, cy, e0 * 2.4, (.30 * hecha + .22 * in_ + .5 * dest) * (1 - ido)], logo: l, caja: [cx - 2.4 * p, t < 1.5 ? plaza[1] - 1.7 * p : cy - 2.6 * p, cx + 2.4 * p, cy + 3.5 * p], detras, delante, chispas: u, origen: [.34, -.25, .22],
  };
}

const NIVEL = [[1, 4, true], [.8, 2, true], [.64, 0, true], [.5, 0, false]]; // calidad: tamaño, suavizado y reflejos
/** Arma la escena dentro de `caja`. `pintar(t)` dibuja un instante exacto; devuelve null si el equipo no puede con 3D. */
export function montar(caja, { destino, conservar = false }) {
  const lienzo = document.createElement('canvas'), escena = crearEscena(lienzo, { conservar }); if (!escena) return null;
  caja.prepend(lienzo); let nivel = 0, lujo = 1, W, H, q, d;
  const mira = () => { const o = destino(), n = o?.nombre; if (o) d = { x: o.x * q, y: o.y * q, r: o.r * q, nombre: n && { x: n.x * q, y: n.y * q, alto: n.alto * q } }; return !!o; };
  const medir = () => { const w = innerWidth, h = innerHeight, [e, m] = NIVEL[nivel]; q = Math.min(devicePixelRatio || 1, Math.sqrt((w < 900 ? 1e6 : 1.5e6) * lujo / (w * h))) * e; W = Math.round(w * q); H = Math.round(h * q); lienzo.style.width = w + 'px'; lienzo.style.height = h + 'px'; escena.medir(W, H, m); d ??= { x: W / 2, y: H * .37, r: W * .2 }; mira(); };
  const pintar = (t) => escena.dibujar({ ...instante(t, W, H, d), reflejo: NIVEL[nivel][2] });
  return {
    lienzo, escena, medir, mira, pintar, get nivel() { return nivel; }, get puntos() { return W + 'x' + H; },
    baja() { if (nivel < 3) { nivel++; medir(); } },
    /** Mide lo que tarda el cuadro más pesado y escoge la calidad. Devuelve los milisegundos. */
    ajusta() {
      const tarda = () => { const a = performance.now(); pintar(M.golpe + .25); escena.termina(); return performance.now() - a; };
      nivel = 3; medir(); tarda(); let ms = Math.min(tarda(), tarda()); // empieza por lo más liviano: un equipo lento no espera de más
      nivel = ms < 4.5 ? 0 : ms < 7 ? 1 : ms < 11 ? 2 : 3;
      if (nivel < 3) { medir(); tarda(); ms = Math.min(tarda(), tarda()); }
      while (ms > 17 && nivel < 3) { nivel++; medir(); tarda(); ms = Math.min(tarda(), tarda()); }
      if (!nivel && ms < 6) { lujo = Math.min(2.2, 11 / ms); medir(); tarda(); } // equipo sobrado: más nitidez
      return ms;
    },
    cerrar() { lienzo.remove(); escena.soltar(); },
  };
}

/**
 * Corre la entrada dentro de `caja` y al terminar la quita. Pase lo que pase, siempre llama a `alAterrizar`: la app nunca queda tapada.
 * destino(): dónde están el reloj y el nombre en Inicio, o null si no hay reloj: entonces no vuela, se funde · alVolar(): ya pueden entrar encabezado y tarjetas
 * appLista(): la app ya se pintó debajo · alFallar(): este equipo no puede con la animación · corta: solo el final · calma: milisegundos seguidos sin tirones que espera, ya con todo listo, para empezar.
 */
export function entrada(caja, { destino, appLista = () => true, alVolar = () => { }, alAterrizar = () => { }, alFallar = () => { }, corta = false, calma = 200 }) {
  if (corta) caja.classList.add('ap--corta');
  const quita = [], reloj = crearReloj(corta ? 3 : 0, (t) => son?.desde(t)); let V = M.vuelo[1], cola = .28, vivo = true, m = null, son = null, rf = 0, corre = false, volo = false, cayo = false, suma = 0, van = 0, menor = 1e3, dedo = 0, toco = 0, red = setTimeout(() => cerrar(true), 7000);
  const falla = () => { try { alFallar(); } finally { cerrar(true); } };
  const oye = (o, e, f, c) => { o.addEventListener(e, f, c); quita.push(() => o.removeEventListener(e, f, c)); };
  const vuela = () => { if (!volo) { volo = true; alVolar(); } }, aterriza = () => { if (!cayo) { cayo = true; vuela(); alAterrizar(); } };
  function cerrar(mudo) {
    if (!vivo) return; vivo = false; clearTimeout(red); cancelAnimationFrame(rf); quita.forEach((f) => f());
    try { aterriza(); } finally { try { m?.cerrar(); } catch { } caja.remove(); if (son) mudo ? son.callar() : setTimeout(() => son.callar(), 2200); }
  }
  const cuida = (f) => (...a) => { if (!vivo) return; try { f(...a); } catch (e) { console.warn('Entrada:', e.message); falla(); } };
  const saltar = cuida(() => { // no corta en seco: funde lo que se ve con el logo ya completo y de ahí aterriza. Pasarlo todo en cámara rápida parpadeaba demasiado
    if (!corre || performance.now() - toco < 600) return; // en oscuro no hay qué saltar, y quien toca dos veces para empezar no quiere saltársela
    if (!reloj.anda) { requestAnimationFrame(saltar); return; } const { t, vel } = reloj; if (vel > 1 || t > V - .45) return;
    if (t < 3.15) { const f = document.createElement('canvas'), o = m.lienzo; f.width = o.width; f.height = o.height; f.style.cssText = o.style.cssText; m.pintar(t); f.getContext('2d').drawImage(o, 0, 0); o.after(f); f.animate([{ opacity: 1 }, { opacity: 0 }], 220).onfinish = () => f.remove(); }
    reloj.salta(3.15, performance.now()); caja.classList.add('ap--salta'); son?.saltar((V - reloj.t) / reloj.vel); });
  const cuadro = cuida((ts) => {
    if (!reloj.anda) caja.classList.add('ap--corre');
    const dt = reloj.tic(ts); if (reloj.t > LISTO && !cayo && !appLista()) reloj.frena(LISTO); // la app todavía carga: el logo la espera completo
    const { t, vel } = reloj;
    if (t >= 3.2 && t < V && !m.mira()) { V = t; cola = .45; caja.classList.add('ap--funde'); } // el reloj se puede mover y la moneda lo sigue; si no hay reloj, termina aquí y se funde
    if (t >= 3.4) caja.classList.add('ap--abre'); // el dibujo empieza a transparentarse: antes de esto el fondo oscuro sigue puesto, o la app se asoma mientras aparece la ciudad
    if (t >= 3.60) vuela(); if (t >= V && !cayo) { caja.classList.add('ap--se-va'); aterriza(); } // la cubierta se vuelve invisible pero ataja toques un instante más
    if (t >= V + cola * vel && (ts - dedo > 400 || t > V + 1.5 * vel)) return cerrar(); // si siguen tocando, espera a que suelten: que nadie oprima «Ya pagué» sin querer
    m.pintar(Math.min(t, V));
    suma += dt; if (dt > 1) menor = Math.min(menor, dt); if (++van === 14) { const r = suma / van; if (r > 45 || (r > 27 && r > 1.4 * menor)) m.baja(); suma = van = 0; menor = 1e3; } // si el equipo va corto, baja la calidad; si va parejo a 30 es que ahorra batería
    rf = requestAnimationFrame(cuadro);
  });
  const arranca = () => { corre = true; clearTimeout(red); red = setTimeout(() => cerrar(true), 9000); rf = requestAnimationFrame(cuadro); };
  let cero = 0, visto = 0, tiron = 0, medida = false, puesta = false;
  const nace = performance.now(), pide = caja.querySelector('.ap__toca'), empieza = () => { if (!corre) { toco = performance.now(); son?.activar(); } };
  const lista = cuida((ts) => { // espera en oscuro a que esté todo: el dibujo preparado, la app pintada debajo y el aparato tranquilo. Así sale desde el primer instante y sin tirones
    const ya = m.escena.listo(), ahora = performance.now(); cero ||= ahora; const hay = ahora < cero + (corta ? 1200 : 5000); if (ts - visto > 50) tiron = ts; visto = ts;
    const mudo = !!son && esperaToque(son.suena, ahora, nace, toco); pide?.toggleAttribute('hidden', !mudo || toco > 0 || ahora < nace + 400); // 400: donde sí la dejan, tarda un instante en prender
    if (!ya && !hay) return falla();
    if (ya && !medida && (appLista() || !hay)) {
      medida = true; m.escena.revisa(); const ms = m.ajusta(); caja.dataset.ms = ms.toFixed(1); caja.dataset.nivel = m.nivel; if (ms > 40) return falla(); // equipo sin fuerza para 3D: directo a la app
      for (const x of [0, 1.1, 1.5, 2.25, 3, 3.6]) m.pintar(x); m.escena.termina(); // lo que se dibuja por primera vez tarda más: que no sea a la vista
    } else if (medida && (!hay || ts - tiron > calma)) { if (!puesta) { puesta = true; m.pintar(reloj.t); caja.classList.add('ap--lista'); } if (!mudo) return arranca(); } // el toque se pide con el primer cuadro ya a la vista
    rf = requestAnimationFrame(lista);
  });
  for (const n of ['pointerup', 'pointercancel']) oye(window, n, () => { dedo = performance.now(); });
  oye(caja, 'pointerdown', (e) => { dedo = Infinity; if (!corre) return; e.preventDefault(); son?.activar(); saltar(); }); oye(caja, 'click', empieza);
  oye(window, 'pointerdown', (e) => { if (!caja.contains(e.target)) cerrar(true); }, true); // la barra de abajo queda por encima: tocarla abre esa sección de una vez
  oye(window, 'keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey || /^(Tab|Shift|F\d+)$/.test(e.key)) return; e.preventDefault(); empieza(); saltar(); });
  oye(window, 'resize', cuida(() => m?.medir())); oye(document, 'visibilitychange', () => { if (document.hidden && corre) cerrar(true); });
  cuida(() => { if (!corta) { son = crearSonido(); son?.activar(); } m = montar(caja, { destino }); if (!m) return falla(); oye(m.lienzo, 'webglcontextlost', () => cerrar(true)); rf = requestAnimationFrame(lista); })();
  return { saltar, cerrar };
}
