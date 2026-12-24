// Módulo Comisiones: lo que gano por referir o intermediar, y cobrarlo con un toque.
import { registrarModulo } from './registro.js';
import { aportePatrimonio, transaccionesComisiones, fechasComisiones, porCobrar } from '../core/comisiones.js';
import { abrirFormComision, cobrarUna } from '../screens/comisiones.js';
import { formatoPesos } from '../core/dinero.js';

registrarModulo({
  id: 'comisiones',
  nombre: 'Comisiones',
  emoji: '🤑',
  descripcion: 'Anota lo que ganas por referir o intermediar y marca cuando te paguen',
  orden: 40,
  usaClientes: true,
  pestana: { id: 'comisiones', texto: 'Comisiones', icono: 'negocio', ruta: 'comisiones' },
  registrar: [{ clave: 'comision', emoji: '🤑', texto: 'Nueva comisión', abrir: () => abrirFormComision() }],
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
  editar: { comisiones: (id) => abrirFormComision({ id }) },
});
