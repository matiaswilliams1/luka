// Une la animación de entrada con la app: dónde aterriza, qué recuerda este aparato y cómo volver a verla.
import { entrada } from './entrada.js';

const C = window.CUBIERTA, raiz = document.documentElement, $ = (s) => document.querySelector(s);
const molde = $('.ap')?.cloneNode(true);
const donde = (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2, alto: r.height }; };

/** El reloj y el nombre de Inicio, buscados de nuevo cada vez porque Inicio se repinta. null si en pantalla no hay reloj: la animación termina fundiéndose. */
function destino() {
  const disco = $('.in-disco'), nombre = $('#nombre svg');
  if (!disco) return null;
  const n = nombre && donde(nombre);
  if (!n?.alto) return donde(disco);
  n.y -= new DOMMatrix(getComputedStyle($('#barra')).transform).m42; // el encabezado todavía viene bajando
  return { ...donde(disco), nombre: n };
}

function corre(caja, corta, alFallar) {
  clearTimeout(C.salva); C.salva = 0;
  let fallo = false;
  caja.addEventListener('sonido', (e) => C.guarda('luka.sonido', e.detail ? 'si' : 'no'));
  entrada(caja, {
    destino, corta, primera: !C.lee('luka.apertura.dia'), sonido: C.lee('luka.sonido') !== 'no',
    appLista: () => !!$('#vista > .pantalla > *'),
    alVolar() { raiz.classList.add('vuela'); C.franja(false); },
    alAterrizar() {
      raiz.classList.add('posa'); raiz.classList.remove('cubre', 'vuela', 'corta');
      setTimeout(() => raiz.classList.remove('posa'), 1800);
      if (fallo) return; // no se vio: la próxima vez sale la completa
      C.guarda('luka.apertura.fallas', '');
      if (!corta) C.guarda('luka.apertura.dia', C.hoy);
    },
    alFallar() { fallo = true; alFallar(); },
  });
}

/** Vuelve a mostrar la animación completa (logo de Inicio y Ajustes). */
export function repetir() {
  if (!molde || $('.ap')) return;
  if (location.hash !== '#/inicio') location.hash = '#/inicio';
  scrollTo({ top: 0, behavior: 'instant' });
  const caja = molde.cloneNode(true);
  document.body.prepend(caja);
  C.pon(false);
  corre(caja, false, async () => (await import('../ui/ui.js')).toast('Este aparato no puede mostrar la animación', { tipo: 'error' }));
}

if (C.salva) corre($('.ap'), C.cual === 'corta', C.fallo);
else $('.ap')?.remove();
