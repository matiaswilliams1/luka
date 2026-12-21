// Módulo Servicios: catálogo, servicios prestados (cobrados o por cobrar) y servicios mensuales por cliente.
import { registrarModulo } from './registro.js';
import { aportePatrimonio, transaccionesServicios, fechasServicios, porCobrar } from '../core/servicios.js';
import { abrirServicioPrestado, abrirCobroServicio, accionIguala } from '../screens/servicios.js';
import { cuentaPorDefecto } from '../screens/inventario.js';
import { formatoPesos } from '../core/dinero.js';

registrarModulo({
  id: 'servicios',
  nombre: 'Servicios',
  emoji: '💼',
  descripcion: 'Cobra lo que haces (asesorías, consultas, trabajos) y lleva lo que te deben',
  orden: 30,
  usaClientes: true,
  pestana: { id: 'servicios', texto: 'Servicios', icono: 'servicios', ruta: 'servicios' },
  registrar: [{ clave: 'servicio', emoji: '💼', texto: 'Servicio prestado', abrir: () => abrirServicioPrestado() }],
  fechas: (datos, { desde, hasta, hoy }) => fechasServicios(datos, { desde, hasta, hoy, cuentaId: cuentaPorDefecto(datos) }),
  ejecutar: async (clave, item) => {
    if (clave === 'cobrado') await abrirCobroServicio(item.extra.id);
    else if (['recibido', 'por-cobrar', 'omitir'].includes(clave)) await accionIguala(clave, item.extra.recurrenteId, item.fecha);
  },
  patrimonio: (datos, hoy) => aportePatrimonio(datos, hoy),
  transacciones: (datos, desde, hasta) => transaccionesServicios(datos, desde, hasta),
  consejos: (datos, hoy) => {
    const pc = porCobrar(datos, hoy);
    if (!(pc.vencido > 0)) return [];
    return [{ id: 'servicios-vencidos', tono: 'alerta', emoji: '💼', texto: `Tienes ${formatoPesos(pc.vencido)} en servicios por cobrar que ya vencieron`, ruta: 'servicios', prioridad: 2 }];
  },
  logros: [{
    id: 'primer-servicio', emoji: '💼', nombre: 'Primer servicio', descripcion: 'Registra tu primer servicio prestado',
    cumple: (datos) => (datos.serviciosPrestados || []).some((s) => !s.deleted),
  }],
  editar: { serviciosPrestados: (id) => abrirServicioPrestado({ id }) },
});
