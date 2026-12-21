// Módulo «prestamos»: envuelve lo de la v1 (cobros de hoy, cartera, intereses). También corre con Compraventa (ventas a crédito).
import { registrarModulo } from './registro.js';
import * as store from '../data/store.js';
import { modulosEfectivos } from '../data/esquema.js';
import { ir } from '../ui/router.js';
import { toast } from '../ui/ui.js';
import { formatoPesos } from '../core/dinero.js';
import { cobrosDeHoy, cuotasQueDebe, estadoPrestamo, cobrosDiariosFuturos, marcaPagoHoy } from '../core/prestamos.js';
import { carteraPorCobrar, interesesCobrados } from '../core/capital.js';
import { abrirCobro } from '../screens/registrar.js';
import { abrirFormPrestamo } from '../screens/prestamo-form.js';
import { pagoRapido, noPago, abrirPagar } from '../screens/prestamo-acciones.js';

// Los préstamos «venta» solo se ven con Compraventa; los demás, solo con Préstamos.
function visible(datos, p) {
  const explicitos = modulosEfectivos(datos.ajustes, datos);
  return p.origen === 'venta' ? explicitos.has('compraventa') : explicitos.has('prestamos');
}

const nombreDe = (datos, p) => datos.clientes.find((c) => c.id === p.clienteId)?.nombre || 'Cliente';

function itemDeCuota(datos, p, est, cuota, { hoy, sugerido, marcaHoy }) {
  const nombre = nombreDe(datos, p);
  const item = {
    clave: `prestamo:${p.id}:${cuota.n}`, modulo: 'prestamos', tipo: 'cobro', fecha: cuota.fecha,
    titulo: `Cobrar: ${nombre}`, detalle: `Cuota ${cuota.n} de ${est.cuotas.length}`, monto: sugerido,
    vencido: (cuota.fecha < hoy || est.cuotasVencidas > 0) && !marcaHoy, diasAtraso: est.diasAtraso, ruta: `prestamo?id=${p.id}`, enCalendario: p.frecuencia !== 'diaria',
    acciones: [], marca: null, extra: { prestamoId: p.id, esVenta: p.origen === 'venta' },
  };
  if (marcaHoy) {
    item.extra.pagoId = marcaHoy.pagoId;
    if (marcaHoy.tipo === 'pago') {
      const m = marcaPagoHoy(p, datos.pagos, hoy);
      item.marca = { texto: m.texto, tono: m.tono, deshacer: 'deshacer' };
      item.detalle = m.debia === 0 ? 'Pago adelantado' : `Cuota ${m.cuotaN ?? cuota.n} de ${p.numCuotas || est.cuotas.length}`;
    } else item.marca = { texto: 'No pagó', tono: 'neutro', deshacer: 'deshacer' };
  } else if (cuota.fecha <= hoy) {
    if (est.cuotasVencidas > 0) { const n = cuotasQueDebe(est); item.detalle = `Debe ${n} cuota${n === 1 ? '' : 's'}`; }
    item.acciones = [
      { clave: 'pago', texto: `Pagó · ${formatoPesos(sugerido)}`, variante: 'primario' },
      { clave: 'nopago', texto: 'No pagó', variante: 'secundario' },
    ];
  }
  return item;
}

function fechas(datos, { desde, hasta, hoy }) {
  const items = [];
  const dentro = (f) => f <= hasta && (desde == null || f >= desde);
  for (const it of cobrosDeHoy(datos, hoy)) {
    const { prestamo: p, est, sugerido, marcaHoy } = it;
    if (!visible(datos, p)) continue;
    const cuota = est.cuotaHoy || est.cuotas.find((c) => c.estado === 'vencida') || est.proximaCuota || est.cuotas[est.cuotas.length - 1];
    if (!cuota) continue;
    const f = marcaHoy || est.cuotaHoy ? hoy : cuota.fecha; // atrasado sin cuota de hoy: la fecha de su cuota vencida
    if (!dentro(f)) continue;
    items.push(itemDeCuota(datos, p, est, { ...cuota, fecha: f }, { hoy, sugerido, marcaHoy }));
  }
  // Cuotas que vienen (no diarias): una por cuota pendiente en el rango.
  for (const p of datos.prestamos) {
    if (p.estado !== 'activo' || p.frecuencia === 'diaria' || !visible(datos, p)) continue;
    const est = estadoPrestamo(p, datos.pagos, hoy);
    if (est.cerrado) continue;
    for (const c of est.cuotas) {
      if (c.faltante > 0 && c.fecha > hoy && dentro(c.fecha)) {
        items.push(itemDeCuota(datos, p, est, c, { hoy, sugerido: c.faltante, marcaHoy: null }));
      }
    }
  }
  if (desde != null) items.push(...cobrosDiariosFuturos(datos, { desde, hasta, hoy }, (p) => visible(datos, p)));
  const vistos = new Set(); // una misma clave no puede salir dos veces
  return items.filter((i) => !vistos.has(i.clave) && vistos.add(i.clave));
}

function patrimonio(datos, hoy) {
  const cartera = carteraPorCobrar(datos, hoy);
  const ventas = new Set(datos.prestamos.filter((p) => p.origen === 'venta').map((p) => p.id));
  let prestado = 0, aCredito = 0;
  for (const x of cartera.prestamos) { if (ventas.has(x.id)) aCredito += x.saldo; else prestado += x.saldo; }
  return {
    tienes: [
      { id: 'prestamos', emoji: '🤝', texto: 'Préstamos por cobrar', valor: prestado, ayuda: 'cartera', ruta: 'prestamos' },
      { id: 'ventas-credito', emoji: '🛒', texto: 'Ventas a crédito por cobrar', valor: aCredito, ayuda: 'venta-credito', ruta: 'prestamos' },
    ],
    debes: [],
  };
}

registrarModulo({
  id: 'prestamos', nombre: 'Préstamos', emoji: '🤝', descripcion: 'Presta plata y cobra cuotas con mora y renovaciones; te muestra cuánto gana cada préstamo de verdad',
  orden: 10, activoCon: ['compraventa'], nombreArrastre: 'Ventas a crédito', usaClientes: true,
  pestana: { id: 'prestamos', texto: 'Préstamos', icono: 'prestamos', ruta: 'prestamos' },
  enlaces: [{ texto: 'Pegar mi lista de préstamos', emoji: '📝', ruta: 'importar' }],
  registrar: [
    { clave: 'cobro', emoji: '🧾', texto: 'Cobro de cuota', abrir: () => abrirCobro(), conArrastre: true },
    { clave: 'prestamo', emoji: '🤝', texto: 'Nuevo préstamo', abrir: () => abrirFormPrestamo() },
  ],
  fechas,
  async ejecutar(clave, item) {
    const id = item.extra?.prestamoId;
    if (clave === 'pago') await pagoRapido(id);
    else if (clave === 'nopago') await noPago(id);
    else if (clave === 'deshacer' && item.extra?.pagoId) { await store.borrar('pagos', item.extra.pagoId); toast('Listo, se deshizo'); }
  },
  editar: {
    pagos: (id) => { const g = store.obtener('pagos', id); return g ? abrirPagar(g.prestamoId, { pagoId: id }) : null; },
    prestamos: (id) => ir('prestamo', { id }),
  },
  patrimonio,
  transacciones: (datos, desde, hasta) => interesesCobrados(datos, desde, hasta),
});
