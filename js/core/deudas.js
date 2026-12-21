// Mis deudas (lo que YO debo). Módulo puro: reutiliza el motor de préstamos (una deuda es un préstamo al revés).
import { sumarDias, sumarMeses, esFechaValida, formatoRelativo, diasEntre } from './fechas.js';
import { formatoPesos, formatoPorcentaje } from './dinero.js';
import { estadoPrestamo, FRECUENCIAS } from './prestamos.js';
import { tasaReal } from './tasa.js';
import { fechasTarjetas, estadoTarjeta, proximoPagoMinimo, HORIZONTE_DIAS, cuentaDePago } from './tarjetas.js';

const esEntero = (n) => Number.isInteger(n);
const vivos = (l) => (l || []).filter((x) => x && !x.deleted);

// ---------- cálculos ----------

// Cuota fija (sistema francés). La tasa es mensual en «número humano» (2 = 2 %).
export function cuotaPorTasa({ monto, tasaMensual, numCuotas, frecuencia }) {
  const n = numCuotas;
  const im = (tasaMensual || 0) / 100;
  const i = frecuencia === 'quincenal' ? Math.pow(1 + im, 1 / 2) - 1
    : frecuencia === 'semanal' ? Math.pow(1 + im, 12 / 52) - 1
    : frecuencia === 'diaria' ? Math.pow(1 + im, 12 / 365) - 1
    : im;
  const valorCuota = i === 0 ? Math.round(monto / n) : Math.round((monto * i) / (1 - Math.pow(1 + i, -n)));
  return { valorCuota, totalPagar: valorCuota * n };
}

function primeraCuotaPorDefecto(inicio, frecuencia) {
  if (frecuencia === 'semanal') return sumarDias(inicio, 7);
  if (frecuencia === 'quincenal') return sumarDias(inicio, 15);
  if (frecuencia === 'mensual') return sumarMeses(inicio, 1);
  return sumarDias(inicio, 1);
}

export function normalizarDeuda(campos) {
  const d = {
    tipoAcreedor: 'otro', recibido: 0, cuentaId: null, tasaMensual: null,
    categoriaId: 'cat-otros-gasto', negocioId: 'neg-personal',
    estado: 'activa', fechaEstado: null, notas: '',
    ...campos,
  };
  if (d.valorCuota == null && d.totalPagar != null && d.numCuotas >= 1) d.valorCuota = Math.round(d.totalPagar / d.numCuotas);
  if (!d.fechaPrimeraCuota && d.fechaInicio && esFechaValida(d.fechaInicio)) d.fechaPrimeraCuota = primeraCuotaPorDefecto(d.fechaInicio, d.frecuencia);
  return d;
}

export function validarDeuda(d) {
  const e = {};
  if (!String(d.acreedor || '').trim()) e.acreedor = 'Escribe a quién le debes';
  if (!esEntero(d.recibido) || d.recibido < 0) e.recibido = 'Escribe cuánto recibiste (0 si no fue en plata)';
  if (!esEntero(d.totalPagar) || d.totalPagar < 1) e.totalPagar = 'Escribe el total a pagar';
  else if (esEntero(d.recibido) && d.totalPagar < d.recibido) e.totalPagar = 'El total a pagar no puede ser menor que lo recibido';
  const n = d.numCuotas;
  if (!esEntero(n) || n < 1) e.numCuotas = 'Escribe el número de cuotas (mínimo 1)';
  if (!esEntero(d.valorCuota) || d.valorCuota < 1) e.valorCuota = 'Escribe el valor de la cuota';
  else if (esEntero(n) && n >= 1 && esEntero(d.totalPagar) && d.totalPagar - d.valorCuota * (n - 1) < 1) e.valorCuota = 'Con esa cuota sobran cuotas';
  if (!FRECUENCIAS.includes(d.frecuencia)) e.frecuencia = 'Elige la frecuencia';
  if (!esFechaValida(d.fechaInicio)) e.fechaInicio = 'Fecha de inicio no válida';
  if (!esFechaValida(d.fechaPrimeraCuota)) e.fechaPrimeraCuota = 'Fecha de primera cuota no válida';
  else if (esFechaValida(d.fechaInicio) && d.fechaPrimeraCuota < d.fechaInicio) e.fechaPrimeraCuota = 'La primera cuota no puede ser antes del inicio';
  if (d.tasaMensual != null && !(typeof d.tasaMensual === 'number' && d.tasaMensual >= 0)) e.tasaMensual = 'La tasa no es válida';
  return { ok: Object.keys(e).length === 0, errores: e };
}

