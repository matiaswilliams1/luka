// Aviso de saldo insuficiente (E7). true = guardar; false = el usuario quiere cambiar de cuenta.
import * as store from '../data/store.js';
import { saldoCuenta } from '../core/capital.js';
import { formatoPesos } from '../core/dinero.js';
import { confirmar, abrirHoja, html, boton, $ } from './ui.js';

// «anterior»: lo que este mismo registro ya había sacado de la cuenta (al editar).
export async function confirmarSaldo({ cuentaId, valor, anterior = 0 }) {
  const datos = store.datos();
  const cuenta = datos.cuentas.find((c) => c.id === cuentaId);
  if (!cuenta || !(valor > 0)) return true;
  const saldo = saldoCuenta(datos, cuentaId) + (anterior || 0);
  if (saldo - valor >= 0) return true;
  return confirmar({
    titulo: 'No te alcanza',
    mensaje: `En ${cuenta.nombre} tienes ${formatoPesos(saldo)}. Si sigues, quedará en ${formatoPesos(saldo - valor)}.`,
    aceptar: 'Seguir igual',
    cancelar: 'Cambiar de cuenta',
  });
}

// T6: si no alcanza, deja escoger otra cuenta ahí mismo. Devuelve el id elegido, el original o null (cancelar).
export async function elegirCuenta({ cuentaId, valor, anterior = 0 }) {
  const datos = store.datos();
  const cuenta = datos.cuentas.find((c) => c.id === cuentaId);
  if (!cuenta || !(valor > 0)) return cuentaId;
  const saldo = saldoCuenta(datos, cuentaId) + (anterior || 0);
  if (saldo - valor >= 0) return cuentaId;
  const otras = datos.cuentas.filter((c) => !c.archivada && !c.deleted && c.id !== cuentaId)
    .map((c) => ({ c, s: saldoCuenta(datos, c.id) }))
    .sort((a, b) => (b.s >= valor) - (a.s >= valor));
  let resultado = null;
  const { cerrada } = abrirHoja({
    titulo: 'No te alcanza',
    contenido: html`
      <form class="pila" novalidate>
        <p class="texto-2">En ${cuenta.nombre} tienes ${formatoPesos(saldo)}. Si pagas ${formatoPesos(valor)} desde ahí, quedará en ${formatoPesos(saldo - valor)}.</p>
        ${otras.length ? html`<div class="rc-cuentas" role="radiogroup" aria-label="Pagar desde otra cuenta">
          ${otras.map(({ c, s }, i) => html`<label class="rc-cuenta"><input type="radio" name="cuenta" value="${c.id}"${i === 0 && s >= valor ? ' checked' : ''}><span>${c.nombre} · ${formatoPesos(s)}</span></label>`)}
        </div>` : ''}
        <div class="rc-botones">
          ${otras.length ? boton('Pagar desde esta cuenta', { tipo: 'submit', bloque: true }) : ''}
          ${boton(`Seguir igual con ${cuenta.nombre}`, { variante: 'secundario', bloque: true, attrs: { 'data-seguir': true } })}
          ${boton('Cancelar', { variante: 'texto', bloque: true, attrs: { 'data-cerrar': true } })}
        </div>
      </form>`,
    alAbrir: (el, cerrar) => {
      const form = $('form', el);
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const marcada = form.querySelector('input[name="cuenta"]:checked');
        if (!marcada) { $('.rc-cuentas', form)?.classList.add('rc-cuentas--error'); return; }
        resultado = marcada.value; cerrar();
      });
      $('[data-seguir]', form).addEventListener('click', () => { resultado = cuentaId; cerrar(); });
    },
  });
  await cerrada;
  return resultado;
}
