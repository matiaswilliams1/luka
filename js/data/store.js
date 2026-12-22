// Estado en memoria + persistencia en IndexedDB. Todo cambio se guarda en el aparato antes de avisar.
import { COLECCIONES, documentoVacio, migrar, nuevoId, ajustesPorDefecto, registrosDanados } from './esquema.js';
import { unirDocumentos } from './union.js';
import { hoy } from '../core/fechas.js';
import { conBitacora } from '../core/deudas.js';
import * as db from './db.js';
import * as auth from './auth.js';
import * as drive from './drive.js';

// logros e historial NO cuentan como actividad (los crea la app sola).
const CON_ACTIVIDAD = [
  'cuentas', 'clientes', 'prestamos', 'pagos', 'movimientos',
  'recurrentes', 'productos', 'movInventario', 'servicios', 'serviciosPrestados', 'comisiones',
  'deudas', 'pagosDeuda', 'tarjetas', 'comprasTarjeta', 'pagosTarjeta', 'ajustesExtracto', 'metas', 'aportesMeta',
  'equipo', 'pagosEquipo', 'cierres',
];
let perfilActual = null;
let bd = null;
let doc = null;
let pend = new Map(); // "col:id" -> updatedAt
let blobsLocales = new Set(); // ids de fotos con archivo en este celular o computador
let cache = null;
const oyentes = new Set();
const urls = new Map();

const ahora = () => new Date().toISOString();
const validar = (col) => { if (!COLECCIONES.includes(col)) throw new Error('Colección desconocida'); };

function reconstruir() {
  cache = Object.fromEntries(COLECCIONES.map((c) => [c, doc.colecciones[c].filter((r) => !r.deleted)]));
  cache.ajustes = doc.ajustes;
}

function avisar(evento) {
  for (const fn of [...oyentes]) {
    try { fn(evento); } catch { /* un oyente roto no frena a los demás */ }
  }
}

let canal = null; // avisa a las otras pestañas del mismo perfil que hubo cambios guardados

// ¿Lo guardado trae algo que esta pestaña no tiene (registro nuevo o más reciente)? Si no, no se reordena nada.
function guardadoTraeAlgo(g) {
  for (const c of COLECCIONES) {
    const mios = new Map(doc.colecciones[c].map((r) => [r.id, r.updatedAt || '']));
    for (const r of g.colecciones?.[c] || []) if (!mios.has(r.id) || (r.updatedAt || '') > mios.get(r.id)) return true;
  }
  return (g.ajustes?.updatedAt || '') > (doc.ajustes?.updatedAt || '');
}

// Guarda uniendo con lo que otra pestaña haya guardado mientras tanto (no se pisa a nadie).
// `quitar`: pendientes ya subidos [clave → updatedAt]; solo se quitan si siguen igual.
async function persistir(quitar = null, avisarOtras = true) {
  const r = await db.actualizarKv(bd, (guardado, pg) => {
    const unido = guardado && guardadoTraeAlgo(guardado) ? unirDocumentos(doc, migrar(guardado)) : doc;
    const pu = { ...pg, ...Object.fromEntries(pend) };
    if (quitar) for (const [k, v] of quitar) if (pu[k] === v) delete pu[k];
    return { unido, pu, pares: [['doc', unido], ['pendientes', pu]] };
  });
  // Lo que cambió en esta pestaña mientras se guardaba se conserva: se une otra vez, nunca se reemplaza.
  if (r.unido !== doc) doc = unirDocumentos(doc, r.unido);
  for (const [k, v] of Object.entries(r.pu)) if (!pend.has(k)) pend.set(k, v);
  if (avisarOtras) { try { canal?.postMessage('cambio'); } catch { /* sin canal: no pasa nada */ } }
}

async function confirmarCambio(evento) {
  await persistir();
  reconstruir();
  avisar(evento);
}

// Otra pestaña guardó algo: se trae y se une a lo de esta.
async function alAvisoDeOtraPestana() {
  if (!bd || !doc) return;
  try {
    await persistir(null, false); // une con lo guardado; no re-avisa para no hacer bucle
    reconstruir();
    avisar({ col: null, tipo: 'remoto' });
  } catch { /* se verá en el próximo cambio */ }
}