export function comoPrestamo(d) {
  return {
    id: d.id, clienteId: '—', entregado: d.recibido || 0, arrastre: 0,
    totalDevolver: d.totalPagar, numCuotas: d.numCuotas, valorCuota: d.valorCuota, frecuencia: d.frecuencia,
    fechaInicio: d.fechaInicio, fechaPrimeraCuota: d.fechaPrimeraCuota,
    saltar: 'ninguno', mora: { porcentaje: 0, base: 'saldo', periodicidad: 'mensual' },
    parcial: 'pendiente', exceso: 'adelanta', estado: 'activo', fechaEstado: null,
    porCompletar: false, importado: null, cuentaId: d.cuentaId || null,
  };
}

// pago → pago del motor; abono → descuento (baja desde la última cuota hacia atrás).
function pagosComoMotor(d, pagosDeuda) {
  return vivos(pagosDeuda).filter((x) => x.deudaId === d.id).map((x) => ({
    id: x.id, prestamoId: d.id, tipo: x.tipo === 'abono' ? 'descuento' : 'pago',
    fecha: x.fecha, valor: x.valor, createdAt: x.createdAt, deleted: false,
  }));
}

export function estadoDeuda(d, pagosDeuda, hoy) {
  const est = estadoPrestamo(comoPrestamo(d), pagosComoMotor(d, pagosDeuda), hoy);
  const estado = d.estado === 'cerrada' ? 'cerrada' : est.saldo === 0 ? 'pagada' : est.vencido > 0 ? 'atrasada' : 'al-dia';
  return {
    estado,
    saldo: est.saldo,
    pagado: est.pagado + est.descontado,
    cuotas: est.cuotas,
    cuotasPagadas: est.cuotasPagadas,
    cuotasPendientes: est.cuotasPendientes,
    vencido: est.vencido,
    proximaCuota: est.proximaCuota,
    cuotaHoy: est.cuotaHoy,
    diasAtraso: est.diasAtraso,
    fechaCierre: est.fechaCierre,
    costoTotal: d.recibido > 0 ? d.totalPagar - d.recibido : null,
  };
}

// Lo que se debe hoy = valor presente de lo que falta (capital), sin intereses que aún no se causan. Se calcula: los datos guardados no cambian.
export function capitalPendienteDeuda(d, pagosDeuda, hoy, est = estadoDeuda(d, pagosDeuda, hoy)) {
  if (!(est.saldo > 0)) return 0;
  if (d.tasaMensual === 0) return est.saldo;
  let r = tasaRealDeuda(d)?.diaria ?? null;
  if (r === null && d.tasaMensual > 0) r = Math.pow(1 + d.tasaMensual / 100, 12 / 365) - 1;
  if (r === null) return est.saldo;
  // Los abonos extra son capital directo: se calcula el valor de hoy solo con los pagos de cuota y cada abono se resta con su valor de hoy.
  const abonos = vivos(pagosDeuda).filter((x) => x.deudaId === d.id && x.tipo === 'abono' && x.fecha <= hoy);
  const sinAbonos = abonos.length ? estadoDeuda(d, pagosDeuda.filter((x) => x.tipo !== 'abono'), hoy) : est;
  const vp = sinAbonos.cuotas.reduce((s, c) => (c.faltante > 0 ? s + c.faltante * Math.pow(1 + r, -Math.max(0, diasEntre(hoy, c.fecha))) : s), 0)
    - abonos.reduce((s, x) => s + x.valor * Math.pow(1 + r, Math.max(0, diasEntre(x.fecha, hoy))), 0);
  return Math.min(est.saldo, Math.max(0, Math.round(vp)));
}

export function tasaRealDeuda(d) {
  if (d.recibido > 0) return tasaReal(comoPrestamo(d));
  if (d.saldoCapital > 0) return tasaReal({ ...comoPrestamo(d), entregado: d.saldoCapital });
  return null;
}

// Una sola tasa para todas las pantallas (fracción: 0.0175). La que escribió la persona manda; si no, la calculada.
export function tasaDeuda(d) {
  const vacio = { mensual: null, anual: null, fuente: null, nota: null };
  if (!d) return vacio;
  if (d.tasaMensual > 0) {
    const mensual = d.tasaMensual / 100;
    return { mensual, anual: Math.pow(1 + mensual, 12) - 1, fuente: 'escrita', nota: null };
  }
  const capital = capitalDeuda(d);
  const total = d.totalPagar ?? (d.valorCuota * d.numCuotas);
  if (d.tasaMensual === 0 || (capital > 0 && total > 0 && total <= capital)) return { mensual: 0, anual: 0, fuente: 'sin-interes', nota: null };
  const r = tasaRealDeuda(d);
  if (!r || r.mensual == null || !isFinite(r.mensual)) return vacio;
  const antes = d.frecuencia === 'mensual' && d.fechaInicio && d.fechaPrimeraCuota && d.fechaPrimeraCuota < sumarMeses(d.fechaInicio, 1);
  return {
    mensual: r.mensual, anual: r.anual ?? Math.pow(1 + r.mensual, 12) - 1, fuente: 'calculada',
    nota: antes ? 'La primera cuota llega antes de un mes: por eso la tasa real sale un poco más alta.' : null,
  };
}

