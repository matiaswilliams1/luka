// Luka$ — cifras del Inicio por perfil (puro, sin DOM).
import { estadoDeuda } from './deudas.js';
import { sumarDias } from './fechas.js';

const vivos = (l) => (l || []).filter((x) => x && !x.deleted);
const sinTildes = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const RE_CONDUCTOR = /conduc|taxi|uber|didi|indrive|plataforma|domicili|moto|carro/;

// `explicitos` = modulosEfectivos(...): lo que la persona escogió (Préstamos se prende solo con Compraventa y no cuenta).
export function perfilInicio({ explicitos, ajustes, negocios }) {
  const e = explicitos || new Set();
  if (e.has('prestamos')) return 'prestamista';
  const conduce = ajustes?.perfil === 'conductor'
    || vivos(negocios).some((n) => n.id !== 'neg-personal' && RE_CONDUCTOR.test(sinTildes(n.nombre)));
  if (conduce) return 'conductor';
  if (['compraventa', 'servicios', 'comisiones'].some((m) => e.has(m))) return 'negocio';
  return 'hogar';
}

const esCobro = (it) => it.modulo === 'prestamos' && it.extra?.prestamoId;
export function resumenCobros(items) {
  let total = 0, clientes = 0, llevas = 0, faltan = 0;
  for (const it of items || []) {
    if (!esCobro(it)) continue;
    const debia = Number.isFinite(it.extra.debia) ? it.extra.debia : (it.marca ? 0 : it.monto || 0);
    total += debia;
    if (debia > 0) clientes++;
    llevas += it.extra.pagadoHoy || 0;
    if (it.marca ? (it.extra.pagadoHoy || 0) > 0 && it.extra.pagadoHoy < debia : it.acciones?.some((a) => a.clave === 'pago')) faltan++; // un pago parcial todavía debe; «No pagó» ya es una respuesta
  }
  return { total, clientes, llevas, faltan };
}

export function libreSemana(enCuentas, items) {
  const vistas = new Set();
  const restados = [];
  for (const it of items || []) {
    if (it.tipo !== 'pago' || it.marca || vistas.has(it.clave)) continue;
    vistas.add(it.clave);
    restados.push({ clave: it.clave, titulo: it.titulo, fecha: it.fecha, monto: it.monto || 0 });
  }
  return { libre: (enCuentas || 0) - restados.reduce((s, r) => s + r.monto, 0), restados };
}

export function limpioHoy(movimientos, hoy) {
  let entro = 0, salio = 0;
  for (const m of vivos(movimientos)) {
    if (m.fecha !== hoy) continue;
    if (m.tipo === 'ingreso') entro += m.valor || 0;
    else if (m.tipo === 'gasto') salio += m.valor || 0;
  }
  return { entro, salio, limpio: entro - salio };
}

const RE_CARRO = /carro|moto|veh[ií]culo|taxi/i;
export function cuotaCarro(datos, hoy) {
  let mejor = null;
  for (const d of vivos(datos.deudas)) {
    if (d.estado !== 'activa' || !(RE_CARRO.test(d.acreedor || '') || RE_CARRO.test(d.notas || ''))) continue;
    const est = estadoDeuda(d, datos.pagosDeuda || [], hoy);
    if (!(est.saldo > 0)) continue;
    const pendiente = est.vencido + (est.cuotaHoy?.faltante || 0);
    const cuota = pendiente > 0 ? pendiente : est.proximaCuota?.faltante || 0;
    const fecha = est.cuotas.find((c) => c.faltante > 0)?.fecha || null;
    if (!(cuota > 0)) continue;
    if (!mejor || (fecha || '9') < (mejor.fecha || '9')) mejor = { d, cuota, fecha };
  }
  // Un gasto fijo activo «Cuota del carro» también cuenta (si no hay deuda, o si su fecha llega antes).
  for (const r of vivos(datos.recurrentes)) {
    if (r.tipo !== 'gasto' || r.activo === false || !RE_CARRO.test(r.nombre || '') || !(r.valor > 0)) continue;
    const fecha = r.proximaFecha || null;
    if (!mejor || (fecha || '9') < (mejor.fecha || '9')) mejor = { d: null, r, cuota: r.valor, fecha };
  }
  if (!mejor) return null;
  const { d, r, cuota, fecha } = mejor;
  const ultimo = d ? vivos(datos.pagosDeuda).filter((p) => p.deudaId === d.id).map((p) => p.fecha).sort().pop() : null;
  const desde = ultimo ? sumarDias(ultimo, 1) : d ? d.fechaInicio : sumarDias(hoy, -30); // fijo: lo de los últimos 30 días
  let neto = 0;
  for (const m of vivos(datos.movimientos)) {
    if (m.fecha < desde || m.fecha > hoy) continue;
    if (m.tipo === 'ingreso') neto += m.valor || 0; else if (m.tipo === 'gasto') neto -= m.valor || 0;
  }
  return { deudaId: d ? d.id : null, acreedor: d ? d.acreedor : r.nombre, llevas: Math.min(cuota, Math.max(0, neto)), cuota, fecha };
}

export function cuentasNegativas(saldos) {
  return (saldos || []).filter((s) => !s.cuenta.archivada && s.saldo < 0).map((s) => ({ id: s.cuenta.id, nombre: s.cuenta.nombre, saldo: s.saldo }));
}

// Las filas conocidas conservan su lugar (marcar no mueve nada, T18); las nuevas van después: vencidas, fecha, título.
export function ordenarHoy(items, orden) {
  const previo = orden instanceof Map ? orden : new Map();
  const conocidos = items.filter((i) => previo.has(i.clave)).sort((a, b) => previo.get(a.clave) - previo.get(b.clave));
  const nuevos = items.filter((i) => !previo.has(i.clave)).sort((a, b) =>
    (!!b.vencido - !!a.vencido) || String(a.fecha).localeCompare(String(b.fecha)) || String(a.titulo).localeCompare(String(b.titulo), 'es'));
  const nuevo = new Map(previo);
  let n = previo.size ? Math.max(...previo.values()) + 1 : 0;
  for (const i of nuevos) nuevo.set(i.clave, n++);
  return { lista: [...conocidos, ...nuevos], orden: nuevo };
}
