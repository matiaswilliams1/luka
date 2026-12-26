// Estado en memoria + persistencia en IndexedDB. Todo cambio se guarda en el aparato antes de avisar.
import { COLECCIONES, documentoVacio, migrar, nuevoId, ajustesPorDefecto, registrosDanados } from './esquema.js';
import { unirDocumentos, volverADocumento, sinCuentasRepetidas, traeAlgo } from './union.js';
import { hoy } from '../core/fechas.js';
import { conBitacora } from '../core/deudas.js';
import { FRECUENCIAS_REC } from '../core/recurrentes.js';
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
const borradosAqui = new Set(); // "col:id" que borró esta pestaña: su propio código sí puede volver a escribirlos
const oyentes = new Set();
const urls = new Map();

const ahora = () => new Date().toISOString();
// Marca de una edición: siempre posterior a la que tenía. Si el reloj del celular se atrasa (o el de otro va adelantado), al unir ganaría la versión vieja y corregir o borrar no haría nada.
const marca = (previa) => { const t = ahora(); return previa >= t ? new Date(Date.parse(previa) + 1).toISOString() : t; };
const validar = (col) => { if (!COLECCIONES.includes(col)) throw new Error('Colección desconocida'); };

function reconstruir() {
  // En el orden en que se crearon: al unir (Drive, copia, otra pestaña) el documento queda por identificador y las cuentas cambiarían de lugar.
  const porCreacion = (a, b) => { const x = a.createdAt || '', y = b.createdAt || ''; return x < y ? -1 : x > y ? 1 : 0; };
  cache = Object.fromEntries(COLECCIONES.map((c) => [c, doc.colecciones[c].filter((r) => !r.deleted).sort(porCreacion)]));
  cache.ajustes = doc.ajustes;
  Object.defineProperty(cache, 'memo', { value: {} }); // cuentas hechas de esta foto de los datos; una copia {...datos} no la hereda
  for (const c of ['pagos', 'pagosDeuda', 'comprasTarjeta', 'pagosTarjeta', 'ajustesExtracto']) Object.defineProperty(cache[c], 'memo', { value: new Map() }); // ver `recordado` en core/prestamos.js
}

function avisar(evento) {
  for (const fn of [...oyentes]) {
    try { fn(evento); } catch { /* un oyente roto no frena a los demás */ }
  }
}

let canal = null; // avisa a las otras pestañas del mismo perfil que hubo cambios guardados

// Guarda uniendo con lo que otra pestaña haya guardado mientras tanto (no se pisa a nadie).
// `quitar`: pendientes ya subidos [clave → updatedAt]; solo se quitan si siguen igual. `huella`: la del archivo de Drive que ya está incluido aquí.
async function persistir(quitar = null, avisarOtras = true, huella) {
  const r = await db.actualizarKv(bd, (guardado, pg) => {
    const unido = guardado && traeAlgo(guardado, doc) ? unirDocumentos(doc, migrar(guardado)) : doc;
    const pu = { ...pg, ...Object.fromEntries(pend) };
    if (quitar) for (const [k, v] of quitar) if (pu[k] === v) delete pu[k];
    return { unido, pu, pares: [['doc', unido], ['pendientes', pu], ...(huella === undefined ? [] : [['huella', huella]])] };
  });
  // Lo que cambió en esta pestaña mientras se guardaba se conserva: se une otra vez, nunca se reemplaza.
  if (r.unido !== doc) doc = unirDocumentos(doc, r.unido);
  for (const [k, v] of Object.entries(r.pu)) if (!pend.has(k)) pend.set(k, v);
  if (avisarOtras) { try { canal?.postMessage('cambio'); } catch { /* sin canal: no pasa nada */ } }
}

