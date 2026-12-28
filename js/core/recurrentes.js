// Gastos e ingresos que se repiten (arriendo, Netflix, honorarios fijos…). Módulo puro.
import { sumarDias, sumarMeses, diasEntre, esFechaValida, formatoCorto, conEl } from './fechas.js';
import { formatoPesos } from './dinero.js';
import { cuentaQueAlcance } from './capital.js';
import { fechaPagoEquipo } from './equipo.js';
import { contactoFijo } from './clientes.js';

export const FRECUENCIAS_REC = ['semanal', 'dos-al-mes', 'quincenal', 'mensual', 'anual', 'cada-n'];

// «El 15 y a fin de mes»: el día de pago de la fecha o el siguiente (el mismo cálculo del equipo).
const el15oFin = (f) => fechaPagoEquipo('quincenal', f);

const vivos = (l) => (l || []).filter((x) => !x.deleted);

// Fecha de la ocurrencia número k (k = 0 es fechaInicio). Siempre se calcula desde el ancla, no encadenada.
export function ocurrencia(rec, k) {
  const fi = rec.fechaInicio;
  switch (rec.frecuencia) {
    case 'semanal': return sumarDias(fi, 7 * k);
    case 'dos-al-mes': {
      const ancla = el15oFin(fi), n = (ancla.slice(8) === '15' ? 0 : 1) + k; // media quincena contada desde el mes del ancla
      const mes = sumarMeses(`${ancla.slice(0, 7)}-01`, Math.floor(n / 2));
      return el15oFin(n % 2 ? `${mes.slice(0, 7)}-16` : mes);
    }
    case 'quincenal': return sumarDias(fi, 15 * k);
    case 'mensual': return sumarMeses(fi, k);
    case 'anual': return sumarMeses(fi, 12 * k);
    case 'cada-n': return sumarDias(fi, (Number(rec.cadaDias) || 1) * k);
    default: throw new Error('Frecuencia desconocida');
  }
}

const MAX_DIAS = { semanal: 7, 'dos-al-mes': 16, quincenal: 15, mensual: 31, anual: 366 };

// Primer k cuya ocurrencia es > despuesDe (o ≥ si incluir).
function primerK(rec, despuesDe, incluir = false) {
  const paso = rec.frecuencia === 'cada-n' ? (Number(rec.cadaDias) || 1) : (MAX_DIAS[rec.frecuencia] || 1);
  let k = Math.max(0, Math.floor(diasEntre(rec.fechaInicio, despuesDe) / paso) - 1);
  for (let i = 0; i < 100000; i++, k++) {
    const f = ocurrencia(rec, k);
    if (incluir ? f >= despuesDe : f > despuesDe) return k;
  }
  throw new Error('Recurrente fuera de rango');
}

export function siguienteFecha(rec, despuesDe) {
  return ocurrencia(rec, primerK(rec, despuesDe));
}

// T13: el día `dia` de este mes (o el último día si el mes es más corto).
export function fechaEsteMes(dia, hoy) {
  const [y, m] = hoy.split('-').map(Number);
  const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
}

export function normalizarRecurrente(campos) {
  const c = { ...campos };
  c.activo = c.activo === undefined ? true : !!c.activo;
  c.proximaFecha = c.proximaFecha || c.fechaInicio;
  if (c.frecuencia === 'dos-al-mes') for (const k of ['fechaInicio', 'proximaFecha']) if (esFechaValida(c[k])) c[k] = el15oFin(c[k]);
  c.nota = c.nota || '';
  c.cuentaId = c.cuentaId || null;
  c.categoriaId = c.categoriaId || null;
  c.negocioId = c.negocioId || 'neg-personal';
  c.clienteId = c.clienteId || null;
  c.servicioId = c.servicioId || null;
  c.cadaDias = c.frecuencia === 'cada-n' ? Number(c.cadaDias) || null : null;
  return c;
}

