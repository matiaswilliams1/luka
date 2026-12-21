// Aviso de saldo insuficiente (E7). true = guardar; false = el usuario quiere cambiar de cuenta.
import * as store from '../data/store.js';
import { saldoCuenta } from '../core/capital.js';
import { formatoPesos } from '../core/dinero.js';
import { confirmar } from './ui.js';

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
