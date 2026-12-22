// Módulo «prestamos»: envuelve lo de la v1 (cobros de hoy, cartera, intereses). También corre con Compraventa (ventas a crédito).
import { registrarModulo } from './registro.js';
import * as store from '../data/store.js';
import { modulosEfectivos } from '../data/esquema.js';
import { ir } from '../ui/router.js';
import { toast } from '../ui/ui.js';
import { formatoPesos } from '../core/dinero.js';
import { diasEntre, formatoCorto, hoy as fechaHoy } from '../core/fechas.js';
import { contactoCobro, nombreSaludo, textoRecordatorio, fechaDeCobro } from '../core/clientes.js';
import { cobrosDeHoy, cuotasQueDebe, estadoPrestamo, cobrosDiariosFuturos, marcaPagoHoy, pagoSugerido, cuentaParaCobro, hayCuotasPorCobrar } from '../core/prestamos.js';
import { carteraPorCobrar, interesesCobrados } from '../core/capital.js';
import { transaccionesFiado } from '../core/fiado.js';
import { palabrasCredito } from '../core/perfil.js';
import { promesaVigente, textoPromesa } from '../core/promesa.js';
import { abrirCobro } from '../screens/registrar.js';
import { abrirFormPrestamo } from '../screens/prestamo-form.js';
import { pagoRapido, noPago, abrirPagar } from '../screens/prestamo-acciones.js';
import { abrirAbonoFiado } from '../screens/fiado.js';

// Los préstamos «venta» solo se ven con Compraventa; los demás, solo con Préstamos.
function visible(datos, p) {
  const explicitos = modulosEfectivos(datos.ajustes, datos);
  return p.origen === 'venta' ? explicitos.has('compraventa') : explicitos.has('prestamos');
}

const nombreDe = (datos, p) => datos.clientes.find((c) => c.id === p.clienteId)?.nombre || 'Cliente';

const $ = formatoPesos;
const plural = (n, uno, varios) => (n === 1 ? uno : varios);

