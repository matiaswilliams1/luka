// Equipo: la parte de un socio o empleado en cada trabajo. Módulo puro.
// Lo que se le debe se calcula, no se guarda: suma de sus partes (serviciosPrestados, comisiones e ingresos con `partes`) − pagosEquipo.
import { sumarDias, diaSemana, sumarMeses } from './fechas.js';
import { saldoCuenta } from './capital.js';

const vivos = (l) => (l || []).filter((x) => x && !x.deleted);

export const PAGO_EQUIPO = [
  { valor: 'inmediato', texto: 'Apenas me paguen' }, { valor: 'semanal', texto: 'Cada sábado' },
  { valor: 'quincenal', texto: 'El 15 y a fin de mes' }, { valor: 'mensual', texto: 'A fin de mes' },
];

export const valorParte = (total, porcentaje) => Math.round((total || 0) * (porcentaje || 0) / 100);

/** partes = [{ equipoId, porcentaje }]. Un porcentaje con decimales reproduce un valor fijo al peso. */
export function validarPartes(partes) {
  const l = partes || [];
  if (l.some((p) => !p.equipoId || !(p.porcentaje > 0 && p.porcentaje <= 100))) return 'Escribe un porcentaje entre 0 y 100';
  if (new Set(l.map((p) => p.equipoId)).size !== l.length) return 'Esa persona ya está en la lista';
  if (l.reduce((s, p) => s + p.porcentaje, 0) > 100 + 1e-6) return 'Las partes suman más que el total';
  return '';
}

// Todo trabajo que reparte: cobrado = ya entró la plata, así que la parte ya se debe.
function fuentes(datos) {
  const out = [];
  const poner = (col, r, cobrado, fechaCobro, negocioId, texto) => { if (r.partes?.length) out.push({ col, id: r.id, trabajo: r.grupoPagos || r.abonoDe || r.id, partes: r.partes, valor: r.valor, fecha: r.fecha, cobrado, fechaCobro, negocioId, texto }); };
  for (const s of vivos(datos.serviciosPrestados)) poner('serviciosPrestados', s, s.estado === 'cobrado', s.fechaCobro || s.fecha, s.negocioId || 'neg-servicios', s.descripcion || 'Servicio');
  for (const c of vivos(datos.comisiones)) poner('comisiones', c, c.estado === 'cobrada', c.fechaCobro || c.fecha, c.negocioId || 'neg-comisiones', c.descripcion || 'Comisión');
  for (const m of vivos(datos.movimientos)) if (m.tipo === 'ingreso') poner('movimientos', m, true, m.fecha, m.negocioId || 'neg-personal', m.nota || 'Ingreso');
  return out;
}

/** Una fila por persona: { id, nombre, pago, ganado, esperando, pagado, debes, adelanto, pendientes, trabajos }.
 *  debes = lo que ya puedes pagarle; esperando = su parte de lo que aún no te pagan; pendientes = [{ fecha, valor }] sin pagar, de la más vieja a la más nueva. */
export function resumenEquipo(datos) {
  const filas = new Map(vivos(datos.equipo).map((p) => [p.id, { id: p.id, nombre: p.nombre, pago: p.pago || 'semanal', porcentaje: p.porcentaje ?? null, archivado: !!p.archivado, ganado: 0, esperando: 0, pagado: 0, trabajos: [] }]));
  const fila = (id) => {
    if (!filas.has(id)) { // borrada con cuentas pendientes: lo que se debe no desaparece
      const p = (datos.equipo || []).find((x) => x && x.id === id);
      filas.set(id, { id, nombre: p?.nombre || 'Persona borrada', pago: p?.pago || 'semanal', porcentaje: null, archivado: true, ganado: 0, esperando: 0, pagado: 0, trabajos: [] });
    }
    return filas.get(id);
  };
  for (const f of fuentes(datos)) for (const p of f.partes) {
    const v = valorParte(f.valor, p.porcentaje), x = fila(p.equipoId);
    if (f.cobrado) x.ganado += v; else x.esperando += v;
    x.trabajos.push({ col: f.col, id: f.id, fecha: f.cobrado ? f.fechaCobro : f.fecha, texto: f.texto, valor: v, cobrado: f.cobrado, total: f.valor, hecho: f.fecha, trabajo: f.trabajo });
  }
  for (const g of vivos(datos.pagosEquipo)) fila(g.equipoId).pagado += g.valor;
  return [...filas.values()].map((x) => {
    x.debes = Math.max(0, x.ganado - x.pagado);
    x.adelanto = Math.max(0, x.pagado - x.ganado);
    x.trabajos.sort((a, b) => b.fecha.localeCompare(a.fecha));
    x.pendientes = [];
    let cubre = x.pagado; // los pagos cubren primero lo más viejo
    for (const t of x.trabajos.filter((y) => y.cobrado).reverse()) {
      const falta = Math.min(t.valor, t.valor - cubre);
      cubre = Math.max(0, cubre - t.valor);
      if (falta > 0) x.pendientes.push({ fecha: t.fecha, valor: falta });
    }
    return x;
  }).sort((a, b) => b.debes - a.debes || a.nombre.localeCompare(b.nombre, 'es'));
}

