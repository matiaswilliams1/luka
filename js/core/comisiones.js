// Comisiones: lo que gano por referir o intermediar. Módulo puro.
import { esFechaValida } from './fechas.js';

const vivos = (l) => (l || []).filter((x) => x && !x.deleted);
const esEntero = (n) => Number.isInteger(n);
const enRango = (f, desde, hasta) => !(desde && f < desde) && !(hasta && f > hasta);

export function calcularComision({ base, porcentaje }) {
  if (!Number.isFinite(base) || !Number.isFinite(porcentaje) || base <= 0 || porcentaje <= 0) return null;
  return Math.round(base * porcentaje / 100);
}

export function validarComision(c) {
  const e = {};
  if (!String(c.descripcion || '').trim()) e.descripcion = 'Escribe de qué fue la comisión';
  if (!esEntero(c.valor) || c.valor < 1) e.valor = 'Escribe un valor mayor que cero';
  if (c.porcentaje != null && !(c.porcentaje > 0 && c.porcentaje <= 100)) e.porcentaje = 'El porcentaje debe estar entre 0 y 100';
  if (!esFechaValida(c.fecha)) e.fecha = 'Elige una fecha válida';
  if (c.estado === 'cobrada') {
    if (!c.cuentaId) e.cuentaId = 'Elige la cuenta donde entró la plata';
    if (!esFechaValida(c.fechaCobro)) e.fechaCobro = 'Elige la fecha en que te pagaron';
  } else if (c.estado === 'por-cobrar') {
    if (c.fechaVence && !esFechaValida(c.fechaVence)) e.fechaVence = 'Fecha de cobro no válida';
  } else e.estado = 'Estado no válido';
  return { ok: Object.keys(e).length === 0, errores: e };
}

export function cobrarComision(c, { cuentaId, fecha }) {
  return { estado: 'cobrada', cuentaId, fechaCobro: fecha };
}

export function fechasComisiones(datos, { desde, hasta, hoy }) {
  const out = [];
  for (const c of vivos(datos.comisiones)) {
    if (c.estado !== 'por-cobrar' || !c.fechaVence) continue;
    if (c.fechaVence > hasta || (desde && c.fechaVence < desde)) continue;
    out.push({
      clave: `com:${c.id}`, modulo: 'comisiones', tipo: 'cobro', fecha: c.fechaVence,
      titulo: `Cobrar comisión: ${c.deQuien || c.descripcion}`, detalle: c.descripcion || '', monto: c.valor,
      vencido: c.fechaVence < hoy, ruta: 'comisiones', enCalendario: true,
      acciones: [{ clave: 'cobrada', texto: 'Cobrada' }], marca: null, extra: { id: c.id },
    });
  }
  return out;
}

export function porCobrar(datos) {
  const lista = vivos(datos.comisiones).filter((c) => c.estado === 'por-cobrar')
    .sort((a, b) => String(a.fechaVence || '9999').localeCompare(String(b.fechaVence || '9999')) || String(a.fecha).localeCompare(String(b.fecha)));
  return { total: lista.reduce((s, c) => s + c.valor, 0), lista };
}

export function aportePatrimonio(datos) {
  return { tienes: [{ id: 'comisiones', emoji: '🤑', texto: 'Comisiones por cobrar', valor: porCobrar(datos).total, ayuda: 'comision', ruta: 'comisiones' }], debes: [] };
}

export function transaccionesComisiones(datos, desde, hasta) {
  return vivos(datos.comisiones).filter((c) => enRango(c.fecha, desde, hasta)).map((c) => ({
    fecha: c.fecha, tipo: 'ingreso', valor: c.valor, categoriaId: 'cat-comisiones',
    negocioId: c.negocioId || 'neg-comisiones', origen: 'comisiones',
    ref: { col: 'comisiones', id: c.id }, texto: `Comisión · ${c.descripcion}`,
  }));
}
