// Unión de documentos por registro (módulo puro). Gana el updatedAt más reciente; nunca se pierde un id.
import { COLECCIONES, VERSION_ESQUEMA, FECHA_FABRICA } from './esquema.js';
import { unirEdiciones } from '../core/deudas.js';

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

const NO_SON_DATOS = new Set(['categorias', 'negocios', 'fotos', 'actividad', 'logros', 'historial']); // los crea la app o la guía
export const tieneDatos = (doc) => COLECCIONES.some((c) => !NO_SON_DATOS.has(c) && doc.colecciones?.[c]?.length);

// Gana el bloque más reciente, pero las claves que solo trae el otro (módulos, guía, calendario) se conservan.
// Si un lado no tiene datos propios (celular nuevo, «Saltar» la guía), mandan los ajustes del que sí tiene.
function unirAjustes(a, b, datosA, datosB) {
  if (datosA !== datosB && a && b) {
    const [vacio, lleno] = datosA ? [b, a] : [a, b];
    const u = { ...vacio, ...lleno, updatedAt: [a.updatedAt || '', b.updatedAt || ''].sort().pop() };
    if (!lleno.modulos) delete u.modulos; // copia vieja: las secciones se deducen de sus datos
    return u;
  }
  const g = unirRegistros(a, b);
  const p = g === a ? b : a;
  return { ...(p || {}), ...(g || {}) };
}

export function unirDocumentos(local, remoto) {
  const colecciones = {};
  // También las colecciones desconocidas (de una versión futura): nunca se pierden al unir.
  const nombres = new Set(COLECCIONES);
  for (const doc of [local, remoto]) for (const [c, l] of Object.entries(doc.colecciones || {})) if (Array.isArray(l)) nombres.add(c);
  // Los pagos primero: unir una deuda editada en dos aparatos necesita los de ambos.
  for (const c of [...nombres].sort((x, y) => (y === 'pagosDeuda') - (x === 'pagosDeuda'))) {
    const mapa = new Map();
    for (const r of [...(local.colecciones?.[c] || []), ...(remoto.colecciones?.[c] || [])]) {
      const previo = mapa.get(r.id);
      mapa.set(r.id, (c === 'deudas' && previo && unirEdiciones(previo, r, colecciones.pagosDeuda)) || unirRegistros(previo, r));
    }
    colecciones[c] = [...mapa.values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  }
  return {
    app: 'luka',
    version: Math.max(local.version || 1, remoto.version || 1, VERSION_ESQUEMA),
    actualizado: [local.actualizado, remoto.actualizado, FECHA_FABRICA].filter(Boolean).sort().pop(),
    ajustes: unirAjustes(local.ajustes, remoto.ajustes, tieneDatos(local), tieneDatos(remoto)),
    colecciones,
  };
}
