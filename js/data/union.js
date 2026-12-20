// Unión de documentos por registro (módulo puro). Gana el updatedAt más reciente; nunca se pierde un id.
import { COLECCIONES, VERSION_ESQUEMA, FECHA_FABRICA } from './esquema.js';

function estable(v) {
  return JSON.stringify(v, (k, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : x);
}

export function unirRegistros(a, b) {
  if (!a) return b;
  if (!b) return a;
  const ua = a.updatedAt || '';
  const ub = b.updatedAt || '';
  if (ua !== ub) return ua > ub ? a : b;
  if (!!a.deleted !== !!b.deleted) return a.deleted ? a : b;
  return estable(a) >= estable(b) ? a : b;
}

export function unirDocumentos(local, remoto) {
  const colecciones = {};
  for (const c of COLECCIONES) {
    const mapa = new Map();
    for (const r of [...(local.colecciones?.[c] || []), ...(remoto.colecciones?.[c] || [])]) {
      mapa.set(r.id, unirRegistros(mapa.get(r.id), r));
    }
    colecciones[c] = [...mapa.values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  }
  return {
    app: 'luka',
    version: Math.max(local.version || 1, remoto.version || 1, VERSION_ESQUEMA),
    actualizado: [local.actualizado, remoto.actualizado, FECHA_FABRICA].filter(Boolean).sort().pop(),
    ajustes: unirRegistros(local.ajustes, remoto.ajustes) || {},
    colecciones,
  };
}
