// Compraventa: inventario con costo promedio ponderado. Módulo puro (sin store ni interfaz).
import { esFechaValida } from './fechas.js';
import { normalizarPrestamo } from './prestamos.js';

const vivos = (l) => (l || []).filter((x) => x && !x.deleted);
const esEntero = (n) => Number.isInteger(n);
const porFecha = (a, b) => String(a.fecha).localeCompare(String(b.fecha)) || String(a.createdAt || '').localeCompare(String(b.createdAt || ''));

/** Unidades, costo promedio y ganancia de un producto a partir de sus movimientos. */
export function estadoProducto(producto, movs) {
  const lista = vivos(movs).filter((m) => m.productoId === producto.id).sort(porFecha);
  let u = 0, cp = 0, vendidas = 0, gananciaTotal = 0, minUnidades = 0;
  const ventas = [], perdidas = [];
  for (const m of lista) {
    if (m.tipo === 'compra') {
      cp = u <= 0 ? m.valor / m.unidades : (u * cp + m.valor) / (u + m.unidades);
      u += m.unidades;
    } else if (m.tipo === 'venta') {
      // T16: si la venta guardó su costo, ese manda; las ventas viejas (sin costo) siguen usando el promedio vigente.
      const costo = Number.isInteger(m.costo) && m.costo >= 0 ? m.costo : Math.round(m.unidades * cp);
      const ganancia = m.valor - costo;
      ventas.push({ movId: m.id, fecha: m.fecha, unidades: m.unidades, valor: m.valor, costo, ganancia });
      vendidas += m.unidades; gananciaTotal += ganancia; u -= m.unidades;
    } else if (m.tipo === 'ajuste') {
      if (m.unidades < 0) perdidas.push({ movId: m.id, fecha: m.fecha, unidades: -m.unidades, costo: Math.round(-m.unidades * cp) });
      u += m.unidades;
    }
    minUnidades = Math.min(minUnidades, u);
  }
  const minimo = producto.minimo || 0;
  return {
    unidades: u,
    costoPromedio: cp,
    valorInventario: Math.max(0, Math.round(u * cp)),
    vendidas,
    gananciaTotal,
    bajo: minimo > 0 && u <= minimo,
    ventas,
    perdidas,
    minUnidades, // el punto más bajo de unidades en toda la historia: negativo = una venta quedó sin stock en su fecha
  };
}

const textoUnidades = (n) => `${n} unidad${n === 1 ? '' : 'es'}`;

/** cuentaId es opcional: sin cuenta, la compra es mercancía que ya tenías (no descuenta de ninguna cuenta). */
export function validarCompra({ producto, unidades, valor, cuentaId, fecha }) {
  const e = {};
  if (!producto) e.productoId = 'Elige un producto';
  if (!esEntero(unidades) || unidades < 1) e.unidades = 'Escribe cuántas unidades compraste (mínimo 1)';
  if (!esEntero(valor) || valor < 1) e.valor = 'Escribe cuánto pagaste en total';
  if (cuentaId !== null && cuentaId !== undefined && typeof cuentaId !== 'string') e.cuentaId = 'Cuenta no válida';
  if (!esFechaValida(fecha)) e.fecha = 'Elige una fecha válida';
  return { ok: Object.keys(e).length === 0, errores: e };
}

export function validarVenta({ producto, movs, unidades, valor, cuentaId, credito, clienteId, fecha, editandoId = null }) {
  const e = {};
  if (!producto) e.productoId = 'Elige un producto';
  if (!esEntero(unidades) || unidades < 1) e.unidades = 'Escribe cuántas unidades vendiste (mínimo 1)';
  else if (producto) {
    const sinEsta = (movs || []).filter((m) => m.id !== editandoId);
    const disp = estadoProducto(producto, sinEsta).unidades;
    if (unidades > disp) e.unidades = disp <= 0 ? 'No tienes unidades de este producto' : `Solo tienes ${textoUnidades(disp)}`;
    else if (esFechaValida(fecha) && estadoProducto(producto, [...sinEsta, { id: '__v', productoId: producto.id, tipo: 'venta', unidades, valor: 1, fecha, createdAt: '9' }]).minUnidades < 0) e.unidades = 'En esa fecha todavía no tenías esas unidades: revisa la fecha de la venta';
  }
  if (!esEntero(valor) || valor < 1) e.valor = 'Escribe el valor de la venta';
  if (credito) { if (!clienteId) e.clienteId = 'Elige el cliente al que le vendes a crédito'; }
  else if (!cuentaId) e.cuentaId = 'Elige la cuenta donde entró la plata';
  if (!esFechaValida(fecha)) e.fecha = 'Elige una fecha válida';
  return { ok: Object.keys(e).length === 0, errores: e };
}