// Intereses causados desde el último pago (o desde el inicio): explica por qué «lo que debes hoy» sube unos pesos.
export function interesesDeLosDias(d, pagosDeuda, hoy) {
  const fechas = vivos(pagosDeuda).filter((x) => x.deudaId === d.id && x.fecha <= hoy).map((x) => x.fecha).sort();
  const desde = fechas.length ? fechas[fechas.length - 1] : d.fechaInicio;
  const valor = Math.max(0, capitalPendienteDeuda(d, pagosDeuda, hoy) - capitalPendienteDeuda(d, pagosDeuda, desde));
  return { valor, dias: Math.max(0, diasEntre(desde, hoy)), desde };
}

export function validarPagoDeuda({ deuda, pagos, pago, hoy }) {
  const e = {};
  if (!esEntero(pago.valor) || pago.valor < 1) e.valor = 'Escribe un valor mayor que cero';
  if (!esFechaValida(pago.fecha)) e.fecha = 'Fecha no válida';
  else if (pago.fecha > hoy) e.fecha = 'La fecha no puede ser futura';
  if (!pago.cuentaId) e.cuentaId = 'Elige la cuenta de donde salió la plata';
  if (!e.valor) {
    const otros = vivos(pagos).filter((x) => !(pago.id && x.id === pago.id));
    const saldo = estadoDeuda(deuda, otros, hoy).saldo;
    if (pago.valor > saldo) e.valor = `El pago supera lo que falta por pagar en cuotas (${formatoPesos(saldo)})`;
  }
  return { ok: Object.keys(e).length === 0, errores: e };
}

// Lo que falta de la cuota de hoy o vencida; si no hay, de la próxima. Nunca más que el saldo.
export function pagoSugeridoDeuda(d, est) {
  const ahora = est.vencido + (est.cuotaHoy ? est.cuotaHoy.faltante : 0);
  const cuota = ahora > 0 ? ahora : (est.proximaCuota?.faltante || d.valorCuota);
  return Math.max(0, Math.min(est.saldo, cuota));
}

// Lo que de verdad te prestaron: lo recibido, el saldo de hoy (deuda que ya existía) o lo que sale de la tasa.
export function capitalDeuda(d) {
  if (d.recibido > 0) return d.recibido;
  if (d.saldoCapital > 0) return d.saldoCapital;
  const total = d.totalPagar ?? (d.valorCuota * d.numCuotas);
  if (d.tasaMensual === 0) return total > 0 ? total : null;
  if (d.tasaMensual > 0 && d.valorCuota > 0 && d.numCuotas >= 1) {
    const i = d.tasaMensual / 100;
    return Math.round(d.valorCuota * (1 - Math.pow(1 + i, -d.numCuotas)) / i);
  }
  return null;
}

// Reparto lineal y aproximado: el interés va repartido en partes iguales entre todas las cuotas (no es el interés causado día a día que usa «Lo que debes hoy»).
export function interesDePago(d, valor) {
  const total = d.totalPagar ?? (d.valorCuota * d.numCuotas);
  const capital = capitalDeuda(d);
  if (capital == null || !(total > 0)) return 0;
  return Math.max(0, Math.round((valor * (total - capital)) / total));
}

// ---------- estrategias: avalancha y bola de nieve ----------
export const RAZONES = {
  avalancha: 'Tiene la tasa más alta: cada mes te cobra más',
  'bola-de-nieve': 'Es la más pequeña: la terminas rápido y te motivas',
};

