// Une la animación de entrada con la app: dónde aterriza, qué recuerda este aparato y cómo volver a verla.
import { entrada } from './entrada.js';

const C = window.CUBIERTA, raiz = document.documentElement, $ = (s) => document.querySelector(s);
const molde = $('.ap')?.cloneNode(true);
function corre(caja, alFallar, calma) {
  clearTimeout(C.salva); C.salva = 0;
  let fallo = false;
  entrada(caja, {
    calma,
    appLista: () => !!$('#vista > .pantalla > *'),
    alVolar() { raiz.classList.add('vuela'); C.franja(false); },
    alAterrizar() {
      raiz.classList.add('posa'); raiz.classList.remove('cubre', 'vuela');
      setTimeout(() => raiz.classList.remove('posa'), 1800);
      if (!fallo) C.guarda('luka.apertura.fallas', '');
    },
    alFallar() { fallo = true; alFallar(); },
  });
}

/** Vuelve a mostrar la animación (tocando el logo). */
export function repetir() {
  if (!molde || $('.ap')) return;
  if (location.hash !== '#/inicio') location.hash = '#/inicio';
  scrollTo({ top: 0, behavior: 'instant' });
  const caja = molde.cloneNode(true);
  document.body.prepend(caja);
  C.pon();
  corre(caja, async () => (await import('../ui/ui.js')).toast('Este aparato no puede mostrar la animación', { tipo: 'error' }));
}

if (C.salva) corre($('.ap'), C.fallo, 500); // 500: en una app instalada, Android tarda cerca de medio segundo en quitar su ícono y taparía el comienzo
else $('.ap')?.remove();