// Cómo devolver un registro a como está ahora, por si el celular no puede guardar el cambio que sigue.
function foto(col, id) {
  const clave = `${col}:${id}`, p = pend.get(clave);
  const r = col === 'ajustes' ? doc.ajustes : doc.colecciones[col].find((x) => x.id === id);
  const antes = r && { ...r };
  return () => {
    if (col === 'ajustes') doc.ajustes = antes;
    else {
      const lista = doc.colecciones[col], i = lista.findIndex((x) => x.id === id);
      if (i >= 0) lista.splice(i, 1, ...(antes ? [antes] : []));
    }
    if (p) pend.set(clave, p); else pend.delete(clave);
  };
}

// Si no se pudo guardar (celular lleno), la memoria vuelve a como estaba: si no, lo que «no se guardó» aparecería después, o doble.
async function confirmarCambio(evento, fotos = []) {
  try { await persistir(); }
  catch (e) { for (const devolver of fotos) devolver(); reconstruir(); throw e; }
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
  const m = marca(previa?.updatedAt);
  if (previa) Object.assign(previa, { deleted: false, updatedAt: m });
  else lista.push({ id: fecha, createdAt: t, updatedAt: m, deleted: false });
  pend.set('actividad:' + fecha, m);
}

export async function crear(col, campos) {
  validar(col);
  const t = ahora();
  const r = { ...campos, id: campos.id || nuevoId(), createdAt: t, updatedAt: t, deleted: false };
  const fotos = [foto(col, r.id), foto('actividad', hoy())];
  doc.colecciones[col].push(r);
  pend.set(`${col}:${r.id}`, t);
  const anoto = CON_ACTIVIDAD.includes(col); // en el aviso: la persona anotó algo nuevo o cobró, y suena (ui/sonidos.js)
  if (anoto) anotarActividad(hoy());
  await confirmarCambio({ col, tipo: 'crear', anoto }, fotos);
  return r;
}

// Para ids fijos (logros, historial, ajustes de extracto, negocios de la guía): crea o, si ya existe (aunque esté borrado), actualiza y revive.
export async function fijar(col, id, campos) {
  validar(col);
  let r = doc.colecciones[col].find((x) => x.id === id);
  const t = marca(r?.updatedAt), fotos = [foto(col, id), foto('actividad', hoy())];
  const existia = !!r;
  if (r) Object.assign(r, campos, { id, createdAt: r.createdAt, updatedAt: t, deleted: false });
  else { r = { ...campos, id, createdAt: t, updatedAt: t, deleted: false }; doc.colecciones[col].push(r); }
  pend.set(`${col}:${id}`, t);
  if (CON_ACTIVIDAD.includes(col)) anotarActividad(hoy());
  await confirmarCambio({ col, tipo: existia ? 'actualizar' : 'crear', anoto: !existia && CON_ACTIVIDAD.includes(col) }, fotos);
  return r;
}

export async function actualizar(col, id, cambios) {
  validar(col);
  const r = doc.colecciones[col].find((x) => x.id === id);
  if (!r) throw new Error('Registro no encontrado');
  // Borrado en otra pestaña o celular: no se finge que se guardó.
  if (r.deleted && cambios.deleted === undefined && col !== 'fotos' && !borradosAqui.has(`${col}:${id}`)) {
    avisar({ col, tipo: 'ya-borrado' });
    throw new Error('Esto ya se había borrado');
  }
  const t = marca(r.updatedAt), fotos = [foto(col, id), foto('actividad', hoy())];
  const cambiaEstado = cambios.estado && cambios.estado !== r.estado && CON_ACTIVIDAD.includes(col);
  if (cambiaEstado) anotarActividad(hoy()); // cobrar lo que estaba por cobrar también es anotar
  Object.assign(r, col === 'deudas' ? conBitacora(r, cambios, t) : cambios, { id, createdAt: r.createdAt, updatedAt: t });
  pend.set(`${col}:${id}`, r.updatedAt);
  await confirmarCambio({ col, tipo: 'actualizar', anoto: cambiaEstado && cambios.estado.startsWith('cobrad') }, fotos);
  return r;
}

