// Saldos de cuentas, cartera, patrimonio neto y flujos de caja. Módulo puro.
// No importa motores de otras piezas: lee los campos del esquema.
import { estadoPrestamo } from './prestamos.js';
import { hoy as hoyBogota } from './fechas.js';
import { opcionesPago } from './anotar.js';

const vivos = (l) => (l || []).filter((x) => !x.deleted);
const por = (lista, id) => vivos(lista).find((x) => x.id === id);

// Todo lo que mueve una cuenta (sin el saldo inicial). Cada entrada: { cuentaId, fecha, valor con signo, titulo, detalle, ref, c, transferencia }.
export function entradas(datos) {
  const cuentas = vivos(datos.cuentas), clientes = vivos(datos.clientes), cats = vivos(datos.categorias);
  const nombreCuenta = (id) => (cuentas.find((c) => c.id === id) || {}).nombre || 'otra cuenta';
  const nombreCliente = (id) => (clientes.find((c) => c.id === id) || {}).nombre || 'cliente';
  const nombreProducto = (id) => (por(datos.productos, id) || {}).nombre || 'producto';
  const out = [];
  const poner = (cuentaId, fecha, valor, titulo, detalle, col, id, c, transferencia = false, negocioId = 'neg-personal', yaEnSaldo = false) => {
    if (cuentaId) out.push({ cuentaId, fecha, valor, titulo, detalle: [detalle, yaEnSaldo ? 'ya estaba en tu saldo' : ''].filter(Boolean).join(' · '), ref: { col, id }, c: c || '', transferencia, negocioId: negocioId || 'neg-personal', yaEnSaldo });
  };

  for (const m of vivos(datos.movimientos)) {
    const cat = cats.find((c) => c.id === m.categoriaId);
    const etiqueta = cat ? ` · ${cat.emoji} ${cat.nombre}` : '';
    if (m.tipo === 'gasto') poner(m.cuentaId, m.fecha, -m.valor, `Gasto${etiqueta}`, m.nota, 'movimientos', m.id, m.createdAt, false, m.negocioId, !!m.yaEnSaldo);
    else if (m.tipo === 'ingreso') poner(m.cuentaId, m.fecha, m.valor, `Ingreso${etiqueta}`, m.nota, 'movimientos', m.id, m.createdAt, false, m.negocioId, !!m.yaEnSaldo);
    else if (m.tipo === 'transferencia') {
      poner(m.cuentaId, m.fecha, -m.valor, `Transferencia a ${nombreCuenta(m.cuentaDestinoId)}`, m.nota, 'movimientos', m.id, m.createdAt, true, m.negocioId);
      poner(m.cuentaDestinoId, m.fecha, m.valor, `Transferencia de ${nombreCuenta(m.cuentaId)}`, m.nota, 'movimientos', m.id, m.createdAt, true, m.negocioId);
    }
  }
  // Los importados de la nota no mueven plata: sus saldos de cuenta ya venían descontados.
  for (const p of vivos(datos.prestamos)) {
    if (p.entregado > 0 && !p.importado && p.origen !== 'venta') poner(p.cuentaId, p.fechaInicio, -p.entregado, `Préstamo a ${nombreCliente(p.clienteId)}`, p.nota, 'prestamos', p.id, p.createdAt, false, p.negocioId || 'neg-prestamos');
  }
  for (const g of vivos(datos.pagos)) {
    if (g.tipo !== 'pago') continue;
    const p = por(datos.prestamos, g.prestamoId);
    poner(g.cuentaId, g.fecha, g.valor, `Cobro de ${nombreCliente(p && p.clienteId)}`, g.nota, 'pagos', g.id, g.createdAt, false, (p && p.negocioId) || 'neg-prestamos');
  }

  // v2: inventario, servicios, comisiones, deudas y tarjetas.
  const negProd = (m) => m.negocioId || (por(datos.productos, m.productoId) || {}).negocioId || 'neg-personal';
  for (const m of vivos(datos.movInventario)) {
    if (m.tipo === 'compra') poner(m.cuentaId, m.fecha, -m.valor, `Compra · ${nombreProducto(m.productoId)}`, m.nota, 'movInventario', m.id, m.createdAt, false, negProd(m));
    else if (m.tipo === 'venta') poner(m.cuentaId, m.fecha, m.valor, `Venta · ${nombreProducto(m.productoId)}`, m.nota, 'movInventario', m.id, m.createdAt, false, negProd(m));
  }
  for (const s of vivos(datos.serviciosPrestados)) {
    if (s.estado !== 'cobrado') continue;
    const nombre = s.descripcion || (por(datos.servicios, s.servicioId) || {}).nombre || 'servicio';
    poner(s.cuentaId, s.fechaCobro || s.fecha, s.valor, `Servicio · ${nombre}`, s.nota, 'serviciosPrestados', s.id, s.createdAt, false, s.negocioId || 'neg-servicios');
  }
  for (const k of vivos(datos.comisiones)) {
    if (k.estado === 'cobrada') poner(k.cuentaId, k.fechaCobro || k.fecha, k.valor, `Comisión · ${k.descripcion || 'comisión'}`, k.nota, 'comisiones', k.id, k.createdAt, false, k.negocioId || 'neg-comisiones');
  }
  for (const d of vivos(datos.deudas)) {
    if (d.recibido > 0) poner(d.cuentaId, d.fechaInicio, d.recibido, `Préstamo de ${d.acreedor}`, d.notas, 'deudas', d.id, d.createdAt, false, d.negocioId);
  }
  for (const g of vivos(datos.pagosDeuda)) {
    const d = por(datos.deudas, g.deudaId);
    poner(g.cuentaId, g.fecha, -g.valor, `${g.tipo === 'abono' ? 'Abono' : 'Pago'} a ${d ? d.acreedor : 'deuda'}`, g.nota, 'pagosDeuda', g.id, g.createdAt, false, d && d.negocioId);
  }
  for (const g of vivos(datos.pagosTarjeta)) {
    const t = por(datos.tarjetas, g.tarjetaId);
    poner(g.cuentaId, g.fecha, -g.valor, `Pago tarjeta ${t ? t.nombre : ''}`.trim(), g.nota, 'pagosTarjeta', g.id, g.createdAt);
  }
  for (const g of vivos(datos.pagosEquipo)) {
    const p = (datos.equipo || []).find((x) => x.id === g.equipoId); // aunque se haya borrado, el pago conserva su nombre
    poner(g.cuentaId, g.fecha, -g.valor, `Pago a ${p ? p.nombre : g.nombre || 'tu equipo'}`, g.nota, 'pagosEquipo', g.id, g.createdAt, false, g.negocioId);
  }
  return out;
}