export function validarRecurrente(r) {
  const errores = {};
  if (!String(r.nombre || '').trim()) errores.nombre = 'Escribe un nombre';
  if (!Number.isInteger(r.valor) || r.valor < 1) errores.valor = 'Escribe un valor mayor que cero';
  if (!['gasto', 'ingreso', 'servicio'].includes(r.tipo)) errores.tipo = 'Elige si es gasto o ingreso';
  if (!FRECUENCIAS_REC.includes(r.frecuencia)) errores.frecuencia = 'Elige cada cuánto se repite';
  if (r.frecuencia === 'cada-n' && !(Number.isInteger(r.cadaDias) && r.cadaDias >= 1)) errores.cadaDias = 'Escribe cada cuántos días (1 o más)';
  if (!esFechaValida(r.fechaInicio)) errores.fechaInicio = 'Elige una fecha válida';
  if (r.proximaFecha !== undefined && !esFechaValida(r.proximaFecha)) errores.proximaFecha = 'Elige una fecha válida';
  if ((r.tipo === 'gasto' || r.tipo === 'ingreso') && !r.cuentaId) errores.cuentaId = 'Elige una cuenta';
  return { ok: Object.keys(errores).length === 0, errores };
}

// Los que ya tocan: activos y con próxima fecha de hoy o anterior.
export function pendientes(recs, hoy) {
  return vivos(recs).filter((r) => r.activo !== false && r.proximaFecha <= hoy);
}

// Abonos: pagos con `parcial` de una misma fecha. Lo que falta se calcula siempre de ellos, así corregir o borrar uno lo arregla solo.
export const abonadoAlFijo = (rec, movimientos, fecha = rec.proximaFecha) => vivos(movimientos)
  .reduce((s, m) => s + (m.parcial && m.recurrenteId === rec.id && m.recurrenteFecha === fecha ? m.valor : 0), 0);

// La fecha que de verdad sigue pendiente y cuánto le falta. Si los abonos ya la completaron (dos celulares), es la siguiente.
export function loQueFalta(rec, movimientos) {
  let fecha = rec.proximaFecha, abonado = abonadoAlFijo(rec, movimientos, fecha);
  while (abonado > 0 && abonado >= rec.valor) { fecha = siguienteFecha(rec, fecha); abonado = abonadoAlFijo(rec, movimientos, fecha); }
  return { fecha, abonado, falta: rec.valor - abonado };
}

// Al corregir un abono (ya guardado; `valorAntes`, el que tenía): la fecha en que queda la serie, o null si no cambia.
export function fechaAlCorregirAbono(rec, mov, valorAntes, movimientos) {
  if (!mov.parcial) return null;
  const { fecha } = loQueFalta(rec, movimientos);
  if (fecha !== rec.proximaFecha) return fecha;
  return abonadoAlFijo(rec, movimientos, mov.recurrenteFecha) < rec.valor ? fechaAlBorrarPago(rec, { ...mov, valor: valorAntes }, movimientos) : null;
}

// Crea el movimiento de la ocurrencia y avanza la serie. Con `abono`, solo avanza si completa lo que falta.
// Lanza Error con tipo 'servicio' (eso lo maneja Servicios).
export function marcarHecho(rec, { fecha, valor, cuentaId = rec.cuentaId, movimientos = [], abono = false }) {
  if (rec.tipo !== 'gasto' && rec.tipo !== 'ingreso') throw new Error('Solo los gastos e ingresos fijos se marcan aquí');
  const p = loQueFalta(rec, movimientos);
  valor ??= p.falta;
  const completa = !abono || valor >= p.falta;
  return {
    movimiento: {
      tipo: rec.tipo, valor, fecha, cuentaId, cuentaDestinoId: null,
      categoriaId: rec.categoriaId || null, negocioId: rec.negocioId || 'neg-personal', nota: completa ? rec.nombre : `${rec.nombre} (abono)`,
      recurrenteId: rec.id, recurrenteFecha: p.fecha, ...(!completa || p.abonado > 0 ? { parcial: true } : {}),
    },
    cambios: { proximaFecha: completa ? siguienteFecha(rec, p.fecha) : p.fecha },
  };
}

// Fecha de la ocurrencia que cubrió un pago. Pagos viejos no guardaron recurrenteFecha: se toma la más vieja
// entre la última ocurrencia en o antes del pago y la anterior a proximaFecha.
export function fechaCubierta(rec, mov) {
  if (mov.recurrenteFecha) return mov.recurrenteFecha;
  const k = Math.min(primerK(rec, mov.fecha) - 1, primerK(rec, rec.proximaFecha, true) - 1);
  return k < 0 ? rec.fechaInicio : ocurrencia(rec, k);
}

