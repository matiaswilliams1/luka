// Gastos e ingresos que se repiten (arriendo, Netflix, honorarios fijos…). Módulo puro.
import { sumarDias, sumarMeses, diasEntre, esFechaValida } from './fechas.js';
import { formatoPesos } from './dinero.js';

export const FRECUENCIAS_REC = ['semanal', 'quincenal', 'mensual', 'anual', 'cada-n'];

const vivos = (l) => (l || []).filter((x) => !x.deleted);

// Fecha de la ocurrencia número k (k = 0 es fechaInicio). Siempre se calcula desde el ancla, no encadenada.
export function ocurrencia(rec, k) {
  const fi = rec.fechaInicio;
  switch (rec.frecuencia) {
    case 'semanal': return sumarDias(fi, 7 * k);
    case 'quincenal': return sumarDias(fi, 15 * k);
    case 'mensual': return sumarMeses(fi, k);
    case 'anual': return sumarMeses(fi, 12 * k);
    case 'cada-n': return sumarDias(fi, (Number(rec.cadaDias) || 1) * k);
    default: throw new Error('Frecuencia desconocida');
  }
}

const MAX_DIAS = { semanal: 7, quincenal: 15, mensual: 31, anual: 366 };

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

// Crea el movimiento de la ocurrencia y avanza la serie. Lanza Error con tipo 'servicio' (eso lo maneja Servicios).
export function marcarHecho(rec, { fecha, valor = rec.valor, cuentaId = rec.cuentaId }) {
  if (rec.tipo !== 'gasto' && rec.tipo !== 'ingreso') throw new Error('Solo los gastos e ingresos fijos se marcan aquí');
  return {
    movimiento: {
      tipo: rec.tipo, valor, fecha, cuentaId, cuentaDestinoId: null,
      categoriaId: rec.categoriaId || null, negocioId: rec.negocioId || 'neg-personal', nota: rec.nombre, recurrenteId: rec.id, recurrenteFecha: rec.proximaFecha,
    },
    cambios: { proximaFecha: siguienteFecha(rec, rec.proximaFecha) },
  };
}

// Fecha de la ocurrencia que cubrió un pago. Pagos viejos no guardaron recurrenteFecha: se toma la más vieja
// entre la última ocurrencia en o antes del pago y la anterior a proximaFecha.
export function fechaCubierta(rec, mov) {
  if (mov.recurrenteFecha) return mov.recurrenteFecha;
  const k = Math.min(primerK(rec, mov.fecha) - 1, primerK(rec, rec.proximaFecha, true) - 1);
  return k < 0 ? rec.fechaInicio : ocurrencia(rec, k);
}

export function omitir(rec) {
  return { proximaFecha: siguienteFecha(rec, rec.proximaFecha) };
}

// Ítems para Hoy, Próximos, Agenda y Calendar. Sin `desde`: solo la próxima fecha si ya llegó. Con `desde`: todas las del rango.
export function fechasRecurrentes(datos, { desde, hasta, hoy }) {
  const out = [];
  for (const r of vivos(datos.recurrentes)) {
    if (r.tipo === 'servicio' || r.activo === false) continue;
    const gasto = r.tipo === 'gasto';
    let fechas = [];
    if (desde == null) {
      if (r.proximaFecha <= hasta) fechas = [r.proximaFecha];
    } else {
      let k = primerK(r, r.proximaFecha, true);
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
          marca: { texto: `${gasto ? 'Pagado' : 'Recibido'} ✓ ${formatoPesos(m.valor)}`, tono: 'ok', deshacer: 'deshacer', editar: 'editar' },
          extra: { recId: r.id, movId: m.id },
        });
      }
    }
    for (const f of fechas) {
      out.push({
        clave: `rec:${r.id}:${f}`, modulo: 'personal', tipo: gasto ? 'pago' : 'cobro', fecha: f,
        titulo: `${gasto ? 'Pagar' : 'Recibir'}: ${r.nombre}`, detalle: '', monto: r.valor, vencido: f < hoy,
        ruta: 'recurrentes', enCalendario: true,
        acciones: [
          { clave: 'hecho', texto: gasto ? 'Pagado' : 'Recibido', variante: 'primario' },
          { clave: 'omitir', texto: 'Omitir esta vez', variante: 'secundario' },
        ],
        marca: null, extra: { recId: r.id },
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
    else if (r.frecuencia === 'quincenal') t += v * 2;
    else if (r.frecuencia === 'semanal') t += v * 52 / 12;
    else if (r.frecuencia === 'anual') t += v / 12;
    else if (r.frecuencia === 'cada-n' && r.cadaDias >= 1) t += v * 30.4375 / r.cadaDias;
  }
  return Math.round(t);
}
