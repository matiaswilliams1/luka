// Luka$ — periodos y agregaciones para Reportes (pieza E). Módulo puro.
import { sumarDias, sumarMeses } from './fechas.js';

export const PERIODOS = [
  { clave: 'este-mes', texto: 'Este mes' },
  { clave: 'mes-pasado', texto: 'Mes pasado' },
  { clave: '3-meses', texto: '3 meses' },
  { clave: 'anio', texto: 'Este año' },
];

export function periodo(clave, hoy) {
  const primero = `${hoy.slice(0, 7)}-01`;
  switch (clave) {
    case 'mes-pasado': return { desde: sumarMeses(primero, -1), hasta: sumarDias(primero, -1), etiqueta: 'Mes pasado' };
    case '3-meses': return { desde: sumarMeses(primero, -2), hasta: hoy, etiqueta: 'Últimos 3 meses' };
    case 'anio': return { desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy, etiqueta: 'Este año' };
    default: return { desde: primero, hasta: hoy, etiqueta: 'Este mes' };
  }
}

export function filtrar(trans, { desde, hasta, negocioId = null } = {}) {
  return (trans || []).filter((t) => t
    && (!desde || t.fecha >= desde) && (!hasta || t.fecha <= hasta)
    && (!negocioId || t.negocioId === negocioId));
}

export function totales(trans) {
  let ingresos = 0; let gastos = 0;
  for (const t of trans || []) { if (t.tipo === 'ingreso') ingresos += t.valor; else if (t.tipo === 'gasto') gastos += t.valor; }
  return { ingresos, gastos, neto: ingresos - gastos };
}

export function porCategoria(trans, tipo = 'gasto') {
  const m = new Map();
  for (const t of trans || []) if (t.tipo === tipo) m.set(t.categoriaId ?? null, (m.get(t.categoriaId ?? null) || 0) + t.valor);
  return [...m].map(([categoriaId, valor]) => ({ categoriaId, valor })).sort((a, b) => b.valor - a.valor);
}

export function porNegocio(trans) {
  const m = new Map();
  for (const t of trans || []) {
    const f = m.get(t.negocioId) || { negocioId: t.negocioId, ingresos: 0, gastos: 0, neto: 0 };
    if (t.tipo === 'ingreso') f.ingresos += t.valor; else if (t.tipo === 'gasto') f.gastos += t.valor;
    f.neto = f.ingresos - f.gastos;
    m.set(t.negocioId, f);
  }
  return [...m.values()].sort((a, b) => b.neto - a.neto);
}

export function porMes(trans, desde, hasta) {
  const filas = new Map();
  for (let d = `${desde.slice(0, 7)}-01`; d.slice(0, 7) <= hasta.slice(0, 7); d = sumarMeses(d, 1)) {
    filas.set(d.slice(0, 7), { mes: d.slice(0, 7), ingresos: 0, gastos: 0 });
  }
  for (const t of trans || []) {
    const f = filas.get(String(t.fecha).slice(0, 7));
    if (!f) continue;
    if (t.tipo === 'ingreso') f.ingresos += t.valor; else if (t.tipo === 'gasto') f.gastos += t.valor;
  }
  return [...filas.values()];
}