// X37: lo anotado con fecha vieja que ya venía contado en el saldo escrito (yaEnSaldo) se le descuenta a ese saldo,
// para que el movimiento salga en listas y reportes sin cambiar el saldo de hoy.
export function saldoInicialReal(datos, cuenta) {
  let s = cuenta?.saldoInicial || 0;
  for (const m of vivos(datos.movimientos)) {
    if (!m.yaEnSaldo || m.cuentaId !== cuenta?.id) continue;
    if (m.tipo === 'ingreso') s -= m.valor;
    else if (m.tipo === 'gasto') s += m.valor;
  }
  return s;
}

export function saldoCuenta(datos, cuentaId) {
  const cuenta = por(datos.cuentas, cuentaId);
  let s = cuenta ? saldoInicialReal(datos, cuenta) : 0;
  for (const e of entradas(datos)) if (e.cuentaId === cuentaId) s += e.valor;
  return s;
}

export function saldosCuentas(datos) {
  const todas = entradas(datos);
  return vivos(datos.cuentas).map((cuenta) => ({
    cuenta,
    saldo: saldoInicialReal(datos, cuenta) + todas.reduce((s, e) => (e.cuentaId === cuenta.id ? s + e.valor : s), 0),
  }));
}

// La cuenta propuesta si alcanza para `valor`; si no, la que más tenga entre las que alcanzan (sin inversiones); si ninguna, la misma.
export function cuentaQueAlcance(datos, id, valor) {
  if (!id || !(valor > 0) || por(datos.cuentas, id)?.saldoPorPoner) return id; // sin saldo puesto no se sabe si alcanza
  const saldos = Object.fromEntries(saldosCuentas(datos).map((x) => [x.cuenta.id, x.saldo]));
  if (saldos[id] >= valor) return id;
  return opcionesPago({ cuentas: datos.cuentas, saldos, valor, cuentaId: id })[0]?.id || id;
}