export function ordenPago(lista, estrategia) {
  const tasa = (x) => (x.tasaMensual == null ? -1 : x.tasaMensual === 0 ? -2 : x.tasaMensual);
  const porTasa = (a, b) => tasa(b) - tasa(a) || a.saldo - b.saldo;
  const porSaldo = (a, b) => a.saldo - b.saldo || tasa(b) - tasa(a);
  const nieve = estrategia === 'bola-de-nieve';
  const razon = (x, puesto) => {
    if (nieve) return puesto === 1 ? `Es la más pequeña (${formatoPesos(x.saldo)}): la terminas rápido y te motivas` : `Sigue con esta: debes ${formatoPesos(x.saldo)}`;
    const t = x.tasaMensual;
    if (t == null) return 'No registraste su tasa: escríbela para ordenarla bien';
    if (t === 0) return 'No te cobra intereses: déjala para el final';
    return puesto === 1 ? `Tiene la tasa más alta (${formatoPorcentaje(t, 2)} al mes): cada mes te cobra más` : `Tasa de ${formatoPorcentaje(t, 2)} al mes: sigue cuando termines la anterior`;
  };
  return (lista || [])
    .filter((x) => x.saldo > 0)
    .sort(nieve ? porSaldo : porTasa)
    .map((x, i) => ({ ...x, puesto: i + 1, razon: razon(x, i + 1) }));
}

// ---------- plan para salir de deudas ----------
const DIAS_PERIODO = { diaria: 1, semanal: 7, quincenal: 15, mensual: 30 };
const primerDiaMes = (f) => `${f.slice(0, 7)}-01`;

// Lo que toca pagar este mes (cuotas de deudas y mínimos de tarjetas), incluido lo vencido de meses anteriores.
export function pagosDelMes(datos, hoy) {
  const hasta = sumarDias(sumarMeses(primerDiaMes(hoy), 1), -1);
  const vistos = new Set();
  const tomar = (items) => items.filter((i) => i.tipo === 'pago' && !i.marca && !vistos.has(i.clave) && vistos.add(i.clave));
  const deudas = tomar(fechasDeudas(datos, { desde: null, hasta, hoy })).map((i) => ({ id: i.extra.deudaId, nombre: vivos(datos.deudas).find((d) => d.id === i.extra.deudaId)?.acreedor || i.titulo, valor: i.monto, fecha: i.fecha }));
  const tarjetas = tomar(fechasTarjetas(datos, { desde: null, hasta, hoy })).map((i) => ({ id: i.extra.tarjetaId, nombre: vivos(datos.tarjetas).find((t) => t.id === i.extra.tarjetaId)?.nombre || i.titulo, valor: i.monto, fecha: i.fecha }));
  return { total: [...deudas, ...tarjetas].reduce((s, x) => s + x.valor, 0), deudas, tarjetas };
}

// Deudas y tarjetas con saldo, listas para planDePago. tasaMensual es fracción (0.02 = 2 %).
export function itemsPlan(datos, hoy) {
  const out = [];
  for (const d of activas(datos)) {
    const saldo = capitalPendienteDeuda(d, datos.pagosDeuda || [], hoy);
    if (!(saldo > 0)) continue;
    const dias = DIAS_PERIODO[d.frecuencia] || 30;
    const sig = estadoDeuda(d, datos.pagosDeuda || [], hoy).cuotas.find((c) => c.faltante > 0);
    out.push({ id: d.id, tipo: 'deuda', nombre: d.acreedor, saldo, tasaMensual: tasaDeuda(d).mensual || 0, minimo: Math.round(((d.valorCuota || 0) * 30) / dias), primeraFecha: sig?.fecha || null });
  }
  for (const t of vivos(datos.tarjetas).filter((x) => !x.archivada)) {
    const est = estadoTarjeta(t, datos.comprasTarjeta, datos.pagosTarjeta, datos.ajustesExtracto, hoy, { proyectarHasta: sumarDias(hoy, HORIZONTE_DIAS) });
    if (!(est.saldo > 0)) continue;
    const pm = proximoPagoMinimo(est, { saltarCubierto: true });
    const m = pm.valor;
    out.push({ id: t.id, tipo: 'tarjeta', nombre: t.nombre, saldo: est.saldo, tasaMensual: (t.tasaMensual || 0) / 100, minimo: m > 0 ? m : Math.round(est.saldo * 0.05), primeraFecha: pm.fechaLimite || null });
  }
  return out;
}

