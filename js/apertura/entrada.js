// Animación de entrada: tres puertas de bóveda se corren una tras otra y detrás avanza el nombre.
import { M, crearReloj } from './tiempos.js';
import { crearSonido } from './sonido.js';
import { nomSvg } from './nombre.js';

const lim = (x) => Math.max(0, Math.min(1, x)), tr = (t, a, b) => lim((t - a) / (b - a)), suave = (x) => x * x * (3 - 2 * x);

/** Todo lo que se ve en el segundo t. */
export function instante(t) {
  const sale = suave(tr(t, ...M.vuelo));
  return {
    puertas: M.puertas.map((ini, i) => ({ rueda: 120 * suave(tr(t, ini, ini + M.cerrojo)), x: (i % 2 ? 1 : -1) * 108 * suave(tr(t, ini + M.cerrojo, ini + M.cerrojo + M.corre)) })),
    marca: { escala: .7 + .3 * suave(tr(t, .5, M.vuelo[0])) + .25 * sale, luz: suave(tr(t, M.marca, M.marca + .7)) },
    cubre: 1 - sale,
  };
}

/** Arma las puertas dentro de `caja` y devuelve cómo pintar un instante. */
export function montar(caja) {
  const escena = document.createElement('div'); escena.className = 'ap__escena';
  escena.innerHTML = `<div class="ap__marca"><div>${nomSvg()}</div><i></i></div>${M.puertas.map((_, i) => `<div class="ap__puerta ap__puerta--${i % 2 ? 'der' : 'izq'}" style="z-index:${M.puertas.length - i}"><b></b></div>`).join('')}`;
  caja.prepend(escena);
  const marca = escena.firstElementChild, luz = marca.lastElementChild, puertas = [...escena.querySelectorAll('.ap__puerta')];
  return {
    pintar(t) {
      const v = instante(t);
      v.puertas.forEach((p, i) => { puertas[i].style.transform = `translateX(${p.x}%)`; puertas[i].firstElementChild.style.transform = `rotate(${p.rueda}deg)`; });
      marca.style.transform = `scale(${v.marca.escala})`; luz.style.transform = `scaleX(${v.marca.luz})`;
      escena.style.opacity = v.cubre;
    },
    cerrar() { escena.remove(); },
  };
}

/**
 * Corre la entrada dentro de `caja` y al terminar la quita. Pase lo que pase, siempre llama a `alAterrizar`: la app nunca queda tapada.
 * alVolar(): ya pueden entrar encabezado y tarjetas · appLista(): la app ya se pintó debajo · alFallar(): este equipo no puede con la animación
 * calma: milisegundos que espera, ya con la app pintada, para empezar desde el primer instante.
 */
export function entrada(caja, { appLista = () => true, alVolar = () => { }, alAterrizar = () => { }, alFallar = () => { }, calma = 200 }) {
  const quita = [], reloj = crearReloj((t) => son?.desde(t)), [V0, V1] = M.vuelo, LISTO = M.marca + .7, COLA = .28;
  let vivo = true, m = null, son = null, rf = 0, volo = false, cayo = false, dedo = 0, listaDesde = 0, red = setTimeout(() => cerrar(true), 9000);
  const quieta = matchMedia('(prefers-reduced-motion: reduce)').matches; // a quien se marea le sale el nombre quieto y con la misma música
  const oye = (o, e, f, c) => { o.addEventListener(e, f, c); quita.push(() => o.removeEventListener(e, f, c)); };
  const vuela = () => { if (!volo) { volo = true; alVolar(); } }, aterriza = () => { if (!cayo) { cayo = true; vuela(); alAterrizar(); } };
  function cerrar(mudo) {
    if (!vivo) return; vivo = false; clearTimeout(red); cancelAnimationFrame(rf); quita.forEach((f) => f());
    try { aterriza(); } finally { m?.cerrar(); caja.remove(); if (son) mudo ? son.callar() : setTimeout(() => son.callar(), 2200); }
  }
  const cuida = (f) => (...a) => { if (!vivo) return; try { f(...a); } catch (e) { console.warn('Entrada:', e.message); try { alFallar(); } finally { cerrar(true); } } };
  const cuadro = cuida((ts) => {
    reloj.tic(ts); if (reloj.t > LISTO && !cayo && !appLista()) reloj.frena(LISTO); // la app todavía carga: el nombre la espera
    const { t } = reloj;
    if (quieta) m.pintar(t < V0 ? LISTO : t); else m.pintar(Math.min(t, V1));
    if (t >= V0) caja.classList.add('ap--abre');
    if (t >= V0 + .3) vuela(); if (t >= V1 && !cayo) { caja.classList.add('ap--se-va'); aterriza(); } // la cubierta se vuelve invisible pero ataja toques un instante más
    if (t >= V1 + COLA && (ts - dedo > 400 || t > V1 + 1.5)) return cerrar(); // si siguen tocando, espera a que suelten: que nadie oprima «Ya pagué» sin querer
    rf = requestAnimationFrame(cuadro);
  });
  const lista = cuida((ts) => { // espera en oscuro a que la app esté pintada debajo: así sale desde el primer instante
    listaDesde ||= ts;
    if (appLista() ? ts - listaDesde < calma : ts - listaDesde < 4000) { rf = requestAnimationFrame(lista); return; }
    caja.classList.add('ap--lista'); rf = requestAnimationFrame(cuadro);
  });
  for (const n of ['pointerup', 'pointercancel']) oye(window, n, () => { dedo = performance.now(); });
  oye(caja, 'pointerdown', (e) => { dedo = Infinity; e.preventDefault(); }); oye(caja, 'click', () => son?.activar()); // donde el navegador no deja sonar sin un toque, el sonido se suma al tocar
  oye(window, 'pointerdown', (e) => { if (!caja.contains(e.target)) cerrar(true); }, true); // la barra de abajo queda por encima: tocarla abre esa sección de una vez
  oye(window, 'keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey || /^(Tab|Shift|F\d+)$/.test(e.key)) return; e.preventDefault(); son?.activar(); });
  oye(document, 'visibilitychange', () => { if (document.hidden && reloj.anda) cerrar(true); });
  cuida(() => { son = crearSonido(); son?.activar(); m = montar(caja); m.pintar(0); rf = requestAnimationFrame(lista); })();
}
