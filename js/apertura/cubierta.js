// Decide si sale la animación de entrada y pone su cubierta antes de que se pinte la app. Va sin import para que corra de primero.
// La cubierta se quita sola pase lo que pase: la app nunca queda tapada.
(() => {
  const raiz = document.documentElement, SEMANA = 7 * 864e5;
  const lee = (k) => { try { return localStorage.getItem(k); } catch { return 'no'; } };
  const guarda = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin permiso para guardar: no pasa nada */ } };
  const hoy = new Date().toDateString(), modo = lee('luka.apertura');
  // Completa la primera vez del día y corta las demás. Quien llega a otra pantalla (por un aviso) entra directo; el equipo que falla dos veces seguidas, descansa una semana.
  const no = modo === 'no' || !window.WebGL2RenderingContext || matchMedia('(prefers-reduced-motion: reduce)').matches
    || !/^(#\/?(inicio|entrada)?)?$/.test(location.hash) || Date.now() - lee('luka.apertura.fallas') < SEMANA
    || !getComputedStyle(raiz).getPropertyValue('--cielo'); // recién actualizada, debajo sigue el diseño viejo: la animación espera al nuevo
  const cual = no ? '' : modo === 'corta' || lee('luka.apertura.dia') === hoy ? 'corta' : 'completa';

  const C = window.CUBIERTA = {
    cual, hoy, lee, guarda, salva: 0,
    /** No alcanzó a salir. La primera vez el aparato apenas está preparando el dibujo y la siguiente ya lo tiene listo: un solo tropiezo no cuenta. */
    fallo() { guarda('luka.apertura.fallas', lee('luka.apertura.fallas') ? Date.now() : 1); },
    /** La franja del reloj del celular va oscura con la animación y violeta con la app. */
    franja(oscura) { document.querySelector('meta[name="theme-color"]').content = oscura ? '#03010F' : '#6322EA'; },
    /** Tapa la app con la animación. */
    pon(corta) {
      C.franja(true); raiz.style.setProperty('--canal', Math.max(0, innerWidth - raiz.getBoundingClientRect().width) + 'px');
      raiz.classList.remove('posa'); raiz.classList.add('cubre'); raiz.classList.toggle('corta', corta);
    },
    quita() {
      C.franja(false);
      clearTimeout(C.salva); C.salva = 0;
      raiz.classList.remove('cubre', 'vuela', 'corta');
      document.querySelectorAll('.ap').forEach((x) => x.remove());
    },
  };
  if (cual) {
    C.pon(cual === 'corta');
    C.salva = setTimeout(C.quita, 2500); // si la animación no alcanza a cargar, se abre la app
  }

  // Un toque que empezó sobre la cubierta no oprime nada de la app, aunque la cubierta ya no esté.
  addEventListener('pointerdown', (ev) => {
    if (!ev.target.closest?.('.ap')) return;
    const frena = (e) => { if (!e.target.closest?.('.ap')) { e.preventDefault(); e.stopImmediatePropagation(); } };
    const fin = () => { removeEventListener('click', frena, true); removeEventListener('pointerdown', fin, true); };
    addEventListener('click', frena, true);
    addEventListener('pointerup', () => setTimeout(fin, 400), { once: true });
    setTimeout(() => addEventListener('pointerdown', fin, true));
    if (C.salva) C.quita();
  }, true);
})();
