// «Me pagaron, repartir»: qué falta por repartir, la propuesta y las cuentas de las partes. Módulo puro.
import { sumarDias, sumarMeses, formatoCorto } from './fechas.js';
import { valorParte, validarPartes, resumenEquipo } from './equipo.js';
import { fechasRecurrentes } from './recurrentes.js';
import { fechasDeudas } from './deudas.js';
import { fechasTarjetas } from './tarjetas.js';
import { horizonteLibre, agruparDiarias, textoFalta, nombresCuentas } from './inicio.js';
import { progresoMeta } from './metas.js';
import { formatoPesos } from './dinero.js';

const vivos = (l) => (l || []).filter((x) => x && !x.deleted);
export const MINIMO_REPARTIR = 200000;

/** Pagos sin hacer hasta el próximo ingreso fijo (o 30 días), lo atrasado incluido. */
export function pagosQueVienen(datos, hoy) {
  const { hasta } = horizonteLibre(datos, hoy);
  const o = { desde: '2000-01-01', hasta, hoy };
  const items = [['personal', fechasRecurrentes], ['deudas', fechasDeudas], ['tarjetas', fechasTarjetas]]
    .flatMap(([modulo, f]) => f(datos, o).map((it) => ({ ...it, modulo })))
    .filter((it) => it.tipo === 'pago' && !it.marca && it.monto > 0)
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  return agruparDiarias(items, datos, hoy, Infinity);
}

/** Metas activas que se llenan con aportes, con su ritmo mensual como propuesta. */
export function metasPorAportar(datos, hoy) {
  return vivos(datos.metas).filter((m) => m.estado === 'activa' && !m.cuentaId).map((m) => {
    const p = progresoMeta(m, datos.aportesMeta || [], null, hoy);
    return { id: m.id, nombre: m.nombre, emoji: m.emoji || '🎯', falta: p.falta, apartar: !!m.apartar, propuesto: Math.min(p.falta, p.porMes || 0) };
  });
}

export function hayQueRepartir(datos, hoy, { col, id }) {
  const r = vivos(datos[col]).find((x) => x.id === id);
  if (!r || r.valor < MINIMO_REPARTIR) return false; // en cobros pequeños el aviso solo estorba
  return !!r.partes?.length
    || (vivos(datos.equipo).some((p) => !p.archivado) || metasPorAportar(datos, hoy).length > 0 || pagosQueVienen(datos, hoy).length > 0);
}

/** El ingreso más grande de hoy o ayer que aún no se ha repartido. */
export function ingresoPorRepartir(datos, hoy) {
  const ayer = sumarDias(hoy, -1), ya = new Set(datos.ajustes?.repartidos || []);
  const lista = [];
  const poner = (col, r, fecha, texto) => {
    if ((fecha === hoy || fecha === ayer) && r.valor >= MINIMO_REPARTIR && !ya.has(r.id)) lista.push({ valor: r.valor, cuentaId: r.cuentaId, origen: { col, id: r.id }, texto });
  };
  for (const s of vivos(datos.serviciosPrestados)) if (s.estado === 'cobrado') poner('serviciosPrestados', s, s.fechaCobro || s.fecha, s.descripcion || 'Servicio');
  for (const c of vivos(datos.comisiones)) if (c.estado === 'cobrada') poner('comisiones', c, c.fechaCobro || c.fecha, c.descripcion || 'Comisión');
  for (const m of vivos(datos.movimientos)) {
    if (m.tipo === 'ingreso' && !m.yaEnSaldo && m.categoriaId !== 'cat-ventas' && !/ventas del d/i.test(m.nota || '')) poner('movimientos', m, m.fecha, m.nota || 'Ingreso');
  }
  const faltan = lista.sort((a, b) => b.valor - a.valor).filter((x) => hayQueRepartir(datos, hoy, x.origen));
  return faltan.length ? { ...faltan[0], otros: faltan.length - 1 } : null;
}

/** filas = [{ equipoId, porcentaje } | { equipoId, valor }]. Devuelve partes que suman al peso: valores + resto === total.
 *  Varios porcentajes se redondean en cadena (50 % + 50 % de $50.001 no suma $50.002). */