export async function iniciar({ perfil }) {
  bd?.close();
  perfilActual = perfil;
  bd = await db.abrir(perfil);
  canal?.close();
  canal = typeof BroadcastChannel === 'function' ? new BroadcastChannel('luka-' + db.nombreBase(perfil)) : null;
  if (canal) { canal.onmessage = alAvisoDeOtraPestana; canal.unref?.(); }
  try { globalThis.navigator?.storage?.persist?.()?.catch?.(() => {}); } catch { /* el navegador decide; no bloquea el arranque */ }
  const guardado = await db.leer(bd, 'kv', 'doc');
  doc = guardado ? migrar(guardado) : documentoVacio();
  pend = new Map(Object.entries((await db.leer(bd, 'kv', 'pendientes')) || {}));
  blobsLocales = new Set(await db.claves(bd, 'fotos'));
  reconstruir();
  if (!guardado) await persistir();
  avisar({ col: null, tipo: 'carga' });
}

export const listo = () => doc !== null;
export const datos = () => cache;
export const listar = (col) => cache[col];
export const ajustes = () => doc.ajustes;
export const obtener = (col, id) => cache[col]?.find((r) => r.id === id) || null;
export function suscribir(fn) {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

function anotarActividad(fecha) {
  const lista = doc.colecciones.actividad;
  const t = ahora();
  const previa = lista.find((a) => a.id === fecha);
  if (previa && !previa.deleted) return;
  if (previa) Object.assign(previa, { deleted: false, updatedAt: t });
  else lista.push({ id: fecha, createdAt: t, updatedAt: t, deleted: false });
  pend.set('actividad:' + fecha, t);
}

export async function crear(col, campos) {
  validar(col);
  const t = ahora();
  const r = { ...campos, id: campos.id || nuevoId(), createdAt: t, updatedAt: t, deleted: false };
  doc.colecciones[col].push(r);
  pend.set(`${col}:${r.id}`, t);
  if (CON_ACTIVIDAD.includes(col)) anotarActividad(hoy());
  await confirmarCambio({ col, tipo: 'crear' });
  return r;
}

// Para ids fijos (logros, historial, ajustes de extracto, negocios de la guía): crea o, si ya existe (aunque esté borrado), actualiza y revive.
export async function fijar(col, id, campos) {
  validar(col);
  const t = ahora();
  let r = doc.colecciones[col].find((x) => x.id === id);
  const existia = !!r;
  if (r) Object.assign(r, campos, { id, createdAt: r.createdAt, updatedAt: t, deleted: false });
  else { r = { ...campos, id, createdAt: t, updatedAt: t, deleted: false }; doc.colecciones[col].push(r); }
  pend.set(`${col}:${id}`, t);
  if (CON_ACTIVIDAD.includes(col)) anotarActividad(hoy());
  await confirmarCambio({ col, tipo: existia ? 'actualizar' : 'crear' });
  return r;
}

export async function actualizar(col, id, cambios) {
  validar(col);
  const r = doc.colecciones[col].find((x) => x.id === id);
  if (!r) throw new Error('Registro no encontrado');
  const t = ahora();
  Object.assign(r, col === 'deudas' ? conBitacora(r, cambios, t) : cambios, { id, createdAt: r.createdAt, updatedAt: t });
  pend.set(`${col}:${id}`, r.updatedAt);
  await confirmarCambio({ col, tipo: 'actualizar' });
  return r;
}

export async function borrar(col, id) {
  validar(col);
  const r = doc.colecciones[col].find((x) => x.id === id);
  if (!r) return;
  r.deleted = true;
  r.updatedAt = ahora();
  pend.set(`${col}:${id}`, r.updatedAt);
  await confirmarCambio({ col, tipo: 'borrar' });
  if (col === 'fotos' && !r.driveId && blobsLocales.has(id)) await quitarFoto(id); // nunca subió: no queda copia en ningún lado
}

export async function guardarAjustes(cambios) {
  doc.ajustes = { ...doc.ajustes, ...cambios, updatedAt: ahora() };
  pend.set('ajustes:ajustes', doc.ajustes.updatedAt);
  await confirmarCambio({ col: 'ajustes', tipo: 'ajustes' });
  return doc.ajustes;
}

export async function registrarActividad(fecha = hoy()) {
  const antes = pend.get('actividad:' + fecha);
  anotarActividad(fecha);
  if (pend.get('actividad:' + fecha) !== antes) await confirmarCambio({ col: 'actividad', tipo: 'crear' });
}

export function pendientes() {
  return pend.size + fotosSinSubir().length;
}

// ---- Fotos ----
function fotosSinSubir() {
  return doc ? doc.colecciones.fotos.filter((f) => !f.deleted && !f.driveId && blobsLocales.has(f.id)) : [];
}

export async function guardarFoto(blob, { clienteId = null, productoId = null, tipo }) {
  const id = nuevoId();
  await guardarBlobFoto(id, blob);
  return crear('fotos', { id, clienteId, productoId, tipo, driveId: null });
}

export async function urlFoto(fotoId) {
  if (urls.has(fotoId)) return urls.get(fotoId);
  let blob = await blobFoto(fotoId);
  if (!blob) {
    const f = obtener('fotos', fotoId);
    const t = auth.token();
    if (!f?.driveId || !t || navigator.onLine === false) return null;
    try {
      blob = await drive.descargarFoto(t, f.driveId);
      await guardarBlobFoto(fotoId, blob);
    } catch { return null; }
  }
  const u = URL.createObjectURL(blob);
  urls.set(fotoId, u);
  return u;
}

export const blobFoto = async (id) => (await db.leer(bd, 'fotos', id)) || null;

export async function guardarBlobFoto(id, blob) {
  await db.escribir(bd, 'fotos', [[id, blob]]);
  blobsLocales.add(id);
  const u = urls.get(id);
  if (u) { URL.revokeObjectURL(u); urls.delete(id); }
}

export const fotosPorSubir = async () => fotosSinSubir();

// Fotos borradas cuyo archivo (en Drive o en este celular o computador) aún no se ha quitado.
export const fotosPorQuitar = () => (doc ? doc.colecciones.fotos.filter((f) => f.deleted && ((f.driveId && !f.driveBorrado) || blobsLocales.has(f.id))) : []);

export async function quitarFoto(id) {
  await db.quitar(bd, 'fotos', id);
  blobsLocales.delete(id);
  const u = urls.get(id);
  if (u) { URL.revokeObjectURL(u); urls.delete(id); }
  await actualizar('fotos', id, { driveBorrado: true });
}

// ---- Copias ----
export const exportarCopia = () => ({ ...structuredClone(doc), actualizado: ahora() });

// Al cargar una copia, un valor de fábrica (o una sección apagada) no pisa lo que la persona escribió en ella.
function conservarEscrito(unidos, copia) {
  const fabrica = ajustesPorDefecto();
  let cambio = false;
  for (const k of Object.keys(fabrica)) {
    if (k === 'updatedAt' || copia[k] === undefined) continue;
    if (JSON.stringify(unidos[k]) === JSON.stringify(fabrica[k]) && JSON.stringify(copia[k]) !== JSON.stringify(fabrica[k])) { unidos[k] = copia[k]; cambio = true; }
  }
  for (const [k, v] of Object.entries(copia.modulos || {})) {
    if (v === true && unidos.modulos && unidos.modulos[k] !== true) { unidos.modulos = { ...unidos.modulos, [k]: true }; cambio = true; }
  }
  if (cambio) unidos.updatedAt = ahora();
}

export async function importarCopia(copia) {
  if (!copia || copia.app !== 'luka') throw new Error('Ese archivo no es una copia de Luka$');
  const danados = registrosDanados(copia);
  if (danados) throw new Error(`Esa copia de Luka$ tiene ${danados} ${danados === 1 ? 'registro dañado' : 'registros dañados'}. No se cargó nada: usa otra copia.`);
  const antes = doc;
  const unido = unirDocumentos(antes, migrar(copia));
  conservarEscrito(unido.ajustes, copia.ajustes || {});
  let nuevos = 0;
  for (const c of COLECCIONES) {
    const previos = new Map(antes.colecciones[c].map((r) => [r.id, JSON.stringify(r)]));
    for (const r of unido.colecciones[c]) {
      if (!previos.has(r.id)) nuevos++;
      if (previos.get(r.id) !== JSON.stringify(r)) pend.set(`${c}:${r.id}`, r.updatedAt);
    }
  }
  if (JSON.stringify(unido.ajustes) !== JSON.stringify(antes.ajustes)) pend.set('ajustes:ajustes', unido.ajustes.updatedAt);
  doc = unido;
  await confirmarCambio({ col: null, tipo: 'remoto' });
  return { nuevos };
}

export async function borrarDatosDeEsteAparato() {
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls.clear();
  await db.borrarBase(bd, perfilActual);
  bd = null; doc = null; cache = null; pend = new Map(); blobsLocales = new Set();
}

// ---- Uso interno de sync.js ----
export const documento = () => doc;
export const instantaneaPendientes = () => new Map(pend);

// Une lo recibido con lo que haya cambiado en el aparato mientras tanto, para no perder ediciones.
export async function aplicarRemoto(docUnido) {
  doc = unirDocumentos(doc, migrar(docUnido));
  await confirmarCambio({ col: null, tipo: 'remoto' });
}

export async function limpiarPendientes(instantanea) {
  for (const [k, v] of instantanea) if (pend.get(k) === v) pend.delete(k);
  await persistir(instantanea);
}
