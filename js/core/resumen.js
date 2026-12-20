// Resumen semanal (pieza M). Módulo puro.
import { sumarDias, diaSemana } from './fechas.js';

export function semanaDe(fecha) {
  const desde = sumarDias(fecha, -((diaSemana(fecha) + 6) % 7)); // lunes
  return { desde, hasta: sumarDias(desde, 6) };
}

function salioDe(flujos) {
  return (flujos || []).reduce((s, f) => s + (f.valor < 0 ? -f.valor : 0), 0);
}

export function resumenSemanal({ flujos = [], transacciones = [], previo = null } = {}) {
  const entro = flujos.reduce((s, f) => s + (f.valor > 0 ? f.valor : 0), 0);
  const salio = salioDe(flujos);
  let gananciaNegocios = 0, intereses = 0;
  const gastos = new Map();
  for (const t of transacciones) {
    if (t.negocioId !== 'neg-personal') gananciaNegocios += t.tipo === 'ingreso' ? t.valor : -t.valor;
    if (t.tipo === 'ingreso' && t.categoriaId === 'cat-intereses') intereses += t.valor;
    if (t.tipo === 'gasto') gastos.set(t.categoriaId ?? null, (gastos.get(t.categoriaId ?? null) || 0) + t.valor);
  }
  let topCategoria = null;
  for (const [categoriaId, valor] of gastos) if (!topCategoria || valor > topCategoria.valor) topCategoria = { categoriaId, valor };
  const antes = previo ? salioDe(previo.flujos) : 0;
  return { entro, salio, neto: entro - salio, gananciaNegocios, intereses, topCategoria, cambioSalio: antes > 0 ? (salio - antes) / antes : null };
}
