// Perfiles de la guía y reglas de «qué se muestra». Módulo puro, sin DOM.
import { modulosEfectivos } from '../data/esquema.js';

export const PERFILES_GUIA = [
  { id: 'conductor', nombre: 'Conductor', emoji: '🚗', texto: 'Manejo carro o moto', sub: 'taxi, plataforma, domicilios', categorias: ['cat-carreras', 'cat-gasolina', 'cat-lavado', 'cat-peajes', 'cat-soat', 'cat-mantenimiento'], fijos: [{ emoji: '🚗', nombre: 'Cuota del carro o moto', categoriaId: 'cat-transporte' }] },
  { id: 'empleado', nombre: 'Empleado o pensionado', emoji: '👔', texto: 'Soy empleado/a o pensionado/a', sub: 'sueldo o pensión', categorias: ['cat-sueldo', 'cat-pension', 'cat-mercado', 'cat-colegio', 'cat-medicamentos'], fijos: [] },
  { id: 'gastos', nombre: 'Gastos del hogar', emoji: '📒', texto: 'Solo quiero controlar mis gastos', sub: 'sin negocio ni préstamos', categorias: ['cat-mercado', 'cat-colegio', 'cat-medicamentos', 'cat-hormiga'], fijos: [] },
];

export const CATEGORIAS_PERFIL = [
  { id: 'cat-carreras', emoji: '🚕', nombre: 'Carreras', tipo: 'ingreso' },
  { id: 'cat-gasolina', emoji: '⛽', nombre: 'Gasolina', tipo: 'gasto' },
  { id: 'cat-lavado', emoji: '🧽', nombre: 'Lavado', tipo: 'gasto' },
  { id: 'cat-peajes', emoji: '🛣️', nombre: 'Peajes', tipo: 'gasto' },
  { id: 'cat-soat', emoji: '📄', nombre: 'SOAT', tipo: 'gasto' },
  { id: 'cat-mantenimiento', emoji: '🔧', nombre: 'Mantenimiento', tipo: 'gasto' },
  { id: 'cat-sueldo', emoji: '💵', nombre: 'Sueldo', tipo: 'ingreso' },
  { id: 'cat-pension', emoji: '🧓', nombre: 'Pensión', tipo: 'ingreso' },
  { id: 'cat-mercado', emoji: '🛒', nombre: 'Mercado', tipo: 'gasto' },
  { id: 'cat-colegio', emoji: '🎒', nombre: 'Colegio y útiles', tipo: 'gasto' },
  { id: 'cat-medicamentos', emoji: '💊', nombre: 'Medicamentos', tipo: 'gasto' },
  { id: 'cat-hormiga', emoji: '🐜', nombre: 'Gastos hormiga', tipo: 'gasto' },
];

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const vivos = (l) => (Array.isArray(l) ? l : []).filter((x) => x && !x.deleted);

// Categorías del perfil que faltan. Una borrada con ese id se devuelve para volver a fijarla.
export function categoriasACrear(idsPerfil, categoriasExistentes) {
  const todas = Array.isArray(categoriasExistentes) ? categoriasExistentes : [];
  const vivas = vivos(todas);
  const quiere = new Set();
  for (const p of PERFILES_GUIA) if ((idsPerfil || []).includes(p.id)) p.categorias.forEach((c) => quiere.add(c));
  return CATEGORIAS_PERFIL.filter((c) => quiere.has(c.id)
    && !vivas.some((x) => x.id === c.id || (x.tipo === c.tipo && norm(x.nombre) === norm(c.nombre))));
}

export function perfilDeGuia(ids) {
  const s = ids || [];
  return ['conductor', 'empleado', 'gastos'].find((p) => s.includes(p)) || null;
}

const ORDEN_PERFIL = ['conductor', 'empleado', 'gastos'];
// C11: todos los perfiles marcados en la guía, en orden.
export function perfilesDeGuia(ids) {
  const s = ids || [];
  return ORDEN_PERFIL.filter((p) => s.includes(p));
}

// Perfiles guardados: ajustes.perfiles, o el único ajustes.perfil de antes.
export function perfilesDe(ajustes) {
  if (Array.isArray(ajustes?.perfiles) && ajustes.perfiles.length) return ajustes.perfiles.filter(Boolean);
  return [ajustes?.perfil].filter(Boolean);
}

// «Conductor · Gastos del hogar»
export const nombresPerfiles = (ids) => perfilesDeGuia(ids).map((id) => PERFILES_GUIA.find((p) => p.id === id)?.nombre).filter(Boolean).join(' · ');

export function usaNegocios(datos) {
  const mods = modulosEfectivos(datos?.ajustes, datos);
  return vivos(datos?.negocios).some((n) => n.id !== 'neg-personal' && (n.id !== 'neg-prestamos' || mods.has('prestamos')));
}

export function esTienda({ negocios, ajustes } = {}) {
  if (ajustes?.perfil === 'tienda') return true;
  return vivos(negocios).some((n) => n.id !== 'neg-personal' && /tienda|miscel|granero|abarrot|surti|minimercado|minimarket/.test(norm(n.nombre)));
}

export function palabrasCredito(datos) {
  return esTienda({ negocios: datos?.negocios, ajustes: datos?.ajustes })
    ? { singular: 'Fiado', plural: 'Fiados', porCobrar: 'Fiados por cobrar', saldada: 'Cuenta saldada' }
    : { singular: 'Venta a crédito', plural: 'Ventas a crédito', porCobrar: 'Ventas a crédito por cobrar', saldada: 'Cuenta saldada' };
}

// Nunca cambia el negocio de un registro existente.
export const negocioAlGuardar = (valor, existente, porDefecto = 'neg-personal') => valor || existente?.negocioId || porDefecto;

export const mostrarNegocio = (datos, existente) => !!(usaNegocios(datos) || (existente?.negocioId && existente.negocioId !== 'neg-personal'));
