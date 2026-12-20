// Módulo «personal» (siempre activo): gastos, ingresos, transferencias y gastos/ingresos fijos.
import { registrarModulo } from './registro.js';
import * as store from '../data/store.js';
import { toast } from '../ui/ui.js';
import { hoy } from '../core/fechas.js';
import { formatoPesos } from '../core/dinero.js';
import { fechasRecurrentes, marcarHecho, omitir } from '../core/recurrentes.js';
import { transaccionesMovimientos } from '../core/capital.js';
import { abrirMovimiento } from '../screens/registrar.js';
import { abrirFormRecurrente } from '../screens/recurrentes.js';

// La cuenta del recurrente si aún existe; si no, efectivo o la primera cuenta activa.
function cuentaPara(rec) {
  const d = store.datos();
  if (rec.cuentaId && d.cuentas.some((c) => c.id === rec.cuentaId && !c.archivada)) return rec.cuentaId;
  return (d.cuentas.find((c) => !c.archivada && c.tipo === 'efectivo') || d.cuentas.find((c) => !c.archivada))?.id || null;
}

async function marcar(rec) {
  const cuentaId = cuentaPara(rec);
  if (!cuentaId) { toast('Primero crea una cuenta para registrarlo', { tipo: 'error' }); return; }
  const { movimiento, cambios } = marcarHecho(rec, { fecha: hoy(), cuentaId });
  const m = await store.crear('movimientos', movimiento);
  await store.actualizar('recurrentes', rec.id, cambios);
  const gasto = rec.tipo === 'gasto';
  toast(`${gasto ? 'Pagado' : 'Recibido'}: ${rec.nombre} ${formatoPesos(movimiento.valor)}`, {
    tipo: 'ok', duracion: 6000,
    accion: { texto: 'Deshacer', alTocar: async () => {
      try {
        await store.borrar('movimientos', m.id);
        await store.actualizar('recurrentes', rec.id, { proximaFecha: rec.proximaFecha });
        toast('Listo, se deshizo');
      } catch (e) { console.error('Deshacer recurrente:', e?.message); toast('No se pudo deshacer', { tipo: 'error' }); }
    } },
  });
  toast('¿Cambió el valor o la cuenta?', { duracion: 6000, accion: { texto: 'Editar', alTocar: () => abrirMovimiento({ id: m.id }) } });
}

registrarModulo({
  id: 'personal', nombre: 'Finanzas personales', emoji: '👛', descripcion: 'Cuentas, gastos, ingresos y gastos fijos.',
  orden: 0, siempre: true, oculto: true,
  enlaces: [
    { texto: 'Gastos e ingresos fijos', emoji: '🔁', ruta: 'recurrentes' },
    { texto: 'Agenda', emoji: '📅', ruta: 'agenda' },
  ],
  registrar: [
    { clave: 'gasto', emoji: '💸', texto: 'Gasto', abrir: () => abrirMovimiento({ tipo: 'gasto' }) },
    { clave: 'ingreso', emoji: '💰', texto: 'Ingreso', abrir: () => abrirMovimiento({ tipo: 'ingreso' }) },
    { clave: 'transferencia', emoji: '🔁', texto: 'Transferencia', abrir: () => abrirMovimiento({ tipo: 'transferencia' }) },
    { clave: 'fijo', emoji: '📆', texto: 'Gasto o ingreso fijo', abrir: () => abrirFormRecurrente() },
  ],
  fechas: (datos, o) => fechasRecurrentes(datos, o),
  async ejecutar(clave, item) {
    const rec = store.obtener('recurrentes', item.extra?.recId);
    if (!rec) return;
    if (clave === 'omitir') { await store.actualizar('recurrentes', rec.id, omitir(rec)); toast('Listo, omitido por esta vez'); }
    else if (clave === 'hecho') await marcar(rec);
  },
  editar: {
    movimientos: (id) => { const m = store.obtener('movimientos', id); return m ? abrirMovimiento({ tipo: m.tipo, id }) : null; },
    recurrentes: (id) => abrirFormRecurrente({ id }),
  },
  transacciones: (datos, desde, hasta) => transaccionesMovimientos(datos, desde, hasta),
});