export function movimientosDeCuenta(datos, cuentaId) {
  const out = entradas(datos).filter((e) => e.cuentaId === cuentaId);
  out.sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : String(b.c).localeCompare(String(a.c))));
  const res = out.map(({ fecha, valor, titulo, detalle, ref }) => ({ fecha, valor, titulo, detalle, ref }));
  const cuenta = por(datos.cuentas, cuentaId);
  const inicial = cuenta?.saldoInicial || 0; // el que la persona escribió
  if (inicial) {
    const creada = cuenta.createdAt ? hoyBogota(new Date(cuenta.createdAt)) : '';
    res.push({ fecha: out.reduce((f, e) => (!e.yaEnSaldo && (!f || e.fecha < f) ? e.fecha : f), creada), valor: inicial, // la misma fecha que en Movimientos
      titulo: 'Saldo inicial', detalle: '', ref: { col: 'cuentas', id: cuenta.id } });
  }
  return res;
}

// Entradas y salidas reales de plata entre dos fechas (sin pasar plata entre cuentas propias ni saldos iniciales).
export function flujosCaja(datos, desde, hasta) {
  return entradas(datos)
    .filter((e) => !e.transferencia && e.fecha >= desde && e.fecha <= hasta)
    .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : String(a.c).localeCompare(String(b.c))))
    .map(({ fecha, valor, cuentaId, titulo, detalle, ref, negocioId }) => ({ fecha, valor, cuentaId, titulo, detalle, ref, negocioId }));
}

const TODO = ['0000-01-01', '9999-12-31'];
/** X51: plata prestada (o vendida a crédito) que no ha vuelto. Los intereses que faltan no cuentan; los ya cobrados tampoco la bajan,
 * porque ya se sumaron como ganancia. Si viene de una renovación, sigue la cadena hasta lo que de verdad se entregó. */
export function capitalSinVolver(p, datos, hoy) {
  if (p.porCompletar && !(p.entregado > 0)) return 0; // no se sabe cuánto se entregó
  const pagos = vivos(datos.pagos).filter((g) => g.prestamoId === p.id);
  const cobrado = pagos.filter((g) => g.tipo === 'pago').reduce((s, g) => s + g.valor, 0);
  const intereses = interesesCobrados({ prestamos: [p], pagos }, ...TODO).reduce((s, t) => s + t.valor, 0);
  const viejo = p.renovadoDe ? vivos(datos.prestamos).find((x) => x.id === p.renovadoDe) : null;
  const deAntes = viejo && !viejo.porCompletar ? capitalSinVolver(viejo, datos, hoy) : p.arrastre || 0;
  const est = estadoPrestamo(p, pagos, hoy);
  return Math.max(0, Math.min((p.entregado || 0) + deAntes - cobrado + intereses, est.saldo + est.descontado));
}

export function carteraPorCobrar(datos, hoy) {
  let total = 0, mora = 0, intereses = 0;
  const prestamos = [];
  for (const p of vivos(datos.prestamos)) {
    if (p.estado !== 'activo') continue;
    const est = estadoPrestamo(p, datos.pagos, hoy);
    if (est.saldo > 0) {
      total += est.saldo; mora += est.moraPendiente; prestamos.push({ id: p.id, saldo: est.saldo });
      // Parte del saldo que es ganancia aún no cobrada: lo que no es capital. Lo traído de un préstamo renovado no es interés.
      if ((p.entregado || 0) + (p.arrastre || 0) > 0) intereses += Math.max(0, est.saldoSinMora - capitalSinVolver(p, datos, hoy));
    }
  }
  return { total, mora, intereses: Math.round(intereses), prestamos };
}

