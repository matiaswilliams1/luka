// Registro de módulos (puro: no importa store ni ui). Inicio, navegación, «+ Registrar», agenda, patrimonio,
// reportes, consejos y logros solo leen este registro; cada módulo se declara en js/modulos/<id>.js.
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

export function enlaces(datos) {
  return elegidos(datos).flatMap((m) => (m.enlaces || []).map((e) => ({ ...e, modulo: m.id })));
}

export function entradasRegistrar(datos) {
  const e = new Set(elegidos(datos).map((m) => m.id));
  return deActivos(datos)
    .map((m) => (e.has(m.id)
      ? { modulo: m, entradas: m.registrar || [] }
      : { modulo: { ...m, nombre: m.nombreArrastre || m.nombre }, entradas: (m.registrar || []).filter((x) => x.conArrastre) }))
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

// Patrimonio, transacciones y logros miran TODOS los módulos: apagar uno solo lo oculta, no cambia lo que tienes o debes.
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

export const definicionesLogros = () => modulos().flatMap((m) => m.logros || []);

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
