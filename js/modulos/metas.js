// Módulo «Metas de ahorro» (pieza M).
import { registrarModulo } from './registro.js';
import * as store from '../data/store.js';
import { abrirMovimiento } from '../screens/registrar.js';
import { abrirAporte, abrirFormMeta, marcarCumplidas } from '../screens/metas.js';

let temporizador = null;

registrarModulo({
  id: 'metas',
  nombre: 'Metas de ahorro',
  emoji: '🎯',
  descripcion: 'Ahorra para algo concreto y mira cuánto te falta cada semana',
  orden: 70,
  pestana: { id: 'metas', texto: 'Metas', icono: 'metas', ruta: 'metas' },
  registrar: [{
    clave: 'aporte-meta', emoji: '🎯', texto: 'Ahorré',
    abrir: () => {
      const activas = (store.datos().metas || []).filter((m) => m.estado === 'activa');
      if (activas.some((m) => !m.cuentaId)) return abrirAporte();
      // La meta atada a una cuenta avanza con su saldo: ahorrar ahí es pasarle plata a esa cuenta.
      return activas.length ? abrirMovimiento({ tipo: 'transferencia', destinoId: activas[0].cuentaId, titulo: `Ahorro: ${activas[0].nombre}` }) : abrirFormMeta();
    },
  }],
  // Marca como cumplida la meta que llega al objetivo, aunque dependa del saldo de una cuenta.
  iniciar: () => {
    store.suscribir(({ col, tipo }) => {
      if (tipo !== 'crear' && tipo !== 'actualizar' && tipo !== 'borrar') return;
      if (col === 'historial' || col === 'actividad') return;
      clearTimeout(temporizador);
      temporizador = setTimeout(() => { marcarCumplidas().catch((e) => console.error('Metas:', e?.message)); }, 1000);
    });
  },
});