export function capitalTotal(datos, hoy) {
  const detalle = saldosCuentas(datos).map(({ cuenta, saldo }) => ({ id: cuenta.id, nombre: cuenta.nombre, tipo: cuenta.tipo, saldo }));
  const totalCuentas = detalle.reduce((s, c) => s + c.saldo, 0);
  const cartera = carteraPorCobrar(datos, hoy);
  return {
    total: totalCuentas + cartera.total,
    cuentas: { total: totalCuentas, detalle },
    inversiones: detalle.filter((c) => c.tipo === 'inversion').reduce((s, c) => s + c.saldo, 0),
    cartera: { total: cartera.total, mora: cartera.mora, intereses: cartera.intereses, sinIntereses: cartera.total - cartera.intereses }, // sinIntereses: lo ya prestado, sin la ganancia por cobrar
  };
}

// Patrimonio neto = lo que tienes (cuentas + lo que te deben + inventario…) − lo que debes.
// `aportes` viene de registro.aportesPatrimonio (todos los módulos, estén activos o no).
export function patrimonioNeto(datos, hoy, aportes = { tienes: [], debes: [] }) {
  const detalle = saldosCuentas(datos).map(({ cuenta, saldo }) => ({ id: cuenta.id, nombre: cuenta.nombre, tipo: cuenta.tipo, saldo }));
  const totalCuentas = detalle.reduce((s, c) => s + c.saldo, 0);
  const sinCeros = (l) => (l || []).filter((x) => x && x.valor !== 0);
  const tienes = [{ id: 'cuentas', emoji: '👛', texto: 'Plata en tus cuentas', valor: totalCuentas, ayuda: 'cuentas', detalle }, ...sinCeros(aportes.tienes)];
  const debes = sinCeros(aportes.debes);
  const sumar = (l) => l.reduce((s, x) => s + x.valor, 0);
  const t = sumar(tienes), d = sumar(debes);
  return { neto: t - d, tienes: { total: t, lineas: tienes }, debes: { total: d, lineas: debes } };
}

// Intereses ganados con préstamos: cada pago trae una parte de ganancia proporcional al total.
export function interesesCobrados(datos, desde, hasta) {
  const clientes = vivos(datos.clientes);
  const out = [];
  for (const g of vivos(datos.pagos)) {
    if (g.tipo !== 'pago' || g.fecha < desde || g.fecha > hasta) continue;
    const p = por(datos.prestamos, g.prestamoId);
    if (!p || !(p.totalDevolver > 0)) continue;
    if (p.porCompletar && !(p.entregado > 0)) continue; // no se sabe cuánto ganó
    const interes = Math.round(g.valor * (p.totalDevolver - (p.entregado || 0) - (p.arrastre || 0)) / p.totalDevolver);
    if (interes <= 0) continue;
    const cli = clientes.find((c) => c.id === p.clienteId);
    out.push({
      fecha: g.fecha, tipo: 'ingreso', valor: interes, categoriaId: 'cat-intereses', negocioId: p.negocioId || 'neg-prestamos',
      origen: 'pagos', ref: { col: 'pagos', id: g.id }, texto: `Intereses de ${cli ? cli.nombre : 'un cliente'}`,
    });
  }
  return out;
}

export function transaccionesMovimientos(datos, desde, hasta) {
  const cats = vivos(datos.categorias);
  const out = [];
  for (const m of vivos(datos.movimientos)) {
    if ((m.tipo !== 'gasto' && m.tipo !== 'ingreso') || m.fecha < desde || m.fecha > hasta || !(m.valor > 0)) continue;
    const cat = cats.find((c) => c.id === m.categoriaId);
    out.push({
      fecha: m.fecha, tipo: m.tipo, valor: m.valor, categoriaId: m.categoriaId || null, negocioId: m.negocioId || 'neg-personal',
      origen: 'movimientos', ref: { col: 'movimientos', id: m.id }, texto: m.nota || (cat ? cat.nombre : m.tipo === 'gasto' ? 'Gasto' : 'Ingreso'),
    });
  }
  return out;
}