// V9: al borrar el pago de un fijo, la fecha que vuelve a quedar pendiente (o null si no se puede saber).
// `movimientos` es la lista sin el pago borrado o con él (se ignora por id).
export function fechaAlBorrarPago(rec, mov, movimientos) {
  const cubierta = fechaCubierta(rec, mov);
  // Abonos que no la completaron: si la serie siguió fue porque la persona no quiso pagar el resto. No revive.
  if (mov.parcial && abonadoAlFijo(rec, (movimientos || []).filter((o) => o.id !== mov.id), cubierta) + mov.valor < rec.valor) return null;
  const hayPosterior = (movimientos || []).some((o) => !o.deleted && o.id !== mov.id && o.recurrenteId === rec.id && (o.recurrenteFecha || fechaCubierta(rec, o)) > cubierta);
  return rec.proximaFecha > cubierta && !hayPosterior ? cubierta : null;
}

// V31: «¿Pagar por adelantado?» solo si faltan más de 7 días.
export function pedirAdelanto(fecha, hoy) {
  return !!fecha && diasEntre(hoy, fecha) > 7;
}

const normNombre = (s) => sinTildes(s).replace(/\s+/g, ' ').trim();
// V11: otro ingreso o servicio mensual vivo y activo del mismo cliente (o mismo nombre).
export function fijoDuplicado(rec, recurrentes) {
  const n = normNombre(rec.nombre);
  return vivos(recurrentes).find((o) => o.id !== rec.id && o.activo !== false && (o.tipo === 'servicio' || o.tipo === 'ingreso')
    && ((rec.clienteId && o.clienteId === rec.clienteId) || (n && normNombre(o.nombre) === n))) || null;
}

export function omitir(rec) {
  return { proximaFecha: siguienteFecha(rec, rec.proximaFecha) };
}

// C19: deshace «Saltar este mes»: vuelve a la fecha que tenía y borra la marca.
export function deshacerSalto(rec) {
  return { proximaFecha: rec.ultimoSalto.desde, ultimoSalto: null };
}

// C10: texto de la confirmación al marcar un fijo de un mes futuro.
export function textoAdelantado(rec, fecha, hoy) {
  const mes = new Date(`${fecha}T12:00:00Z`).toLocaleDateString('es-CO', { month: 'long', timeZone: 'UTC' });
  return rec.tipo === 'ingreso'
    ? `Esto anota que ya te pagaron ${rec.nombre} de ${mes}. Queda con la fecha de hoy.`
    : `Esto anota que ya pagaste ${rec.nombre} de ${mes}. Queda con la fecha de hoy.`;
}

const sinTildes = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const REGLAS_CAT = [
  [/medicamento|droguer|eps|medic/, ['salud', 'medicamento']],
  [/arriendo|alquiler/, ['vivienda', 'arriendo']],
  [/\b(luz|agua|gas|internet|celular|plan)\b/, ['servicios']],
  [/colegio|universidad|pension/, ['educa', 'colegio']],
  [/gasolina/, ['gasolina', 'transporte']],
  [/peaje|soat/, ['transporte', 'gasolina']],
  [/mercado/, ['mercado', 'comida']],
];
// C26: sugiere una categoría por el nombre del fijo. Devuelve el id o null.
export function categoriaPorNombre(nombre, categorias) {
  const n = sinTildes(nombre);
  const cats = (categorias || []).filter((c) => c && !c.deleted);
  for (const [re, claves] of REGLAS_CAT) {
    if (!re.test(n)) continue;
    for (const k of claves) {
      const c = cats.find((x) => sinTildes(x.nombre).includes(k));
      if (c) return c.id;
    }
  }
  return null;
}

// Cuenta con que se marcaría el fijo: la que escogió la persona, siempre; si no, efectivo o la primera (en un gasto, una que alcance).
export function cuentaDelFijo(datos, r) {
  const act = (datos.cuentas || []).filter((c) => !c.deleted && !c.archivada);
  if (act.some((c) => c.id === r.cuentaId)) return r.cuentaId;
  const id = (act.find((c) => c.tipo === 'efectivo') || act[0])?.id || null;
  return r.tipo === 'gasto' ? cuentaQueAlcance(datos, id, r.valor) : id;
}

