// Decide si sale la animación de entrada y pone su cubierta antes de que se pinte la app. Va sin import para que corra de primero.
// La cubierta se quita sola pase lo que pase: la app nunca queda tapada.
(() => {
  const raiz = document.documentElement, DIA = 864e5;
  const lee = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const guarda = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin permiso para guardar: no pasa nada */ } };
  // Sale cada vez que se abre la app, en la pantalla que sea. No es opcional: nadie la apaga ni la salta. Solo entra directo el equipo que no puede mostrarla: si falla dos veces seguidas, descansa un día.
  const sale = window.WebGL2RenderingContext && Date.now() - lee('luka.apertura.fallas') > DIA
    && getComputedStyle(raiz).getPropertyValue('--cielo'); // recién actualizada, debajo sigue el diseño viejo: la animación espera al nuevo

  const C = window.CUBIERTA = {
    guarda, salva: 0,
    /** No alcanzó a salir. La primera vez el aparato apenas está preparando el dibujo y la siguiente ya lo tiene listo: un solo tropiezo no cuenta. */
    fallo() { guarda('luka.apertura.fallas', lee('luka.apertura.fallas') ? Date.now() : 1); },
    /** La franja del reloj del celular va oscura con la animación y violeta con la app. */
    franja(oscura) { document.querySelector('meta[name="theme-color"]').content = oscura ? '#03010F' : '#6322EA'; },
    /** Tapa la app con la animación. */
    pon() {
      C.franja(true); raiz.style.setProperty('--canal', Math.max(0, innerWidth - raiz.getBoundingClientRect().width) + 'px');
      raiz.classList.remove('posa'); raiz.classList.add('cubre');
    },
    quita() {
      C.franja(false);
      clearTimeout(C.salva); C.salva = 0;
      raiz.classList.remove('cubre', 'vuela');
      document.querySelectorAll('.ap').forEach((x) => x.remove());
    },
  };
  if (sale) {
    C.pon();
    C.salva = setTimeout(C.quita, 6000); // si la animación no alcanza a cargar, se abre la app
    addEventListener('error', (e) => { if (C.salva && /apertura/.test(e.target.src)) C.quita(); }, true); // y si no se pudo bajar, de una vez
  }

  // Un toque que empezó sobre la cubierta no oprime nada de la app, aunque la cubierta ya no esté.
  addEventListener('pointerdown', (ev) => {
    if (!ev.target.closest?.('.ap')) return;
    const frena = (e) => { if (!e.target.closest?.('.ap')) { e.preventDefault(); e.stopImmediatePropagation(); } };
    const fin = () => { removeEventListener('click', frena, true); removeEventListener('pointerdown', fin, true); };
    addEventListener('click', frena, true);
    addEventListener('pointerup', () => setTimeout(fin, 400), { once: true });
    setTimeout(() => addEventListener('pointerdown', fin, true));
  }, true);
})();
