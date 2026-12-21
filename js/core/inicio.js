// Luka$ — cifras del Inicio por perfil (puro, sin DOM).
import { estadoDeuda } from './deudas.js';
import { sumarDias, diasEntre } from './fechas.js';
import { capitalTotal } from './capital.js';
import { estadoProducto } from './inventario.js';

// perfil.js (pieza C) trae esTienda; si aún no está, un respaldo sencillo: «tienda» puesta a mano o un negocio propio.
const { esTienda } = await import('./perfil.js').catch(() => ({
  esTienda: ({ negocios, ajustes }) => ajustes?.perfil === 'tienda' || (negocios || []).some((n) => n && !n.deleted && n.id !== 'neg-personal'),
}));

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
  if (e.has('compraventa') && esTienda({ negocios, ajustes })) return 'tienda';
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

export function libreSemana(enCuentas, items, apartado = 0) {
  const vistas = new Set();
  const restados = [];
  for (const it of items || []) {
    if (it.tipo !== 'pago' || it.marca || vistas.has(it.clave)) continue;
    vistas.add(it.clave);
    restados.push({ clave: it.clave, titulo: it.titulo, fecha: it.fecha, monto: it.monto || 0 });
  }
  return { libre: (enCuentas || 0) - restados.reduce((s, r) => s + r.monto, 0) - (apartado || 0), restados, apartado: apartado || 0 };
}

export function limpioHoy(movimientos, hoy, aparta = 0) {
  let entro = 0, salio = 0;
  for (const m of vivos(movimientos)) {
    if (m.fecha !== hoy) continue;
    if (m.tipo === 'ingreso') entro += m.valor || 0;
    else if (m.tipo === 'gasto') salio += m.valor || 0;
  }
  return { entro, salio, aparta, limpio: entro - salio }; // lo apartado se muestra aparte, nunca se resta (C9)
}

// Cuánto apartar cada día para llegar a la cuota (redondeado hacia arriba a miles).
export function apartarPorDia({ cuota, llevasAyer, fecha, hoy }) {
  const falta = Math.max(0, (cuota || 0) - (llevasAyer || 0));
  if (falta === 0) return 0;
  const dias = Math.max(1, fecha ? diasEntre(hoy, fecha) : 1);
  return Math.ceil(falta / dias / 1000) * 1000;
}

// Ventas de hoy: de contado o a crédito, más el fiado rápido (vendido, pero sin ganancia: no tiene costo anotado).
export function ventasDeHoy(datos, hoy) {
  let vendido = 0, ganancia = 0;
  for (const p of vivos(datos.productos)) {
    for (const v of estadoProducto(p, datos.movInventario || []).ventas) {
      if (v.fecha === hoy) { vendido += v.valor; ganancia += v.ganancia; }
    }
  }
  for (const pr of vivos(datos.prestamos)) {
    if (pr.fiado === true && !pr.ventaId && pr.fechaInicio === hoy) { vendido += pr.totalDevolver || 0; } // sin costo anotado: se vende, pero no se cuenta como ganancia
  }
  return { vendido, ganancia };
}

export function porAcabarse(datos, limite = 3) {
  const movs = datos.movInventario || [];
  return vivos(datos.productos).filter((p) => !p.archivado)
    .map((p) => ({ p, e: estadoProducto(p, movs) })).filter((x) => x.e.bajo)
    .sort((a, b) => a.e.unidades - b.e.unidades)
    .slice(0, limite).map((x) => ({ id: x.p.id, nombre: x.p.nombre, unidades: x.e.unidades }));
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
  let neto = 0, netoAyer = 0;
  for (const m of vivos(datos.movimientos)) {
    if (m.fecha < desde || m.fecha > hoy) continue;
    const v = m.tipo === 'ingreso' ? m.valor || 0 : m.tipo === 'gasto' ? -(m.valor || 0) : 0;
    neto += v;
    if (m.fecha < hoy) netoAyer += v;
  }
  const llevasAyer = Math.min(cuota, Math.max(0, netoAyer));
  const llevas = Math.min(cuota, Math.max(0, neto));
  // Con lo de hoy ya cubierta la cuota no se aparta nada; si no, nunca más de lo que falta.
  const apartaDia = Math.min(apartarPorDia({ cuota, llevasAyer, fecha, hoy }), cuota - llevas);
  return { deudaId: d ? d.id : null, acreedor: d ? d.acreedor : r.nombre, llevas, cuota, fecha, llevasAyer, apartaDia };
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

// «Vencido hace 16 días» (C28); vacío si no está vencido.
export function textoVencido(fecha, hoy) {
  if (!fecha || !hoy || fecha >= hoy) return '';
  const n = diasEntre(fecha, hoy);
  return n === 1 ? 'Vencido ayer' : `Vencido hace ${n} días`;
}

// Lo ya marcado hoy: cuántos y cuánta plata.
export function resumenHecho(items) {
  let n = 0, total = 0;
  for (const it of items || []) {
    if (!it.marca) continue;
    n++;
    if (String(it.clave || '').startsWith('rec-salto:')) continue; // saltar no movió plata
    total += it.extra?.pagadoHoy ?? it.monto ?? 0;
  }
  return { n, total };
}

// La racha en Inicio: lo que eligió la persona; si no eligió, solo para el prestamista.
export function mostrarRacha(ajustes, perfil) {
  return typeof ajustes?.rachaEnInicio === 'boolean' ? ajustes.rachaEnInicio : perfil === 'prestamista';
}

// Capital total en sus partes: en cuentas + en la calle = total siempre (C13).
export function partesCapital(datos, hoy) {
  const c = capitalTotal(datos, hoy);
  return { enCuentas: c.cuentas.total, enLaCalle: c.cartera.total, interesesPorCobrar: c.cartera.intereses || 0, total: c.total };
}
