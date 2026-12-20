// Metas de ahorro (pieza M). Módulo puro.
import { diasEntre, esFechaValida } from './fechas.js';

const vivos = (l) => (l || []).filter((x) => !x.deleted);

export function sumaAportes(meta, aportes) {
  return vivos(aportes).filter((a) => a.metaId === meta.id).reduce((s, a) => s + (a.valor || 0), 0);
}

export function progresoMeta(meta, aportes, saldoCuenta, hoy) {
  const ahorrado = meta.cuentaId ? (saldoCuenta || 0) : sumaAportes(meta, aportes);
  const falta = Math.max(0, meta.objetivo - ahorrado);
  const porcentaje = meta.objetivo > 0 ? Math.min(1, Math.max(0, ahorrado / meta.objetivo)) : 0;
  const cumplida = ahorrado >= meta.objetivo;
  const diasRestantes = meta.fechaObjetivo ? diasEntre(hoy, meta.fechaObjetivo) : null;
  let porSemana = null, porMes = null, vencida = false;
  if (diasRestantes !== null) {
    if (falta === 0) { porSemana = 0; porMes = 0; }
    else if (diasRestantes <= 0) { vencida = true; porSemana = falta; porMes = falta; }
    else {
      porSemana = Math.ceil(falta / (diasRestantes / 7));
      porMes = Math.ceil(falta / (diasRestantes / 30.4375));
    }
  }
  return { ahorrado, falta, porcentaje, cumplida, diasRestantes, porSemana, porMes, vencida };
}

export function validarMeta(m) {
  const errores = {};
  if (!String(m.nombre || '').trim()) errores.nombre = 'Ponle un nombre a tu meta';
  if (!Number.isInteger(m.objetivo) || m.objetivo < 1) errores.objetivo = 'Escribe cuánto quieres ahorrar';
  if (m.fechaObjetivo && !esFechaValida(m.fechaObjetivo)) errores.fechaObjetivo = 'Fecha no válida';
  return { ok: Object.keys(errores).length === 0, errores };
}

// ahorrado = lo que ya lleva la meta (para no permitir retirar de más)
export function validarAporte(a, ahorrado, hoy) {
  const errores = {};
  if (!a.metaId) errores.metaId = 'Elige una meta';
  if (!Number.isInteger(a.valor) || a.valor === 0) errores.valor = 'Escribe un valor';
  else if (a.valor < 0 && ahorrado + a.valor < 0) errores.valor = 'No puedes retirar más de lo que ahorraste';
  if (!esFechaValida(a.fecha)) errores.fecha = 'Fecha no válida';
  else if (hoy && a.fecha > hoy) errores.fecha = 'La fecha no puede ser futura';
  return { ok: Object.keys(errores).length === 0, errores };
}

// La meta que sale en inicio: la destacada activa o la activa más cercana a cumplirse.
export function metaParaInicio(metas, calc /* (meta) => progreso */) {
  const activas = vivos(metas).filter((m) => m.estado === 'activa');
  const d = activas.find((m) => m.destacada);
  if (d) return d;
  let mejor = null, mp = -1;
  for (const m of activas) { const p = calc(m).porcentaje; if (p > mp) { mp = p; mejor = m; } }
  return mejor;
}