const MAX_MESES = 360;
function simular(items, presupuesto, estrategia, hoy, cascada) {
  const cara = (a, b) => b.tasaMensual - a.tasaMensual || a.saldo0 - b.saldo0;
  const pequena = (a, b) => a.saldo0 - b.saldo0 || b.tasaMensual - a.tasaMensual;
  const est = items.filter((x) => x.saldo > 0).map((x) => ({ ...x, saldo0: x.saldo, pagoPrimerMes: 0, mesK: null }));
  est.sort(estrategia === 'pequena' ? pequena : cara);
  // El mes 1 es el de la primera cuota real (la más temprana), sin irse antes del mes de hoy.
  const f0 = est.map((x) => x.primeraFecha).filter((f) => f && esFechaValida(f)).sort()[0];
  // Nunca después del mes siguiente: pagar la cuota por adelantado corría la fecha de «libre» un mes más tarde.
  const m0 = primerDiaMes(hoy);
  const base = f0 && primerDiaMes(f0) > m0 ? sumarMeses(m0, 1) : m0;
  let intereses = 0, k = 0;
  while (k < MAX_MESES && est.some((x) => x.saldo > 0)) {
    k++;
    for (const x of est) if (x.saldo > 0) { const i = Math.round(x.saldo * x.tasaMensual); x.saldo += i; intereses += i; }
    let sobra = presupuesto;
    const pagar = (x, v) => { const p = Math.max(0, Math.min(v, x.saldo, sobra)); x.saldo -= p; sobra -= p; if (k === 1) x.pagoPrimerMes += p; };
    for (const x of est) if (x.saldo > 0) pagar(x, x.minimo);
    if (cascada) for (const x of est) if (x.saldo > 0 && sobra > 0) pagar(x, sobra);
    for (const x of est) if (x.saldo <= 0 && x.mesK === null) x.mesK = k;
  }
  const termino = !est.some((x) => x.saldo > 0);
  const nombre = (kk) => (kk === null ? null : sumarMeses(base, kk - 1).slice(0, 7));
  return { termino, meses: termino ? k : null, intereses, mes: termino ? nombre(k) : null, orden: est.map((x) => ({ id: x.id, nombre: x.nombre, pagoPrimerMes: x.pagoPrimerMes, mesLibre: nombre(x.mesK) })) };
}

// estrategia: 'cara' (la de mayor tasa primero) o 'pequena' (la de menor saldo primero).
export function planDePago(items, presupuesto, estrategia, hoy) {
  const vivas = (items || []).filter((x) => x.saldo > 0);
  const minimos = vivas.reduce((s, x) => s + Math.min(x.minimo, x.saldo), 0);
  if (presupuesto < minimos) {
    // No alcanza: igual se reparte lo que hay, en el orden de la estrategia.
    const s0 = simular(vivas, Math.max(0, presupuesto), estrategia, hoy, false);
    return { alcanza: false, minimos, faltan: minimos - presupuesto, orden: s0.orden, mesLibre: s0.mes, meses: s0.meses, intereses: null, interesesSoloMinimos: null, ahorro: null };
  }
  const r = simular(vivas, presupuesto, estrategia, hoy, true);
  const m = simular(vivas, minimos, estrategia, hoy, false);
  const soloMin = m.termino ? m.intereses : null;
  return {
    alcanza: true, minimos, faltan: 0, orden: r.orden, mesLibre: r.mes, meses: r.meses, intereses: r.intereses,
    interesesSoloMinimos: soloMin, ahorro: soloMin !== null && r.termino ? soloMin - r.intereses : null,
  };
}

// Lo pagado y lo total de las deudas vivas (sin tarjetas), más el avance sobre lo que debes hoy.
// V15: `debes` es EXACTAMENTE «Lo que debes en total» (capital de deudas + saldo de tarjetas); `bajado` es lo que ya bajó de eso.
export function pagadoTotal(datos, hoy) {
  const pagos = datos.pagosDeuda || [];
  let pagado = 0, total = 0, bajado = 0, debes = 0;
  for (const d of activas(datos)) {
    const e = estadoDeuda(d, pagos, hoy);
    const cap = capitalPendienteDeuda(d, pagos, hoy, e);
    pagado += e.pagado; total += d.totalPagar || 0; debes += cap;
    bajado += Math.max(0, (capitalDeuda(d) ?? d.totalPagar ?? 0) - cap);
  }
  for (const t of vivos(datos.tarjetas).filter((x) => !x.archivada)) {
    const e = estadoTarjeta(t, datos.comprasTarjeta, datos.pagosTarjeta, datos.ajustesExtracto, hoy);
    debes += e.saldo;
    // Lo que bajó la tarjeta: lo pagado menos los intereses, el manejo y los cargos que se le sumaron.
    const pagadoT = vivos(datos.pagosTarjeta).filter((x) => x.tarjetaId === t.id && x.fecha <= hoy).reduce((s, x) => s + x.valor, 0);
    const cargos = e.extractos.filter((x) => !x.proyectado).reduce((s, x) => s + x.intereses + x.manejo + Math.max(0, x.ajuste), 0);
    bajado += Math.max(0, pagadoT - cargos);
  }
  const pct = bajado + debes > 0 ? Math.round((100 * bajado) / (bajado + debes)) : 0;
  return { pagado, total, bajado, debes, pct };
}

