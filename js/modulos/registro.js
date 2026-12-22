// Registro de módulos (puro: no importa store ni ui). Inicio, navegación, «+ Registrar», agenda, patrimonio,
// reportes y consejos solo leen este registro; cada módulo se declara en js/modulos/<id>.js.
import { modulosEfectivos } from '../data/esquema.js';
import { palabraClientes } from '../core/perfil.js';

const defs = new Map();

export function registrarModulo(def) {
  if (!def || !def.id) throw new Error('Módulo sin id');
  if (defs.has(def.id)) throw new Error(`El módulo «${def.id}» ya está registrado`);
  defs.set(def.id, { orden: 0, ...def });
}

export const modulos = () => [...defs.values()].sort((a, b) => a.orden - b.orden);
export const modulo = (id) => defs.get(id) || null;

// Un módulo roto no tumba a los demás; solo se anota (sin datos de clientes).
function seguro(nombre, fn, porDefecto) {
  try { return fn(); } catch (e) { console.error(`Módulo «${nombre}» falló:`, e?.message); return porDefecto; }
}

export function activos(datos) {
  const set = new Set(modulos().filter((m) => m.siempre).map((m) => m.id));
  for (const id of modulosEfectivos(datos.ajustes, datos)) set.add(id);
  for (const m of modulos()) if (m.activoCon && m.activoCon.some((x) => set.has(x))) set.add(m.id);
  return set;
}

const deActivos = (datos) => { const a = activos(datos); return modulos().filter((m) => a.has(m.id)); };
// Un módulo que solo corre por arrastre (p. ej. Préstamos por las ventas a crédito) no muestra pestaña, enlaces
// ni entradas propias: el usuario no lo escogió. Solo deja las entradas marcadas «conArrastre».
const elegidos = (datos) => { const e = modulosEfectivos(datos.ajustes, datos); return deActivos(datos).filter((m) => m.siempre || e.has(m.id)); };

export const usaClientes = (datos) => deActivos(datos).some((m) => m.usaClientes);

export function pestanas(datos) {
  const vistas = new Set();
  const out = [];
  for (const m of elegidos(datos)) {
    if (m.pestana && !vistas.has(m.pestana.id)) { vistas.add(m.pestana.id); out.push({ orden: m.orden, emoji: m.emoji, ...m.pestana }); }
  }
  if (usaClientes(datos) && !vistas.has('clientes')) out.push({ id: 'clientes', texto: palabraClientes(datos), emoji: '🙋', icono: 'clientes', ruta: 'clientes', orden: 15 });
  return out.sort((a, b) => a.orden - b.orden);
}

// Los botones fijos de abajo (Anotar va aparte, al centro). Cada uno reúne pantallas que se cambian con pestañas.
export function secciones(datos) {
  const p = pestanas(datos);
  // Clientes va de última: el negocio abre en lo suyo.
  const negocio = p.filter((x) => x.id !== 'deudas' && x.id !== 'metas').sort((a, b) => (a.id === 'clientes') - (b.id === 'clientes'));
  // Quien presta servicios y no tiene productos no abre en un inventario vacío.
  if (!(datos.productos || []).some((x) => !x.deleted)) negocio.sort((a, b) => (b.id === 'servicios') - (a.id === 'servicios'));
  const soloPresta = negocio[0]?.id === 'prestamos' && negocio.every((x) => x.id === 'prestamos' || x.id === 'clientes');
  // A quien solo lleva lo personal nadie le debe: «Me deben» aparece cuando hay negocio, préstamos o servicios.
  const leDeben = negocio.length > 0 || ['prestamos', 'serviciosPrestados', 'comisiones'].some((c) => (datos[c] || []).some((x) => !x.deleted));
  return [
    { id: 'inicio', texto: 'Inicio', icono: 'inicio', ruta: 'inicio', tabs: [] },
    { id: 'pendientes', texto: 'Pendientes', icono: 'calendario', ruta: 'agenda', tabs: [{ id: 'agenda', texto: 'Por pagar', ruta: 'agenda' }, ...(leDeben ? [{ id: 'quien-debe', texto: 'Me deben', ruta: 'quien-debe' }] : [])] },
    { id: 'plata', texto: 'Mi plata', icono: 'cuentas', ruta: 'cuentas', tabs: [
      { id: 'cuentas', texto: 'Cuentas', ruta: 'cuentas' }, { id: 'movimientos', texto: 'Movimientos', ruta: 'movimientos' },
      ...p.filter((x) => x.id === 'deudas'), { id: 'reportes', texto: 'Reportes', ruta: 'reportes' }] },
    negocio.length
      ? { id: 'negocio', texto: soloPresta ? 'Préstamos' : 'Mi negocio', icono: soloPresta ? 'prestamos' : 'negocio', ruta: negocio[0].ruta, tabs: negocio }
      : { id: 'metas', texto: 'Metas', icono: 'metas', ruta: 'metas', tabs: [{ id: 'metas', texto: 'Metas', ruta: 'metas' }] },
  ];
}