/**
 * Venta a crédito = movimiento de inventario + préstamo enlazado (origen 'venta').
 * plan = { totalDevolver, numCuotas, frecuencia, fechaPrimeraCuota?, valorCuota? }
 */
export function crearVentaCredito({ ventaId, prestamoId, producto, unidades, valorContado, clienteId, fecha, plan, ajustes }) {
  const prestamo = {
    id: prestamoId,
    ...normalizarPrestamo({
      ...plan, clienteId, entregado: valorContado, cuentaId: null, fechaInicio: fecha,
      origen: 'venta', ventaId, negocioId: producto.negocioId,
    }, ajustes || {}),
  };
  const mov = {
    id: ventaId, productoId: producto.id, tipo: 'venta', unidades, valor: valorContado, fecha,
    cuentaId: null, clienteId, prestamoId, negocioId: producto.negocioId, nota: '',
  };
  return { mov, prestamo };
}

export function valorInventario(datos) {
  const movs = datos.movInventario || [];
  return vivos(datos.productos) // archivado no es vendido: la mercancía sigue ahí
    .reduce((s, p) => s + estadoProducto(p, movs).valorInventario, 0);
}

export function aportePatrimonio(datos) {
  return { tienes: [{ id: 'inventario', emoji: '📦', texto: 'Inventario (a costo)', valor: valorInventario(datos), ayuda: 'valor-inventario', ruta: 'inventario' }], debes: [] };
}

/** Ganancia de cada venta como ingreso (o gasto si se vendió con pérdida) en la fecha de la venta. */
export function transaccionesInventario(datos, desde, hasta) {
  const out = [];
  const movs = datos.movInventario || [];
  for (const p of vivos(datos.productos)) {
    for (const v of estadoProducto(p, movs).ventas) {
      if ((desde && v.fecha < desde) || (hasta && v.fecha > hasta)) continue;
      if (v.ganancia === 0) continue;
      const m = movs.find((x) => x.id === v.movId);
      const perdida = v.ganancia < 0;
      out.push({
        fecha: v.fecha, tipo: perdida ? 'gasto' : 'ingreso', valor: Math.abs(v.ganancia),
        categoriaId: perdida ? 'cat-otros-gasto' : 'cat-ventas',
        negocioId: m?.negocioId || p.negocioId || 'neg-personal',
        origen: 'movInventario', ref: { col: 'movInventario', id: v.movId },
        texto: perdida ? `Venta con pérdida · ${p.nombre}` : `Venta · ${p.nombre}`,
      });
    }
    for (const l of estadoProducto(p, movs).perdidas) {
      if ((desde && l.fecha < desde) || (hasta && l.fecha > hasta) || l.costo <= 0) continue;
      out.push({
        fecha: l.fecha, tipo: 'gasto', valor: l.costo, categoriaId: 'cat-otros-gasto', negocioId: p.negocioId || 'neg-personal',
        origen: 'movInventario', ref: { col: 'movInventario', id: l.movId }, texto: `Pérdida de inventario · ${p.nombre}`,
      });
    }
  }
  return out;
}

export function alertasInventario(datos) {
  const movs = datos.movInventario || [];
  const out = [];
  for (const p of vivos(datos.productos)) {
    if (p.archivado) continue;
    const est = estadoProducto(p, movs);
    if (!est.bajo) continue;
    const u = Math.max(0, est.unidades);
    out.push({
      id: `inventario-bajo-${p.id}`, tono: 'alerta', emoji: '📦',
      texto: u === 0 ? `Se te acabó ${p.nombre}` : u === 1 ? `Te queda 1 unidad de ${p.nombre}` : `Te quedan ${u} unidades de ${p.nombre}`,
      ruta: `producto?id=${p.id}`, prioridad: u === 0 ? 2 : 1,
    });
  }
  return out;
}
