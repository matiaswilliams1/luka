// Módulo «Mis deudas» (pieza D): lo que yo debo.
import { registrarModulo } from './registro.js';
import * as store from '../data/store.js';
import { toast } from '../ui/ui.js';
import {
  fechasDeudas, aportePatrimonio, transaccionesDeudas, alertasDeudas, estadoDeuda,
} from '../core/deudas.js';
import { abrirFormDeuda, abrirPagarDeuda, pagueRapido, pintarBloqueDeudas, alAccionBloqueDeudas } from '../screens/deudas.js';

registrarModulo({
  id: 'deudas',
  nombre: 'Mis deudas',
  emoji: '🧾',
  descripcion: 'Lo que tú debes: cuotas, saldo y cuál conviene pagar primero',
  orden: 50,
  activoCon: ['compraventa'], // la deuda con un proveedor sale en Hoy y Agenda aunque no se haya prendido Deudas
  pestana: { id: 'deudas', texto: 'Deudas', icono: 'deudas', ruta: 'deudas' },
  registrar: [
    { clave: 'pago-deuda', emoji: '🧾', texto: 'Pago de deuda', abrir: () => abrirPagarDeuda() },
    { clave: 'nueva-deuda', emoji: '➕', texto: 'Nueva deuda', abrir: () => abrirFormDeuda() },
  ],
  bloques: [{ id: 'plan-deudas', orden: 20, pintar: (ctx) => pintarBloqueDeudas(ctx, 'plan-deudas'), alAccion: alAccionBloqueDeudas }],
  fechas: (datos, { desde, hasta, hoy }) => fechasDeudas(datos, { desde, hasta, hoy }),
  ejecutar: async (clave, item) => {
    if (clave === 'pague') await pagueRapido(item.extra.deudaId, item.monto);
    else if (clave === 'deshacer' && item.extra?.pagoId) {
      await store.borrar('pagosDeuda', item.extra.pagoId);
      toast('Pago deshecho', { tipo: 'info' });
    }
  },
  editar: {
    deudas: (id) => abrirFormDeuda({ id }),
    pagosDeuda: (id) => abrirPagarDeuda(null, { pagoId: id }),
  },
  patrimonio: (datos, hoy) => aportePatrimonio(datos, hoy),
  transacciones: (datos, desde, hasta) => transaccionesDeudas(datos, desde, hasta),
  consejos: (datos, hoy) => alertasDeudas(datos, hoy),
  logros: [{
    id: 'deuda-saldada', emoji: '🕊️', nombre: 'Deuda saldada', descripcion: 'Termina de pagar una deuda por completo',
    cumple: (datos, hoy) => (datos.deudas || []).some((d) => !d.deleted && d.totalPagar > 0 && estadoDeuda(d, datos.pagosDeuda || [], hoy).estado === 'pagada'),
  }],
});