export async function borrar(col, id) {
  validar(col);
  const r = doc.colecciones[col].find((x) => x.id === id);
  if (!r) return;
  const fotos = [foto(col, id)];
  r.deleted = true;
  borradosAqui.add(`${col}:${id}`);
  r.updatedAt = marca(r.updatedAt);
  pend.set(`${col}:${id}`, r.updatedAt);
  await confirmarCambio({ col, tipo: 'borrar' }, fotos);
  if (col === 'fotos' && !r.driveId && blobsLocales.has(id)) await quitarFoto(id); // nunca subió: no queda copia en ningún lado
}

export async function guardarAjustes(cambios) {
  const fotos = [foto('ajustes', 'ajustes')];
  doc.ajustes = { ...doc.ajustes, ...cambios, updatedAt: marca(doc.ajustes.updatedAt) };
  pend.set('ajustes:ajustes', doc.ajustes.updatedAt);
  await confirmarCambio({ col: 'ajustes', tipo: 'ajustes' }, fotos);
  return doc.ajustes;
}

export async function registrarActividad(fecha = hoy()) {
  const antes = pend.get('actividad:' + fecha), fotos = [foto('actividad', fecha)];
  anotarActividad(fecha);
  if (pend.get('actividad:' + fecha) !== antes) await confirmarCambio({ col: 'actividad', tipo: 'crear' }, fotos);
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

// Valores que la app nunca guarda (archivo alterado): decimales, gigantes o negativos donde no van.
const CIFRAS = ['valor', 'saldoInicial', 'entregado', 'totalDevolver', 'arrastre', 'valorCuota', 'totalPagar', 'recibido', 'saldoCapital', 'cupo', 'cuotaManejo', 'pagoMinimo', 'pagoTotal', 'objetivo', 'unidades'];
const imposible = (col, r) => CIFRAS.some((k) => {
  const v = r?.[k];
  if (typeof v !== 'number') return false;
  if (k === 'unidades') return !(Math.abs(v) <= Number.MAX_SAFE_INTEGER);
  return !Number.isSafeInteger(v) || (v < 0 && k !== 'saldoInicial' && col !== 'aportesMeta');
})
  || (col === 'tarjetas' && ![r, ...(r.cortesAnteriores || [])].every((x) => [x?.diaCorte, x?.diaPago].every((d) => Number.isInteger(d) && d >= 1 && d <= 31)))
  || (col === 'recurrentes' && !FRECUENCIAS_REC.includes(r.frecuencia))
  || (r.partes != null && !(Array.isArray(r.partes) && r.partes.every((x) => Number.isFinite(x?.porcentaje))));

// Con otra marca de tiempo (año 9999, un texto), corregir o borrar nunca le ganaría a lo que trajo la copia.
const marcaMala = (u) => u != null && !(/^[0-8]\d{3}-\d\d-\d\dT[\d:.]+Z$/.test(u) && Date.parse(u) >= 0);
// Estos dos cuentan también en lo borrado: la foto borrada se le pide a Drive por su identificador.
const enganoso = (col, r) => marcaMala(r.updatedAt) || (col === 'fotos' && r.driveId != null && !/^[\w-]{10,}$/.test(r.driveId));

function validarCopia(copia) {
  if (!copia || copia.app !== 'luka') throw new Error('Ese archivo no es una copia de Luka$');
  const raros = Object.entries(copia.colecciones || {}).reduce((n, [col, l]) => n + (Array.isArray(l) ? l.filter((r) => r && (enganoso(col, r) || (!r.deleted && imposible(col, r)))).length : 0), marcaMala(copia.ajustes?.updatedAt) ? 1 : 0);
  const danados = registrosDanados(copia) || raros;
  if (danados) throw new Error(`Esa copia de Luka$ tiene ${danados} ${danados === 1 ? 'registro dañado' : 'registros dañados'}. No se cargó nada: usa otra copia.`);
  return migrar(copia);
}

// Qué pasaría al volver a como estaba en la copia (no cambia nada).
export function compararCopia(copia) {
  const c = validarCopia(copia);
  const { cambios, traeViejo, doc: queda } = volverADocumento(doc, c, copia.ajustes || {});
  const fuera = new Set([...queda.colecciones.clientes, ...queda.colecciones.productos].filter((r) => r.deleted).map((r) => r.id));
  const fotos = doc.colecciones.fotos.filter((f) => !f.deleted && (fuera.has(f.clienteId) || fuera.has(f.productoId))).length;
  return { cambios, traeViejo, fotos };
}

// Reemplaza el documento y sus pendientes de una sola vez; si no se puede guardar, queda como estaba.
async function reemplazar(nuevo, tipo) {
  const antes = doc, pendAntes = new Map(pend);
  for (const col of COLECCIONES) {
    const previos = new Map(antes.colecciones[col].map((r) => [r.id, JSON.stringify(r)]));
    for (const r of nuevo.colecciones[col]) if (previos.get(r.id) !== JSON.stringify(r)) pend.set(`${col}:${r.id}`, r.updatedAt);
  }
  if (JSON.stringify(nuevo.ajustes) !== JSON.stringify(antes.ajustes)) pend.set('ajustes:ajustes', nuevo.ajustes.updatedAt);
  doc = nuevo;
  try { await persistir(); } catch (e) { doc = antes; pend = pendAntes; throw e; }
  reconstruir();
  avisar({ col: null, tipo });
}

export async function volverACopia(copia) {
  const c = validarCopia(copia);
  const { doc: nuevo, cambios } = volverADocumento(doc, c, copia.ajustes || {});
  await reemplazar(nuevo, 'volver');
  return { cambios };
}

export async function importarCopia(copia) {
  const c = validarCopia(copia);
  delete c.ajustes.calendario; // igual que al volver: es de la cuenta de Google de quien hizo la copia, y los cobros irían a dar allá
  const antes = doc;
  const unido = unirDocumentos(sinCuentasRepetidas(antes, c), c);
  conservarEscrito(unido.ajustes, copia.ajustes || {});
  let nuevos = 0;
  for (const col of COLECCIONES) {
    const previos = new Set(antes.colecciones[col].map((r) => r.id));
    nuevos += unido.colecciones[col].filter((r) => !previos.has(r.id)).length;
  }
  const sinPoner = new Set(antes.colecciones.cuentas.filter((r) => r.saldoPorPoner).map((r) => r.id));
  nuevos += unido.colecciones.cuentas.filter((r) => sinPoner.has(r.id) && !r.saldoPorPoner).length; // recuperó su saldo
  await reemplazar(unido, 'importar');
  return { nuevos };
}

// Lo anotado «sin cuenta» pasa a la cuenta de Google con la que se entró. Su base se borra solo cuando ya quedó guardado allá.
export async function traerSinCuenta() {
  const b = await db.abrir('local');
  try {
    const d = await db.leer(b, 'kv', 'doc');
    if (d) {
      for (const id of await db.claves(b, 'fotos')) await guardarBlobFoto(id, await db.leer(b, 'fotos', id));
      await importarCopia(d);
    }
    await db.borrarBase(b, 'local');
  } finally { b.close(); }
}

export async function borrarDatosDeEsteAparato() {
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls.clear();
  await db.borrarBase(bd, perfilActual);
  // El borrador de la guía guarda saldos escritos: sin esto reaparecerían.
  try { Object.keys(localStorage).filter((k) => k.startsWith('luka.guia.') || k === 'luka.ultimaSync').forEach((k) => localStorage.removeItem(k)); } catch { /* sin almacenamiento */ }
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

export async function limpiarPendientes(instantanea, huella = null) {
  for (const [k, v] of instantanea) if (pend.get(k) === v) pend.delete(k);
  await persistir(instantanea, true, huella);
}

// Huella del archivo de Drive cuyo contenido ya está en estos datos. Vive junto a ellos: si se borran, se vuelve a bajar todo.
export const huellaDrive = async () => (await db.leer(bd, 'kv', 'huella')) || null;