// V4: el gasto fijo y la cuota de la deuda caen en días distintos del mes.
export function fechaDelFijo(rec, fechaDeuda) {
  const fechaFijo = rec?.proximaFecha || null;
  return { distinta: !!(fechaFijo && fechaDeuda && fechaFijo.slice(8, 10) !== fechaDeuda.slice(8, 10)), fechaFijo, fechaDeuda };
}

// R6 #30: mientras la persona no escriba cuánto puede pagar, el plan arranca con la suma de los mínimos (no con lo que sobra del sueldo, que se ve irreal).
export function presupuestoInicial(d, minimos) {
  return Math.ceil(minimos || 0);
}

// R6 #31: lo que falta pagar del plan este mes (presupuesto − pagado en el mes − lo que ya se cuenta como cuota o mínimo pendiente).
export function faltaDelPlanMes(datos, hoy, presupuesto, yaContado = 0) {
  if (!(presupuesto > 0)) return 0;
  const mes = hoy.slice(0, 7);
  const delMes = (l) => vivos(l).filter((x) => String(x.fecha).slice(0, 7) === mes && x.fecha <= hoy).reduce((s, x) => s + (x.valor || 0), 0);
  const pagado = delMes(datos.pagosDeuda) + delMes(datos.pagosTarjeta);
  return Math.max(0, Math.round(presupuesto - pagado - yaContado));
}

// E24: un gasto fijo vivo con valor y día (o nombre) parecidos a la cuota de la deuda: se contaría dos veces.
const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const palabras = (t) => norm(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
export function gastoFijoParecido(deuda, recurrentes) {
  const cuota = deuda.valorCuota;
  if (!(cuota > 0)) return null;
  const diaD = deuda.fechaPrimeraCuota ? Number(deuda.fechaPrimeraCuota.slice(8, 10)) : null;
  const pa = palabras(deuda.acreedor);
  return vivos(recurrentes).find((r) => {
    if (r.activo === false || r.tipo !== 'gasto' || Math.abs(r.valor - cuota) > cuota * 0.1) return false;
    const diaR = r.proximaFecha ? Number(r.proximaFecha.slice(8, 10)) : null;
    const dia = diaD != null && diaR != null && Math.abs(diaD - diaR) <= 3;
    return dia || palabras(r.nombre).some((w) => pa.includes(w));
  }) || null;
}

// ---------- fechas (hoy, próximos, agenda, Google Calendar) ----------
const activas = (datos) => vivos(datos.deudas).filter((d) => d.estado !== 'cerrada');

// V5: con abono, «Pagaste $100.000 · falta $1.050.000» (nunca parece que ya se pagó todo).
const detalleCuota = (texto, abonado, falta) => (abonado > 0 ? `Pagaste ${formatoPesos(abonado)} · falta ${formatoPesos(falta)}` : texto);

export function fechasDeudas(datos, { desde = null, hasta, hoy }) {
  const items = [];
  const pagos = datos.pagosDeuda || [];
  const cuenta = cuentaDePago(datos).nombre;
  const cuentaTexto = cuenta ? `de ${cuenta}` : undefined;
  for (const d of activas(datos)) {
    const est = estadoDeuda(d, pagos, hoy);
    const diaria = d.frecuencia === 'diaria';
    const total = est.cuotas.length;
    const base = {
      modulo: 'deudas', tipo: 'pago', titulo: `Pagar: ${d.acreedor}`,
      ruta: `deuda?id=${d.id}`, enCalendario: !diaria, marca: null,
    };
    const limite = diaria ? (hasta < hoy ? hasta : hoy) : hasta;
    const pendientes = est.cuotas.filter((c) => c.faltante > 0 && c.fecha <= limite);
    if (desde === null) {
      if (pendientes.length) {
        const primera = pendientes[0];
        const monto = pendientes.reduce((s, c) => s + c.faltante, 0);
        items.push({
          ...base, clave: `deuda:${d.id}:${primera.n}`, fecha: primera.fecha,
          detalle: detalleCuota(pendientes.length > 1 ? `${pendientes.length} cuotas atrasadas` : `Cuota ${primera.n} de ${total}`, pendientes.reduce((s, c) => s + (c.abonado || 0), 0), monto),
          monto, vencido: primera.fecha < hoy, cuentaTexto,
          acciones: [{ clave: 'pague', texto: `Pagar ${formatoPesos(monto)}`, variante: 'primario' }],
          extra: { deudaId: d.id },
        });
      } else {
        // Si hoy se registró un pago, se muestra marcado para poder deshacerlo.
        const hechos = vivos(pagos).filter((x) => x.deudaId === d.id && x.tipo === 'pago' && x.fecha === hoy)
          .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
        const ultimo = hechos[hechos.length - 1];
        if (ultimo && hoy <= hasta) {
          items.push({
            ...base, clave: `deuda:${d.id}:pago:${hoy}`, fecha: hoy, enCalendario: false,
            detalle: '', monto: ultimo.valor, vencido: false, acciones: [],
            marca: { texto: `Pagado ✓ ${formatoPesos(ultimo.valor)}`, tono: 'ok', deshacer: 'deshacer' },
            extra: { deudaId: d.id, pagoId: ultimo.id },
          });
        }
      }
      continue;
    }
    for (const c of est.cuotas) {
      if (c.faltante <= 0 || c.fecha < desde || c.fecha > limite) continue;
      items.push({
        ...base, clave: `deuda:${d.id}:${c.n}`, fecha: c.fecha, detalle: detalleCuota(`Cuota ${c.n} de ${total}`, c.abonado || 0, c.faltante),
        monto: c.faltante, vencido: c.fecha < hoy, cuentaTexto,
        acciones: [{ clave: 'pague', texto: `Pagar ${formatoPesos(c.faltante)}`, variante: 'primario' }],
        extra: { deudaId: d.id },
      });
    }
  }
  return items.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.titulo.localeCompare(b.titulo, 'es'));
}

