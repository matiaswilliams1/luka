// Mis deudas (lo que YO debo). Módulo puro: reutiliza el motor de préstamos (una deuda es un préstamo al revés).
import { sumarDias, sumarMeses, esFechaValida, formatoRelativo } from './fechas.js';
import { formatoPesos } from './dinero.js';
import { estadoPrestamo, FRECUENCIAS } from './prestamos.js';
import { tasaReal } from './tasa.js';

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

export function tasaRealDeuda(d) {
  if (!(d.recibido > 0)) return null;
  return tasaReal(comoPrestamo(d));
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
    if (pago.valor > saldo) e.valor = `El pago supera el saldo de ${formatoPesos(saldo)}`;
  }
  return { ok: Object.keys(e).length === 0, errores: e };
}

// Lo que falta de la cuota de hoy o vencida; si no hay, de la próxima. Nunca más que el saldo.
export function pagoSugeridoDeuda(d, est) {
  const ahora = est.vencido + (est.cuotaHoy ? est.cuotaHoy.faltante : 0);
  const cuota = ahora > 0 ? ahora : (est.proximaCuota?.faltante || d.valorCuota);
  return Math.max(0, Math.min(est.saldo, cuota));
}

export function interesDePago(d, valor) {
  if (!(d.recibido > 0) || !(d.totalPagar > 0)) return 0;
  return Math.round((valor * (d.totalPagar - d.recibido)) / d.totalPagar);
}

// ---------- estrategias: avalancha y bola de nieve ----------
export const RAZONES = {
  avalancha: 'Tiene la tasa más alta: cada mes te cobra más',
  'bola-de-nieve': 'Es la más pequeña: la terminas rápido y te motivas',
};

export function ordenPago(lista, estrategia) {
  const tasa = (x) => (x.tasaMensual == null ? -Infinity : x.tasaMensual);
  const porTasa = (a, b) => tasa(b) - tasa(a) || a.saldo - b.saldo;
  const porSaldo = (a, b) => a.saldo - b.saldo || tasa(b) - tasa(a);
  const key = estrategia === 'bola-de-nieve' ? 'bola-de-nieve' : 'avalancha';
  return (lista || [])
    .filter((x) => x.saldo > 0)
    .sort(key === 'avalancha' ? porTasa : porSaldo)
    .map((x, i) => ({ ...x, puesto: i + 1, razon: RAZONES[key] }));
}

// ---------- fechas (hoy, próximos, agenda, Google Calendar) ----------
const activas = (datos) => vivos(datos.deudas).filter((d) => d.estado !== 'cerrada');

export function fechasDeudas(datos, { desde = null, hasta, hoy }) {
  const items = [];
  const pagos = datos.pagosDeuda || [];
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
          detalle: pendientes.length > 1 ? `${pendientes.length} cuotas atrasadas` : `Cuota ${primera.n} de ${total}`,
          monto, vencido: primera.fecha < hoy,
          acciones: [{ clave: 'pague', texto: `Pagué · ${formatoPesos(monto)}`, variante: 'primario' }],
          extra: { deudaId: d.id },
        });
      } else {
        // Si hoy se registró un pago, se muestra marcado para poder deshacerlo.
        const hechos = vivos(pagos).filter((x) => x.deudaId === d.id && x.tipo === 'pago' && x.fecha === hoy)
          .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
        const ultimo = hechos[hechos.length - 1];
        if (ultimo && hoy <= hasta) {
          items.push({
            ...base, clave: `deuda:${d.id}:${est.cuotaHoy ? est.cuotaHoy.n : est.cuotasPagadas}`, fecha: hoy,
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
        ...base, clave: `deuda:${d.id}:${c.n}`, fecha: c.fecha, detalle: `Cuota ${c.n} de ${total}`,
        monto: c.faltante, vencido: c.fecha < hoy,
        acciones: [{ clave: 'pague', texto: `Pagué · ${formatoPesos(c.faltante)}`, variante: 'primario' }],
        extra: { deudaId: d.id },
      });
    }
  }
  return items.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.titulo.localeCompare(b.titulo, 'es'));
}

export function aportePatrimonio(datos, hoy) {
  const pagos = datos.pagosDeuda || [];
  const valor = activas(datos).reduce((s, d) => s + estadoDeuda(d, pagos, hoy).saldo, 0);
  return { tienes: [], debes: [{ id: 'deudas', emoji: '🧾', texto: 'Mis deudas', valor, ayuda: 'deuda-saldo', ruta: 'deudas' }] };
}

// Con plata recibida solo el interés de cada pago es gasto; sin plata recibida, el pago completo.
export function transaccionesDeudas(datos, desde, hasta) {
  const out = [];
  for (const p of vivos(datos.pagosDeuda)) {
    if (p.fecha < desde || p.fecha > hasta) continue;
    const d = vivos(datos.deudas).find((x) => x.id === p.deudaId);
    if (!d) continue;
    if (d.recibido > 0) {
      const interes = interesDePago(d, p.valor);
      if (interes > 0) out.push({ fecha: p.fecha, tipo: 'gasto', valor: interes, categoriaId: 'cat-intereses-pagados', negocioId: d.negocioId || 'neg-personal', origen: 'pagosDeuda', ref: { col: 'pagosDeuda', id: p.id }, texto: `Intereses · ${d.acreedor}` });
    } else if (p.valor > 0) {
      out.push({ fecha: p.fecha, tipo: 'gasto', valor: p.valor, categoriaId: d.categoriaId || 'cat-otros-gasto', negocioId: d.negocioId || 'neg-personal', origen: 'pagosDeuda', ref: { col: 'pagosDeuda', id: p.id }, texto: `Pago · ${d.acreedor}` });
    }
  }
  return out;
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
