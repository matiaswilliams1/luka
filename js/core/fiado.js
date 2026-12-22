// Fiado rápido: cuenta abierta de un vecino (sin cuotas ni recargo) y abonos del más viejo al más nuevo. Módulo puro.
import { esFechaValida, sumarDias } from './fechas.js';
import { normalizarPrestamo, estadoPrestamo } from './prestamos.js';

const esEntero = (n) => Number.isInteger(n);

export function crearFiadoRapido({ id, clienteId, valor, fecha, negocioId, nota = '', fechaCobro = null, ajustes }) {
  return {
    id,
    ...normalizarPrestamo({
      clienteId, entregado: valor, totalDevolver: valor, valorCuota: valor, numCuotas: 1, frecuencia: 'mensual',
      fechaInicio: fecha, fechaPrimeraCuota: sumarDias(fecha, 30), mora: { porcentaje: 0, base: 'saldo', periodicidad: 'mensual' },
      cuentaId: null, origen: 'venta', ventaId: null, fiado: true, nota, negocioId, fechaCobro: fechaCobro && esFechaValida(fechaCobro) ? fechaCobro : null,
    }, ajustes || {}),
  };
}

export function validarFiado({ clienteId, valor, fecha }) {
  const e = {};
  if (!clienteId) e.clienteId = '¿A quién le fías?';
  if (!esEntero(valor) || valor < 1) e.valor = 'Escribe cuánto fías (mayor que 0)';
  if (!esFechaValida(fecha)) e.fecha = 'Elige una fecha válida';
  return { ok: Object.keys(e).length === 0, errores: e };
}

/** Cuentas vivas de mercancía (fiados y ventas a cuotas; no préstamos de plata) con saldo, de la más vieja a la más nueva. clienteId null = todos. */
export function fiadosAbiertos(datos, clienteId, hoy) {
  return (datos.prestamos || [])
    .filter((p) => p && !p.deleted && (p.estado || 'activo') === 'activo' && (p.fiado === true || p.origen === 'venta') && (!clienteId || p.clienteId === clienteId))
    .sort((a, b) => String(a.fechaInicio).localeCompare(String(b.fechaInicio)) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
    .map((prestamo) => ({ prestamo, saldo: estadoPrestamo(prestamo, datos.pagos || [], hoy).saldo }))
    .filter((x) => x.saldo > 0);
}

export function repartirAbono(abiertos, valor) {
  const partes = [];
  let resta = valor;
  for (const { prestamo, saldo } of abiertos) {
    if (resta <= 0) break;
    const v = Math.min(resta, saldo);
    partes.push({ prestamoId: prestamo.id, valor: v });
    resta -= v;
  }
  return { partes, sobra: resta };
}

/** Cada fiado rápido (sin producto) es una venta: ingreso en la fecha en que se fió, aunque la plata entre después. */
export function transaccionesFiado(datos, desde, hasta) {
  const clientes = datos.clientes || [];
  const out = [];
  for (const p of datos.prestamos || []) {
    if (!p || p.deleted || p.fiado !== true || p.ventaId || !(p.totalDevolver > 0)) continue;
    if ((desde && p.fechaInicio < desde) || (hasta && p.fechaInicio > hasta)) continue;
    const cli = clientes.find((c) => c.id === p.clienteId && !c.deleted);
    out.push({
      fecha: p.fechaInicio, tipo: 'ingreso', valor: p.totalDevolver, categoriaId: 'cat-ventas', negocioId: p.negocioId || 'neg-personal',
      origen: 'prestamos', sinCosto: true, ref: { col: 'prestamos', id: p.id }, texto: `Fiado · ${cli ? cli.nombre : 'cliente'}`,
    });
  }
  return out;
}