export function aportePatrimonio(datos, hoy) {
  const pagos = datos.pagosDeuda || [];
  const valor = activas(datos).reduce((s, d) => s + capitalPendienteDeuda(d, pagos, hoy), 0);
  return { tienes: [], debes: [{ id: 'deudas', emoji: '🧾', texto: 'Mis deudas', valor, ayuda: 'deuda-saldo', ruta: 'deudas' }] };
}

// Solo el interés de cada pago es gasto; el capital no (va en «otros movimientos» del reporte).
// V7: interés de cada pago = lo que creció la deuda desde el pago anterior (la misma cuenta de la ficha).
export function transaccionesDeudas(datos, desde, hasta) {
  const out = [];
  for (const d of vivos(datos.deudas)) {
    const todos = vivos(datos.pagosDeuda).filter((x) => x.deudaId === d.id)
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
    todos.forEach((p, i) => {
      if (p.tipo === 'abono' || p.fecha < desde || p.fecha > hasta) return;
      const previos = todos.slice(0, i);
      const antes = capitalPendienteDeuda(d, previos, p.fecha);
      if (!(antes > 0)) return; // ya no se debía nada: no hay interés que contar
      // Lo que creció la deuda desde el pago anterior (o desde el inicio) hasta este pago, con tope en lo pagado (igual que interesesDeLosDias).
      const desdeF = i ? todos[i - 1].fecha : d.fechaInicio;
      const crecio = desdeF ? antes - capitalPendienteDeuda(d, previos, desdeF) : p.valor - (antes - capitalPendienteDeuda(d, [...previos, p], p.fecha));
      const interes = Math.max(0, Math.min(p.valor, crecio));
      if (interes > 0) out.push({ fecha: p.fecha, tipo: 'gasto', valor: interes, categoriaId: 'cat-intereses-pagados', negocioId: d.negocioId || 'neg-personal', origen: 'pagosDeuda', ref: { col: 'pagosDeuda', id: p.id }, texto: `Intereses · ${d.acreedor}` });
    });
  }
  return out;
}

// ---------- bloque «Tus deudas» de Inicio ----------
const debesEn = (datos, fecha) => {
  const pagos = datos.pagosDeuda || [];
  const deudas = activas(datos).filter((d) => !d.fechaInicio || d.fechaInicio <= fecha).reduce((s, d) => s + capitalPendienteDeuda(d, pagos, fecha), 0);
  return deudas + vivos(datos.tarjetas).filter((t) => !t.archivada).reduce((s, t) => s + estadoTarjeta(t, datos.comprasTarjeta, datos.pagosTarjeta, datos.ajustesExtracto, fecha).saldo, 0);
};

// Mínimos de una fecha: el presupuesto sin ingresos fijos se toma de los del inicio del mes, así pagar de más no lo baja ni aleja la fecha.
const minimosDe = (datos, fecha) => itemsPlan(datos, fecha).reduce((s, x) => s + Math.min(x.minimo, x.saldo), 0);