export function partesExactas(total, filas) {
  let pct = 0, dado = 0;
  const valores = filas.map((f) => {
    if (f.valor != null) return f.valor;
    pct += f.porcentaje || 0;
    const v = Math.round(total * pct / 100) - dado;
    dado += v;
    return v;
  });
  const partes = filas.map((f, i) => ({
    equipoId: f.equipoId,
    porcentaje: f.valor == null && valorParte(total, f.porcentaje) === valores[i] ? f.porcentaje : (total > 0 ? 100 * valores[i] / total : 0),
  }));
  const resto = total - valores.reduce((s, v) => s + v, 0);
  const error = resto < 0 ? 'Las partes suman más que el total' : validarPartes(partes);
  return { partes, valores, resto, error };
}

/** Un trabajo que te pagan en `n` pagos mensuales: n servicios por cobrar cuyos valores (y partes) suman exacto. */
export function enPagos(servicio, n) {
  const { valor, partes = [], fechaVence, descripcion } = servicio;
  const corte = (i) => Math.floor(valor * i / n);
  const topes = []; // parte acumulada de cada persona: la de la fila k es topes[k] − topes[k−1]
  partes.reduce((s, p) => { topes.push(s + valorParte(valor, p.porcentaje)); return topes[topes.length - 1]; }, 0);
  return Array.from({ length: n }, (_, i) => {
    const v = corte(i + 1) - corte(i);
    const hasta = (k, c) => (k < 0 ? 0 : Math.round(topes[k] * c / valor));
    const suyas = partes.map((p, k) => {
      const parte = (hasta(k, corte(i + 1)) - hasta(k, corte(i))) - (hasta(k - 1, corte(i + 1)) - hasta(k - 1, corte(i)));
      return { equipoId: p.equipoId, porcentaje: 100 * parte / v };
    }).filter((p) => p.porcentaje > 0);
    return { ...servicio, valor: v, fechaVence: sumarMeses(fechaVence, i), descripcion: `${descripcion} · ${i + 1} de ${n}`, ...(partes.length ? { partes: suyas } : {}) };
  });
}

/** Los datos como quedan al tocar «Listo»: partes, lo que se le paga ya al equipo y lo que va a metas. No cambia `datos`. */
export function comoQueda(datos, { origen, partes = null, pagarYa = [], aportes = [], cuentaId, hoy }) {
  const d = { ...datos };
  if (partes) d[origen.col] = datos[origen.col].map((x) => (x.id === origen.id ? { ...x, partes } : x));
  const filas = resumenEquipo(d);
  d.pagosEquipo = [...(datos.pagosEquipo || []), ...pagarYa.map((f, i) => {
    const x = filas.find((y) => y.id === f.equipoId);
    return { id: `sim-pago-${i}`, equipoId: f.equipoId, valor: Math.max(0, Math.min(f.valor, x ? x.ganado + x.esperando - x.pagado : 0)), fecha: hoy, cuentaId };
  })];
  d.aportesMeta = [...(datos.aportesMeta || []), ...aportes.filter((a) => a.valor > 0).map((a, i) => ({ id: `sim-aporte-${i}`, metaId: a.metaId, valor: a.valor, fecha: hoy }))];
  return d;
}

/** Cada meta propone su ritmo, sin pasarse entre todas de lo que queda libre (vacía si no queda). */
export function proponerMetas(metas, libre) {
  let queda = Math.max(0, libre);
  return metas.map((m) => {
    const valor = Math.min(m.propuesto, queda);
    queda -= valor;
    return { ...m, propuesto: valor };
  });
}

/** La única cifra del pie: la misma que mostrará Inicio. `L` = cifraLibre(comoQueda(...)). */
export function textoDespues(L, sinPoner = []) {
  if (sinPoner.length) return { texto: `Falta saber cuánto tienes en ${nombresCuentas(sinPoner)}. Ponlo en Inicio para saber cuánto puedes gastar.`, falta: false };
  const f = textoFalta(L);
  if (f.falta > 0) return { texto: `No alcanza: te faltan ${formatoPesos(f.falta)} para lo que vence antes del ${formatoCorto(L.hz.hasta)}`, falta: true };
  return { texto: `Después de esto puedes gastar ${formatoPesos(Math.max(0, L.libre))}${L.libre < 0 ? `. ${f.texto}` : ''}`, falta: false };
}

/** Los aportes a metas que salieron de repartir ese cobro o ingreso. */
export const aportesDeReparto = (datos, id) => vivos(datos.aportesMeta).filter((a) => a.repartoDe === id);
