// Metas de ahorro (pieza M). Módulo puro.
import { diasEntre, esFechaValida } from './fechas.js';

const vivos = (l) => (l || []).filter((x) => !x.deleted);

export function sumaAportes(meta, aportes) {
  return vivos(aportes).filter((a) => a.metaId === meta.id).reduce((s, a) => s + (a.valor || 0), 0);
}

// Lo que el usuario apartó «de verdad» en sus metas: se resta de lo libre sin mover plata entre cuentas.
export function apartadoMetas(metas, aportes) {
  const lista = [];
  for (const m of vivos(metas)) {
    if (m.apartar !== true || (m.estado !== 'activa' && m.estado !== 'cumplida')) continue;
    const valor = Math.max(0, sumaAportes(m, aportes));
    if (valor > 0) lista.push({ id: m.id, nombre: m.nombre, valor });
  }
  return { total: lista.reduce((s, x) => s + x.valor, 0), lista };
}

// Cuánto queda apartado por encima de la plata que hay (0 si alcanza).
export function excesoApartado(metas, aportes, disponible) {
  return Math.max(0, apartadoMetas(metas, aportes).total - Math.max(0, disponible));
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

// Estado que le toca a la meta según su avance. null = no cambia.
// Las metas ligadas a una cuenta no vuelven solas a «en curso» (gastar el saldo para comprar no la des-cumple).
export function cambioEstadoMeta(meta, cumplida, hoy) {
  if (meta.estado === 'activa' && cumplida) return { cambios: { estado: 'cumplida', fechaCumplida: hoy, celebrada: true }, celebrar: !meta.celebrada };
  if (meta.estado === 'cumplida' && !cumplida && !meta.cuentaId) return { cambios: { estado: 'activa', fechaCumplida: null, celebrada: true }, celebrar: false };
  return null;
}

// Cuánto se pasa de la meta un aporte (0 si no se pasa o si es retiro).
export function excesoAporte(objetivo, ahorradoSinEste, valor) {
  return valor > 0 ? Math.max(0, ahorradoSinEste + valor - objetivo) : 0;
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