function itemDeCuota(datos, p, est, cuota, { hoy, sugerido, marcaHoy, futura = false }) {
  const nombre = nombreDe(datos, p);
  const recargo = est.moraPendiente > 0 ? est.moraPendiente : 0;
  const pagadoHoy = datos.pagos.filter((x) => !x.deleted && x.prestamoId === p.id && x.tipo === 'pago' && x.fecha === hoy).reduce((s, x) => s + x.valor, 0);
  const cli = datos.clientes.find((c) => c.id === p.clienteId);
  const ultimoNoPago = datos.pagos.filter((x) => !x.deleted && x.prestamoId === p.id && x.tipo === 'nopago' && x.fecha <= hoy).map((x) => x.fecha).sort().pop() || null;
  const item = {
    clave: `prestamo:${p.id}:${cuota.n}`, modulo: 'prestamos', tipo: 'cobro', fecha: cuota.fecha,
    titulo: `Cobrar: ${nombre}`, detalle: `Cuota ${cuota.n} de ${est.cuotas.length}`, monto: sugerido,
    vencido: (cuota.fecha < hoy || est.cuotasVencidas > 0) && !marcaHoy, diasAtraso: est.diasAtraso, ruta: `prestamo?id=${p.id}`, enCalendario: p.frecuencia !== 'diaria',
    acciones: [], marca: null, extra: { prestamoId: p.id, clienteId: p.clienteId, esVenta: p.origen === 'venta', debia: sugerido, pagadoHoy, nombre, barrio: cli?.direccion || '', mora: recargo, diasAtraso: est.diasAtraso || 0, ultimoNoPago },
  };
  if (p.estado && p.estado !== 'activo') { // renovado o perdido: solo se ve lo cobrado hoy, sin botones
    Object.assign(item, { vencido: false, enCalendario: false, detalle: '', monto: pagadoHoy, marca: { texto: `Pagó ✓ ${$(pagadoHoy)} · ${p.estado === 'renovado' ? 'préstamo renovado' : 'ya no paga'}`, tono: 'ok' } });
    item.extra.debia = pagadoHoy;
    return item;
  }
  if (recargo > 0) item.recargo = recargo;
  const nomCta = (datos.cuentas || []).find((c) => c.id === cuentaParaCobro(datos, p))?.nombre;
  if (nomCta) item.cuentaTexto = `Se cobra en ${nomCta}`; // V37: la cuenta no se mezcla con el detalle
  // Mientras deba algo hoy (aunque haya abonado o dicho que no), se le puede escribir.
  if (!futura && cuota.fecha <= hoy) Object.assign(item.extra, contactoCobro(cli?.telefono, textoRecordatorio({ nombre, trato: cli?.trato, cuota: est.aCobrarHoy > 0 ? est.aCobrarHoy : sugerido, saldo: est.saldo, fecha: fechaDeCobro(est, hoy), hoy }), p.clienteId));
  // C1 y V2: si el abono no deja al día, la fila sigue en Hoy con sus botones (vencida solo si de verdad hay atraso).
  const mHoy = marcaHoy && marcaHoy.tipo === 'pago' && !futura ? marcaPagoHoy(p, datos.pagos, hoy) : null;
  const atrasado = est.cuotasVencidas > 0 || est.vencido > 0;
  if (mHoy && (atrasado || mHoy.pagado < mHoy.debia)) {
    const m = mHoy;
    const n = cuotasQueDebe(est);
    const debe = est.aCobrarHoy > 0 ? est.aCobrarHoy : est.vencido > 0 ? est.vencido : Math.max(0, m.debia - m.pagado);
    item.vencido = atrasado; item.marca = null; item.monto = debe;
    item.detalle = atrasado ? `Abonó ${$(pagadoHoy)} hoy · aún debe ${n} cuota${plural(n, '', 's')} · ${$(debe)}` : `Abonó ${$(pagadoHoy)} hoy · faltan ${$(debe)}`;
    item.extra.pagoId = marcaHoy.pagoId; item.extra.debia = m.debia; item.extra.pagadoHoy = pagadoHoy;
    item.acciones = [
      { clave: 'pago', texto: `Pagó ${$(debe)}`, variante: 'primario' },
      { clave: 'otro', texto: 'Otro valor', variante: 'secundario' },
      { clave: 'nopago', texto: 'No pagó', variante: 'texto' },
      { clave: 'deshacer', texto: 'Deshacer abono', variante: 'texto' },
    ];
    return item;
  }
  if (marcaHoy) {
    item.extra.pagoId = marcaHoy.pagoId;
    item.detalle = ''; // nunca «Cuota 1 de 10» después de pagar
    if (marcaHoy.tipo === 'pago') {
      const m = marcaPagoHoy(p, datos.pagos, hoy);
      item.marca = { texto: m.texto, tono: m.tono, deshacer: 'deshacer' };
      item.extra.debia = m.debia;
      item.monto = m.pagado; // lo que de verdad pagó, no la cuota sugerida que se recalcula después del pago
      if (m.debia === 0) { // pago adelantado: no se come la cuota futura de la Agenda
        item.clave = `prestamo:${p.id}:abono:${hoy}`; item.enCalendario = false;
        item.titulo = `Abono de ${nombre}`;
      }
    } else { item.marca = { texto: 'No pagó hoy', tono: 'neutro', deshacer: 'deshacer' }; item.extra.debia = est.aCobrarHoy; item.extra.noPago = true; }
    return item;
  }
  if (futura) {
    if (cuota.abonado > 0) item.detalle = `Abonó ${$(cuota.abonado)} · falta ${$(cuota.faltante)}`;
    item.extra.valorFutura = cuota.faltante; // el botón paga ESTE valor, no el sugerido de la cuota más próxima
    item.acciones = [{ clave: 'pago', texto: `Ya llegó · ${$(cuota.faltante)}`, variante: 'primario' }];
    return item;
  }
  if (cuota.fecha <= hoy) {
    if (est.cuotasVencidas > 0) {
      const n = cuotasQueDebe(est);
      item.detalle = `Debe ${n} cuota${plural(n, '', 's')} · ${est.diasAtraso} día${plural(est.diasAtraso, '', 's')}${recargo ? ` · recargo ${$(recargo)}` : ''}`;
    } else if (recargo) item.detalle = `Recargo ${$(recargo)}`;
    item.acciones = [
      { clave: 'pago', texto: `Pagó · ${$(sugerido)}`, variante: 'primario' },
      { clave: 'otro', texto: 'Otro valor', variante: 'secundario' },
      { clave: 'nopago', texto: 'No pagó', variante: 'texto' },
    ];
  }
  return item;
}

