// Luka$ — pantalla de entrada: Google o modo local (pieza 4).
import { registrarPantalla } from '../ui/router.js';
import { html, crudo, montar, boton, delegar, toast } from '../ui/ui.js';
import { nomSvg } from '../apertura/nombre.js';
import * as auth from '../data/auth.js';
import { INSTALADA } from '../../config.js';

function entrarYArrancar() {
  // Arranque limpio: la app lee el modo guardado y abre su base de datos.
  history.replaceState(null, '', `${location.pathname}${location.search}#/inicio`);
  location.reload();
}

// También la usa Menú › Mi cuenta, que además se lleva lo anotado sin cuenta (`pasar`; lo pasa app.js al arrancar).
// Llamar solo desde un toque: si no, el navegador bloquea la ventana de Google.
export async function entrarConGoogle(el, { pasar = false } = {}) {
  el.disabled = true;
  try {
    await auth.iniciarSesion();
    if (pasar) localStorage.setItem('luka.pasar', '1'); else localStorage.removeItem('luka.pasar');
    entrarYArrancar();
  } catch (e) {
    el.disabled = false;
    toast('No se pudo entrar con Google. Intenta de nuevo', { tipo: 'error' });
    console.error('Inicio de sesión:', e?.message);
  }
}

registrarPantalla('entrada', {
  titulo: 'Bienvenido',
  vivo: false,
  render(cont) {
    const hayGoogle = auth.disponible();
    montar(cont, html`
      <div class="entrada">
        <div class="entrada__logo" role="img" aria-label="Luka$">
          <img src="./icons/logo.webp" alt="" width="210" height="210">${crudo(nomSvg())}</div>
        <div>
          <p class="entrada__frase">Tus lucas en orden</p>
        </div>

        <div class="pila">
          ${boton('Entrar con Google', { bloque: true, attrs: { 'data-accion': 'google', disabled: !hayGoogle } })}
          ${hayGoogle ? '' : html`<p class="campo__ayuda centro">Entrar con Google aún no está disponible</p>`}
          ${boton('Usar sin cuenta', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'local' } })}
        </div>

        <div class="tarjeta tarjeta--plana pila pila--chica">
          <p class="negrita">Tus datos son tuyos</p>
          <p class="texto-2 pequeno">Con Google se guardan en tu propio Drive y los ves en todos tus aparatos. Sin cuenta, quedan solo en este celular o computador. Nadie más los ve.</p>
          ${hayGoogle ? '' : html`<p class="texto-2 pequeno">Mientras tanto, sin cuenta funciona completo, también sin internet.</p>`}
        </div>

        ${INSTALADA ? '' : html`<p class="texto-3 pequeno">Para instalarla: en iPhone, toca Compartir y luego «Agregar a pantalla de inicio». En Android, abre el menú del navegador y toca «Instalar app».</p>`}
      </div>`);

    return delegar(cont, 'click', '[data-accion]', async (ev, el) => {
      if (el.disabled) return;
      if (el.dataset.accion === 'local') {
        localStorage.setItem('luka.modo', 'local');
        entrarYArrancar();
      } else if (el.dataset.accion === 'google') await entrarConGoogle(el);
    });
  },
});
