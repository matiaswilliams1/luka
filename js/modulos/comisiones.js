// Módulo Comisiones: lo que gano por referir o intermediar, y cobrarlo con un toque.
import { registrarModulo } from './registro.js';
import { aportePatrimonio, transaccionesComisiones, fechasComisiones, porCobrar } from '../core/comisiones.js';
import { abrirFormComision, cobrarUna } from '../screens/comisiones.js';
import { formatoPesos } from '../core/dinero.js';

registrarModulo({
  id: 'comisiones',
  nombre: 'Comisiones',
  emoji: '🤑',
  descripcion: 'Anota lo que ganas por referir o intermediar y cóbralo con un toque',
  orden: 40,
  usaClientes: true,
  enlaces: [{ texto: 'Comisiones', emoji: '🤑', ruta: 'comisiones' }],
  registrar: [{ clave: 'comision', emoji: '🤑', texto: 'Comisión ganada', abrir: () => abrirFormComision() }],
  fechas: (datos, { desde, hasta, hoy }) => fechasComisiones(datos, { desde, hasta, hoy }),
  ejecutar: async (clave, item) => { if (clave === 'cobrada') await cobrarUna(item.extra.id); },
  patrimonio: (datos) => aportePatrimonio(datos),
  transacciones: (datos, desde, hasta) => transaccionesComisiones(datos, desde, hasta),
  consejos: (datos, hoy) => {
    const vencidas = porCobrar(datos).lista.filter((c) => c.fechaVence && c.fechaVence < hoy);
    if (!vencidas.length) return [];
    const total = vencidas.reduce((s, c) => s + c.valor, 0);
    return [{ id: 'comisiones-vencidas', tono: 'alerta', emoji: '🤑', texto: `Tienes ${formatoPesos(total)} en comisiones por cobrar que ya vencieron`, ruta: 'comisiones', prioridad: 2 }];
  },
  logros: [{
    id: 'primera-comision', emoji: '🤑', nombre: 'Primera comisión', descripcion: 'Anota tu primera comisión ganada',
    cumple: (datos) => (datos.comisiones || []).some((c) => !c.deleted),
  }],
  editar: { comisiones: (id) => abrirFormComision({ id }) },
});