function fechas(datos, { desde, hasta, hoy }) {
  const items = [];
  const dentro = (f) => f <= hasta && (desde == null || f >= desde);
  for (const it of cobrosDeHoy(datos, hoy)) {
    const { prestamo: p, est, sugerido, marcaHoy } = it;
    if (p.fiado === true || p.abierto === true || !visible(datos, p)) continue; // el fiado no tiene día fijo de cobro
    const cuota = est.cuotaHoy || est.cuotas.find((c) => c.estado === 'vencida') || est.proximaCuota || est.cuotas[est.cuotas.length - 1];
    if (!cuota) continue;
    const f = marcaHoy || est.cuotaHoy ? hoy : cuota.fecha; // atrasado sin cuota de hoy: la fecha de su cuota vencida
    if (!dentro(f)) continue;
    items.push(itemDeCuota(datos, p, est, { ...cuota, fecha: f }, { hoy, sugerido, marcaHoy }));
  }
  // Cuotas que vienen (no diarias): una por cuota pendiente en el rango.
  for (const p of datos.prestamos) {
    if (p.deleted || p.estado !== 'activo' || p.frecuencia === 'diaria' || p.fiado === true || p.abierto === true || !visible(datos, p)) continue;
    const est = estadoPrestamo(p, datos.pagos, hoy);
    if (est.cerrado) continue;
    for (const c of est.cuotas) {
      if (c.faltante > 0 && c.fecha > hoy && dentro(c.fecha)) {
        items.push(itemDeCuota(datos, p, est, c, { hoy, sugerido: c.faltante, marcaHoy: null, futura: true }));
      }
    }
  }
  // C12: fiados y préstamos abiertos con fecha de pago opcional.
  for (const p of datos.prestamos) {
    if (p.deleted || p.estado !== 'activo' || !(p.fiado === true || p.abierto === true) || !p.fechaCobro || !visible(datos, p)) continue;
    if (!dentro(p.fechaCobro)) continue;
    const { saldo, cerrado } = estadoPrestamo(p, datos.pagos, hoy);
    if (cerrado || !(saldo > 0)) continue;
    const cliF = datos.clientes.find((c) => c.id === p.clienteId);
    const textoF = `Hola ${nombreSaludo(cliF?.nombre, cliF?.trato)}, ${cliF?.trato ? 'le recuerdo su' : 'te recuerdo tu'} saldo pendiente: ${$(saldo)}${p.fechaCobro ? ` (pago acordado: ${formatoCorto(p.fechaCobro)})` : ''}. ¡Gracias!`;
    items.push({
      clave: `fiado:${p.id}`, modulo: 'prestamos', tipo: 'cobro', fecha: p.fechaCobro, titulo: `Cobrar fiado: ${nombreDe(datos, p)}`,
      detalle: `Debe ${$(saldo)}`, monto: saldo, vencido: p.fechaCobro < hoy, acciones: [{ clave: 'abonar', texto: 'Abonar' }],
      extra: { prestamoId: p.id, nombre: nombreDe(datos, p), barrio: cliF?.direccion || '', ...contactoCobro(cliF?.telefono, textoF, p.clienteId) },
    });
  }
  // Próximos 7 días: una sola fila para todos los diarios; Agenda y recordatorios, por día.
  if (desde != null) items.push(...cobrosDiariosFuturos(datos, { desde, hasta, hoy }, (p) => p.fiado !== true && p.abierto !== true && visible(datos, p), { agrupar: diasEntre(desde, hasta) <= 7 }));
  // «Quedó de pagar»: la nota va en sus filas; el día prometido (o si no cumplió) vuelve aunque no le tocara cuota.
  for (const p of datos.prestamos) {
    if (p.deleted) continue; // sin mirar el módulo: quien prometió no desaparece
    const promesa = promesaVigente(p, datos.pagos, hoy);
    if (!promesa) continue;
    const suyos = items.filter((i) => i.extra?.prestamoId === p.id);
    for (const i of suyos) {
      i.extra.promesa = promesa;
      if (i.acciones.some((a) => a.clave === 'abonar')) i.detalle = `${textoPromesa(promesa, hoy)} · ${i.detalle}`;
    }
    if (promesa.estado === 'espera' || !dentro(hoy) || suyos.some((i) => i.fecha <= hoy)) continue;
    const est = estadoPrestamo(p, datos.pagos, hoy);
    if (est.cerrado || !(est.saldo > 0)) continue;
    const cli = datos.clientes.find((c) => c.id === p.clienteId);
    const sugerido = pagoSugerido(p, est);
    items.push({
      clave: `prestamo:${p.id}:promesa`, modulo: 'prestamos', tipo: 'cobro', fecha: hoy, titulo: `Cobrar: ${nombreDe(datos, p)}`,
      detalle: `Debe ${$(est.saldo)}`, monto: sugerido, vencido: false, diasAtraso: 0, ruta: `prestamo?id=${p.id}`, enCalendario: false, marca: null,
      // debia 0: la promesa no suma a «lo que tocaba cobrar hoy».
      extra: { prestamoId: p.id, clienteId: p.clienteId, nombre: nombreDe(datos, p), barrio: cli?.direccion || '', debia: 0, promesa,
        ...contactoCobro(cli?.telefono, textoRecordatorio({ nombre: nombreDe(datos, p), trato: cli?.trato, cuota: sugerido, saldo: est.saldo, fecha: hoy, hoy }), p.clienteId) },
      acciones: [{ clave: 'pago', texto: `Pagó · ${$(sugerido)}`, variante: 'primario' }, { clave: 'otro', texto: 'Otro valor', variante: 'secundario' }],
    });
  }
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
      { id: 'ventas-credito', emoji: '🛒', texto: palabrasCredito(datos).porCobrar, valor: aCredito, ayuda: 'venta-credito', ruta: 'prestamos' },
    ],
    debes: [],
  };
}