export function resumenDeudasInicio(datos, hoy, { presupuesto } = {}) {
  const items = itemsPlan(datos, hoy);
  const vacio = { hay: false, mesLibre: null, bajado: 0, debes: 0, pct: 0, bajasteMes: 0, siguiente: null, totalMes: 0, tarjetasMes: 0, consejo: null };
  if (!items.length) return vacio;
  const minimos = items.reduce((s, x) => s + Math.min(x.minimo, x.saldo), 0);
  const guardado = datos.ajustes?.presupuestoDeudas;
  const pres = Number.isInteger(presupuesto) && presupuesto > 0 ? presupuesto : Number.isInteger(guardado) && guardado > 0 ? guardado : presupuestoInicial(datos, Math.max(minimos, minimosDe(datos, `${hoy.slice(0, 7)}-01`)));
  const plan = planDePago(items, pres, 'cara', hoy);
  const mesLibre = plan.mesLibre;
  const pt = pagadoTotal(datos, hoy);
  const bajasteMes = Math.max(0, debesEn(datos, `${hoy.slice(0, 7)}-01`) - pt.debes);

  const nombreDe = (col, id) => vivos(datos[col]).find((x) => x.id === id);
  const limite = sumarDias(hoy, 45);
  const candidatos = [
    ...fechasDeudas(datos, { desde: null, hasta: hoy, hoy }),
    ...fechasDeudas(datos, { desde: sumarDias(hoy, 1), hasta: limite, hoy }),
    ...fechasTarjetas(datos, { desde: null, hasta: limite, hoy }),
  ].filter((i) => i.tipo === 'pago' && !i.marca && i.monto > 0)
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  // W18: primero lo que vence en 7 días o está atrasado; si no hay nada urgente, el extra va a la 1.ª del plan.
  const c = candidatos.find((i) => i.fecha <= sumarDias(hoy, 7));
  const p1 = plan.orden?.[0];
  const siguiente = !c ? (p1 ? { tipo: items.find((x) => x.id === p1.id)?.tipo === 'tarjeta' ? 'tarjeta' : 'deuda', id: p1.id, nombre: p1.nombre, extra: true, valor: 0, fecha: null, vencido: false } : null) : (c.modulo === 'tarjetas'
    ? { tipo: 'tarjeta', id: c.extra.tarjetaId, nombre: nombreDe('tarjetas', c.extra.tarjetaId)?.nombre || c.titulo, valor: c.monto, fecha: c.fecha, vencido: c.fecha < hoy, cuentaTexto: c.cuentaTexto }
    : { tipo: 'deuda', id: c.extra.deudaId, nombre: nombreDe('deudas', c.extra.deudaId)?.acreedor || c.titulo, valor: c.monto, fecha: c.fecha, vencido: c.fecha < hoy, cuentaTexto: c.cuentaTexto });

  const mes = pagosDelMes(datos, hoy);
  const mejor = planDePago(items, pres + 100000, 'cara', hoy).mesLibre;
  const consejo = mejor && (!mesLibre || mejor < mesLibre) ? { extra: 100000, mesLibre: mejor } : null;
  return { hay: true, mesLibre, bajado: pt.bajado, debes: pt.debes, pct: pt.pct, bajasteMes, siguiente, totalMes: mes.total, tarjetasMes: mes.tarjetas.reduce((s, x) => s + x.valor, 0), consejo };
}

export function alertasDeudas(datos, hoy) {
  const out = [];
  for (const d of activas(datos)) {
    const est = estadoDeuda(d, datos.pagosDeuda || [], hoy);
    if (est.vencido > 0) {
      out.push({ id: `deuda-atrasada-${d.id}`, tono: 'peligro', emoji: '⏰', texto: `Tienes ${formatoPesos(est.vencido)} atrasados con ${d.acreedor}`, ruta: `deuda?id=${d.id}`, prioridad: 3 });
    } else if (est.proximaCuota && est.saldo > 0) {
      const dias = Math.round((Date.parse(est.proximaCuota.fecha) - Date.parse(hoy)) / 86400000);
      if (dias >= 0 && dias <= 3 && d.frecuencia !== 'diaria') {
        out.push({ id: `deuda-vence-${d.id}`, tono: 'alerta', emoji: '🧾', texto: `Tu cuota con ${d.acreedor} vence ${formatoRelativo(est.proximaCuota.fecha, hoy)}: ${formatoPesos(est.proximaCuota.faltante)}`, ruta: `deuda?id=${d.id}`, prioridad: 2 });
      }
    }
  }
  return out;
}
