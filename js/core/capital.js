// Saldos de cuentas, cartera y capital total. Módulo puro.
import { estadoPrestamo } from './prestamos.js';

const vivos = (l) => (l || []).filter((x) => !x.deleted);

export function saldoCuenta(datos, cuentaId) {
  const cuenta = vivos(datos.cuentas).find((c) => c.id === cuentaId);
  let s = cuenta ? cuenta.saldoInicial || 0 : 0;
  for (const m of vivos(datos.movimientos)) {
    if (m.tipo === 'ingreso' && m.cuentaId === cuentaId) s += m.valor;
    else if (m.tipo === 'gasto' && m.cuentaId === cuentaId) s -= m.valor;
    else if (m.tipo === 'transferencia') {
      if (m.cuentaId === cuentaId) s -= m.valor;
      if (m.cuentaDestinoId === cuentaId) s += m.valor;
    }
  }
  // Los importados de la nota no mueven plata: sus saldos de cuenta ya venían descontados.
  for (const p of vivos(datos.prestamos)) if (p.cuentaId === cuentaId && !p.importado) s -= p.entregado || 0;
  for (const g of vivos(datos.pagos)) if (g.tipo === 'pago' && g.cuentaId === cuentaId) s += g.valor;
  return s;
}

export function saldosCuentas(datos) {
  return vivos(datos.cuentas).map((cuenta) => ({ cuenta, saldo: saldoCuenta(datos, cuenta.id) }));
}

export function movimientosDeCuenta(datos, cuentaId) {
  const cuentas = vivos(datos.cuentas), clientes = vivos(datos.clientes), cats = vivos(datos.categorias);
  const nombreCuenta = (id) => (cuentas.find((c) => c.id === id) || {}).nombre || 'otra cuenta';
  const nombreCliente = (id) => (clientes.find((c) => c.id === id) || {}).nombre || 'cliente';
  const out = [];
  for (const m of vivos(datos.movimientos)) {
    const ref = { col: 'movimientos', id: m.id };
    const cat = cats.find((c) => c.id === m.categoriaId);
    const etiqueta = cat ? ` · ${cat.emoji} ${cat.nombre}` : '';
    if (m.tipo === 'gasto' && m.cuentaId === cuentaId) out.push({ fecha: m.fecha, valor: -m.valor, titulo: `Gasto${etiqueta}`, detalle: m.nota || '', ref, _c: m.createdAt });
    else if (m.tipo === 'ingreso' && m.cuentaId === cuentaId) out.push({ fecha: m.fecha, valor: m.valor, titulo: `Ingreso${etiqueta}`, detalle: m.nota || '', ref, _c: m.createdAt });
    else if (m.tipo === 'transferencia') {
      if (m.cuentaId === cuentaId) out.push({ fecha: m.fecha, valor: -m.valor, titulo: `Transferencia a ${nombreCuenta(m.cuentaDestinoId)}`, detalle: m.nota || '', ref, _c: m.createdAt });
      if (m.cuentaDestinoId === cuentaId) out.push({ fecha: m.fecha, valor: m.valor, titulo: `Transferencia de ${nombreCuenta(m.cuentaId)}`, detalle: m.nota || '', ref, _c: m.createdAt });
    }
  }
  for (const p of vivos(datos.prestamos)) {
    if (p.cuentaId === cuentaId && p.entregado > 0 && !p.importado) {
      out.push({ fecha: p.fechaInicio, valor: -p.entregado, titulo: `Préstamo a ${nombreCliente(p.clienteId)}`, detalle: p.nota || '', ref: { col: 'prestamos', id: p.id }, _c: p.createdAt });
    }
  }
  for (const g of vivos(datos.pagos)) {
    if (g.tipo === 'pago' && g.cuentaId === cuentaId) {
      const p = vivos(datos.prestamos).find((x) => x.id === g.prestamoId);
      out.push({ fecha: g.fecha, valor: g.valor, titulo: `Cobro de ${nombreCliente(p && p.clienteId)}`, detalle: g.nota || '', ref: { col: 'pagos', id: g.id }, _c: g.createdAt });
    }
  }
  out.sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : String(b._c || '').localeCompare(String(a._c || ''))));
  const cuenta = cuentas.find((c) => c.id === cuentaId);
  if (cuenta && cuenta.saldoInicial) {
    out.push({ fecha: (cuenta.createdAt || '').slice(0, 10), valor: cuenta.saldoInicial, titulo: 'Saldo inicial', detalle: '', ref: { col: 'cuentas', id: cuenta.id } });
  }
  return out.map(({ _c, ...r }) => r);
}

export function carteraPorCobrar(datos, hoy) {
  let total = 0, mora = 0;
  const prestamos = [];
  for (const p of vivos(datos.prestamos)) {
    if (p.estado !== 'activo') continue;
    const est = estadoPrestamo(p, datos.pagos, hoy);
    if (est.saldo > 0) { total += est.saldo; mora += est.moraPendiente; prestamos.push({ id: p.id, saldo: est.saldo }); }
  }
  return { total, mora, prestamos };
}

export function capitalTotal(datos, hoy) {
  const detalle = saldosCuentas(datos).map(({ cuenta, saldo }) => ({ id: cuenta.id, nombre: cuenta.nombre, tipo: cuenta.tipo, saldo }));
  const totalCuentas = detalle.reduce((s, c) => s + c.saldo, 0);
  const cartera = carteraPorCobrar(datos, hoy);
  return {
    total: totalCuentas + cartera.total,
    cuentas: { total: totalCuentas, detalle },
    inversiones: detalle.filter((c) => c.tipo === 'inversion').reduce((s, c) => s + c.saldo, 0),
    cartera: { total: cartera.total, mora: cartera.mora },
  };
}