registrarModulo({
  id: 'prestamos', nombre: 'Préstamos', emoji: '🤝', descripcion: 'Presta plata y cobra cuotas con mora y renovaciones; te muestra cuánto gana cada préstamo de verdad',
  orden: 10, activoCon: ['compraventa'], nombreArrastre: 'Ventas a crédito', usaClientes: true,
  pestana: { id: 'prestamos', texto: 'Préstamos', icono: 'prestamos', ruta: 'prestamos' },
  registrar: [
    { clave: 'cobro', emoji: '🧾', texto: 'Cobro de cuota', abrir: () => abrirCobro(), conArrastre: true, si: (datos) => hayCuotasPorCobrar(datos, fechaHoy()) },
    { clave: 'prestamo', emoji: '🤝', texto: 'Nuevo préstamo', abrir: () => abrirFormPrestamo() },
  ],
  fechas,
  async ejecutar(clave, item) {
    const id = item.extra?.prestamoId;
    if (clave === 'pago' && item.extra?.valorFutura > 0) await abrirPagar(id, { valor: item.extra.valorFutura });
    else if (clave === 'pago') await pagoRapido(id);
    else if (clave === 'otro') await abrirPagar(id, { ruta: true });
    else if (clave === 'nopago') await noPago(id);
    else if (clave === 'abonar') await abrirAbonoFiado(item.extra?.clienteId);
    else if (clave === 'deshacer' && item.extra?.pagoId) { await store.borrar('pagos', item.extra.pagoId); toast('Listo, se deshizo'); }
  },
  editar: {
    pagos: (id) => { const g = store.obtener('pagos', id); return g ? abrirPagar(g.prestamoId, { pagoId: id }) : null; },
    prestamos: (id) => ir('prestamo', { id }),
  },
  patrimonio,
  transacciones: (datos, desde, hasta) => [...interesesCobrados(datos, desde, hasta), ...transaccionesFiado(datos, desde, hasta)],
});