/** En qué trabajos estuvo la persona en el mes ('2026-12') y cuánto sumaron completos. Los abonos de un mismo servicio cuentan una vez. */
export function trabajosDelMes(fila, mes) {
  const l = fila.trabajos.filter((t) => t.hecho.slice(0, 7) === mes);
  return { n: new Set(l.map((t) => t.trabajo)).size, total: l.reduce((s, t) => s + t.total, 0) };
}

/** La cuenta del último pago a esa persona, si sigue viva y alcanza (o aún no tiene saldo puesto). null = proponer como siempre. */
export function cuentaDelUltimoPago(datos, equipoId, valor) {
  const ultimo = vivos(datos.pagosEquipo).filter((g) => g.equipoId === equipoId)
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  const c = ultimo && vivos(datos.cuentas).find((x) => x.id === ultimo.cuentaId && !x.archivada);
  return c && (c.saldoPorPoner || saldoCuenta(datos, c.id) >= (valor || 0)) ? c.id : null;
}

/** Al borrar trabajos ya pagados al equipo, lo pagado queda como adelanto: [{ nombre, valor }] que se vuelve adelanto. */
export function adelantoAlBorrar(datos, col, ids) {
  const antes = new Map(resumenEquipo(datos).map((x) => [x.id, x.adelanto]));
  return resumenEquipo({ ...datos, [col]: (datos[col] || []).filter((r) => !ids.includes(r.id)) })
    .map((x) => ({ nombre: x.nombre, valor: x.adelanto - (antes.get(x.id) || 0) })).filter((x) => x.valor > 0);
}

/** Total que debes al equipo: ya = para pagar; total = incluye la parte de lo que aún no te pagan (menos adelantos). */
export function debesAlEquipo(datos) {
  const l = resumenEquipo(datos);
  return { ya: l.reduce((s, x) => s + x.debes, 0), total: l.reduce((s, x) => s + Math.max(0, x.ganado + x.esperando - x.pagado), 0) };
}

const finDeMes = (f) => sumarDias(sumarMeses(`${f.slice(0, 7)}-01`, 1), -1);
/** Primer día de pago en la fecha dada o después. */
export function fechaPagoEquipo(pago, desde) {
  if (pago === 'semanal') return sumarDias(desde, (6 - diaSemana(desde) + 7) % 7);
  if (pago === 'quincenal') return Number(desde.slice(8)) <= 15 ? `${desde.slice(0, 7)}-15` : finDeMes(desde);
  if (pago === 'mensual') return finDeMes(desde);
  return desde;
}

export function fechasEquipo(datos, { desde, hasta, hoy }) {
  const out = [];
  for (const p of resumenEquipo(datos)) {
    const porDia = new Map(); // cada parte vence en su día de pago: lo de esta semana no está atrasado por lo de la pasada
    for (const { fecha, valor } of p.pendientes) {
      const dia = fechaPagoEquipo(p.pago, fecha);
      const f = p.pago === 'inmediato' && dia < hoy ? hoy : dia; // sin día fijo no hay atraso: espera en Hoy
      porDia.set(f, (porDia.get(f) || 0) + valor);
    }
    [...porDia].forEach(([fecha, monto], i) => {
      if (fecha > hasta || (desde && fecha < desde)) return;
      out.push({
        clave: i ? `equipo:${p.id}:${fecha}` : `equipo:${p.id}`, modulo: 'equipo', tipo: 'pago', fecha, titulo: `Pagarle a ${p.nombre}`, detalle: 'Su parte de lo que ya te pagaron', monto,
        vencido: fecha < hoy, ruta: 'equipo', enCalendario: p.pago !== 'inmediato', acciones: [{ clave: 'pagar', texto: 'Ya le pagué' }], marca: null, extra: { equipoId: p.id },
      });
    });
  }
  return out;
}

export function aportePatrimonio(datos) {
  return { tienes: [], debes: [{ id: 'equipo', emoji: '🤝', texto: 'La parte de tu equipo o socios', valor: debesAlEquipo(datos).total, ruta: 'equipo' }] };
}

/** La parte de otros es un gasto del negocio el mismo día en que se cuenta el trabajo; pagarla después solo mueve la cuenta. */
export function transaccionesEquipo(datos, desde, hasta) {
  const nombre = new Map((datos.equipo || []).map((p) => [p.id, p.nombre]));
  return fuentes(datos).filter((f) => !(desde && f.fecha < desde) && !(hasta && f.fecha > hasta)).flatMap((f) => f.partes.map((p) => ({
    fecha: f.fecha, tipo: 'gasto', valor: valorParte(f.valor, p.porcentaje), categoriaId: 'cat-equipo', negocioId: f.negocioId, origen: 'equipo',
    ref: { col: f.col, id: f.id }, texto: `Parte de ${nombre.get(p.equipoId) || 'otra persona'} · ${f.texto}`,
  }))).filter((t) => t.valor > 0);
}

/** Pago a una persona: hasta lo que se le debe, contando lo que está por cobrar (puede ser un adelanto). */
export function validarPagoEquipo({ fila, valor, cuentaId }) {
  const e = {}, tope = fila ? Math.max(0, fila.ganado + fila.esperando - fila.pagado) : 0;
  if (!Number.isInteger(valor) || valor < 1) e.valor = 'Escribe un valor mayor que cero';
  else if (valor > tope) e.valor = tope ? 'Es más de lo que le toca' : 'No le debes nada';
  if (!cuentaId) e.cuentaId = 'Elige de qué cuenta sale';
  return { ok: !Object.keys(e).length, errores: e };
}
