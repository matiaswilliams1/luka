// «Me pagaron, repartir»: qué falta por repartir, la propuesta y las cuentas de las partes. Módulo puro.
import { sumarDias, sumarMeses } from './fechas.js';
import { valorParte, validarPartes } from './equipo.js';
import { fechasRecurrentes } from './recurrentes.js';
import { fechasDeudas } from './deudas.js';
import { fechasTarjetas } from './tarjetas.js';
import { horizonteLibre, agruparDiarias } from './inicio.js';
import { progresoMeta, apartadoMetas } from './metas.js';
import { capitalTotal } from './capital.js';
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
    return { id: m.id, nombre: m.nombre, emoji: m.emoji || '🎯', falta: p.falta, propuesto: Math.min(p.falta, p.porMes || 0) };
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

/** Lo que queda después de las partes de otros, lo apartado para pagos y los aportes a metas (puede ser negativo). */
export const teQuedan = (total, ...listas) => total - listas.flat().reduce((s, v) => s + (v || 0), 0);

/** La plata a la mano al abrir Repartir (el ingreso ya está adentro): cuentas sin inversiones ni lo apartado en metas. */
export const aLaMano = (datos, hoy) => {
  const { cuentas, inversiones } = capitalTotal(datos, hoy);
  return cuentas.total - inversiones - apartadoMetas(datos.metas, datos.aportesMeta).total;
};

/** Frase del pie. `queda` = teQuedan(...); `sobra` = lo que queda a la mano después de todo eso. Solo falta plata si las cuentas tampoco alcanzan. */
export function textoQueda(queda, sobra, total) {
  if (queda >= 0) return { texto: `De estos ${formatoPesos(total)} te sobran ${formatoPesos(queda)}`, falta: false };
  if (sobra >= 0) return { texto: `Esto no cubre todo: ${formatoPesos(-queda)} salen de lo que ya tienes en tus cuentas`, falta: false };
  return { texto: `No alcanza: faltan ${formatoPesos(-sobra)}, contando lo que tienes en tus cuentas`, falta: true };
}