// Ítems para Hoy, Próximos, Agenda y Calendar. Sin `desde`: solo la próxima fecha si ya llegó. Con `desde`: todas las del rango.
export function fechasRecurrentes(datos, { desde, hasta, hoy }) {
  const out = [];
  for (const r of vivos(datos.recurrentes)) {
    if (r.tipo === 'servicio' || r.activo === false) continue;
    const gasto = r.tipo === 'gasto';
    const p = loQueFalta(r, datos.movimientos);
    let fechas = [];
    if (desde == null) {
      if (p.fecha <= hasta) fechas = [p.fecha];
    } else {
      let k = primerK(r, p.fecha, true);
      for (let i = 0; i < 400; i++, k++) {
        const f = ocurrencia(r, k);
        if (f > hasta) break;
        if (f >= desde) fechas.push(f);
      }
    }
    if (desde == null) {
      // Lo ya pagado hoy sigue en Hoy como «Pagado ✓» con Deshacer.
      for (const m of vivos(datos.movimientos)) {
        if (m.recurrenteId !== r.id || m.fecha !== hoy) continue;
        out.push({
          clave: `rec-hecho:${m.id}`, modulo: 'personal', tipo: gasto ? 'pago' : 'cobro', fecha: hoy,
          titulo: `${gasto ? 'Pagar' : 'Recibir'}: ${r.nombre}`, detalle: '', monto: m.valor, vencido: false,
          ruta: 'recurrentes', enCalendario: false, acciones: [],
          marca: { texto: `${m.parcial && abonadoAlFijo(r, datos.movimientos, m.recurrenteFecha) < r.valor ? 'Abonado' : gasto ? 'Pagado' : 'Recibido'} ✓ ${formatoPesos(m.valor)}`, tono: 'ok', deshacer: 'deshacer', editar: 'editar' },
          extra: { recId: r.id, movId: m.id },
        });
      }
    }
    if (desde == null && r.ultimoSalto?.fecha === hoy) {
      out.push({
        clave: `rec-salto:${r.id}:${hoy}`, modulo: 'personal', tipo: gasto ? 'pago' : 'cobro', fecha: hoy,
        titulo: r.nombre, detalle: '', monto: r.valor, vencido: false, ruta: 'recurrentes', enCalendario: false, acciones: [],
        marca: { texto: `Saltado ${r.frecuencia === 'dos-al-mes' ? 'esta vez' : 'este mes'} · vuelve ${conEl(r.proximaFecha, hoy)}`, tono: 'neutro', deshacer: 'deshacer' },
        extra: { recId: r.id },
      });
    }
    const cn = (datos.cuentas || []).find((c) => c.id === cuentaDelFijo(datos, r))?.nombre;
    for (const f of fechas) {
      const esta = f === p.fecha;
      out.push({
        clave: `rec:${r.id}:${f}`, modulo: 'personal', tipo: gasto ? 'pago' : 'cobro', fecha: f,
        titulo: `${gasto ? 'Pagar' : 'Recibir'}: ${r.nombre}`, detalle: esta && p.abonado > 0 ? `Abonaste ${formatoPesos(p.abonado)} de ${formatoPesos(r.valor)}` : '', monto: esta ? p.falta : r.valor, vencido: f < hoy,
        ruta: 'recurrentes', enCalendario: true,
        // Solo la próxima repetición se paga o se salta; las de más adelante son informativas (la acción actuaría sobre otro mes).
        acciones: esta ? [
          { clave: 'hecho', texto: gasto ? 'Ya pagué' : 'Ya me pagaron', variante: 'primario' },
          ...(gasto ? [{ clave: 'abonar', texto: 'Ya pagué una parte', variante: 'secundario' }] : []),
          { clave: 'omitir', texto: p.abonado > 0 ? 'No pagar el resto' : r.frecuencia === 'dos-al-mes' ? 'No aplica esta vez' : 'No aplica este mes', variante: 'secundario' },
        ] : [],
        cuentaTexto: cn ? `se anota en ${cn}` : '',
        marca: null, extra: { recId: r.id, ...(gasto ? {} : contactoFijo(datos, r, f, hoy)) },
      });
    }
  }
  return out;
}

// Cuánto suman al mes (aproximado): mensual×1, quincenal×2, semanal×52/12, anual/12, cada N días × 30,4375/N.
export function totalMensual(recs, tipo = 'gasto') {
  let t = 0;
  for (const r of vivos(recs)) {
    if (r.tipo !== tipo || r.activo === false) continue;
    const v = r.valor;
    if (r.frecuencia === 'mensual') t += v;
    else if (r.frecuencia === 'quincenal' || r.frecuencia === 'dos-al-mes') t += v * 2;
    else if (r.frecuencia === 'semanal') t += v * 52 / 12;
    else if (r.frecuencia === 'anual') t += v / 12;
    else if (r.frecuencia === 'cada-n' && r.cadaDias >= 1) t += v * 30.4375 / r.cadaDias;
  }
  return Math.round(t);
}