export function enlaces(datos) {
  return elegidos(datos).flatMap((m) => (m.enlaces || []).filter((e) => !e.si || e.si(datos)).map((e) => ({ ...e, modulo: m.id })));
}

export function entradasRegistrar(datos) {
  const e = new Set(elegidos(datos).map((m) => m.id));
  return deActivos(datos)
    .map((m) => (e.has(m.id)
      ? { modulo: m, entradas: (m.registrar || []).filter((x) => !x.si || x.si(datos)) }
      : { modulo: { ...m, nombre: m.nombreArrastre || m.nombre }, entradas: (m.registrar || []).filter((x) => x.conArrastre && (!x.si || x.si(datos))) }))
    .filter((g) => g.entradas.length);
}

export function bloquesInicio(datos) {
  return deActivos(datos)
    .flatMap((m) => (m.bloques || []).map((b) => ({ ...b, modulo: m.id })))
    .sort((a, b) => a.orden - b.orden);
}

export function itemsFecha(datos, { desde, hasta, hoy }) {
  const out = [];
  // `avisaSiempre`: apagar la sección la esconde del menú, pero lo que vence se sigue avisando.
  const a = activos(datos);
  for (const m of modulos()) {
    if (!m.fechas || !(a.has(m.id) || m.avisaSiempre)) continue;
    for (const it of seguro(m.id, () => m.fechas(datos, { desde, hasta, hoy }) || [], [])) out.push({ modulo: m.id, ...it });
  }
  return out.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : String(a.titulo).localeCompare(String(b.titulo), 'es')));
}

// Patrimonio y transacciones miran TODOS los módulos: apagar uno solo lo oculta, no cambia lo que tienes o debes.
export function aportesPatrimonio(datos, hoy) {
  const tienes = [], debes = [];
  for (const m of modulos()) {
    if (!m.patrimonio) continue;
    const r = seguro(m.id, () => m.patrimonio(datos, hoy), null);
    if (r) { tienes.push(...(r.tienes || [])); debes.push(...(r.debes || [])); }
  }
  return { tienes, debes };
}

export function transacciones(datos, desde, hasta) {
  return modulos().flatMap((m) => (m.transacciones ? seguro(m.id, () => m.transacciones(datos, desde, hasta) || [], []) : []));
}

export function consejosModulos(datos, hoy) {
  return deActivos(datos).flatMap((m) => (m.consejos ? seguro(m.id, () => m.consejos(datos, hoy) || [], []) : []));
}


export async function ejecutar(item, clave) {
  const m = modulo(item.modulo);
  if (!m || !m.ejecutar) throw new Error('Nadie maneja esta acción');
  await m.ejecutar(clave, item);
}

// Abre la edición de un registro (desde el detalle de una cuenta). false si nadie lo maneja.
export async function abrirRef(ref) {
  for (const m of modulos()) {
    const f = m.editar && m.editar[ref.col];
    if (f) { await f(ref.id); return true; }
  }
  return false;
}

export function _reiniciar() { defs.clear(); }
