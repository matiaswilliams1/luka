// Servicios: lo que hago por un cliente, lo que me deben por eso y las igualas (recurrentes tipo 'servicio'). Módulo puro.
import { esFechaValida } from './fechas.js';
import { siguienteFecha } from './recurrentes.js';
import { formatoPesos } from './dinero.js';
import { contactoCobro, contactoFijo, textoCobroServicio, lineaAlDia } from './clientes.js';
import { cuentasDeDiario } from './anotar.js';
import { saldoCuenta } from './capital.js';
import { aportesDeReparto } from './repartir.js';

const vivos = (l) => (l || []).filter((x) => x && !x.deleted);
const esEntero = (n) => Number.isInteger(n);
const enRango = (f, desde, hasta) => !(desde && f < desde) && !(hasta && f > hasta);

export function validarServicioPrestado(s) {
  const e = {};
  if (!s.servicioId && !String(s.descripcion || '').trim()) e.descripcion = 'Escribe qué hiciste';
  if (!esEntero(s.valor) || s.valor < 1) e.valor = 'Escribe un valor mayor que cero';
  if (!esFechaValida(s.fecha)) e.fecha = 'Elige una fecha válida';
  if (s.estado === 'cobrado') {
    if (!s.cuentaId) e.cuentaId = 'Elige la cuenta donde entró la plata';
    if (!esFechaValida(s.fechaCobro)) e.fechaCobro = 'Elige la fecha en que te pagaron';
  } else if (s.estado === 'por-cobrar') {
    if (s.fechaVence && !esFechaValida(s.fechaVence)) e.fechaVence = 'Fecha de cobro no válida';
  } else e.estado = 'Estado no válido';
  return { ok: Object.keys(e).length === 0, errores: e };
}

export function cobrar(s, { cuentaId, fecha }) {
  return { estado: 'cobrado', cuentaId, fechaCobro: fecha };
}

/** Cobro parcial: el abono es un servicio ya cobrado; el original conserva en `valor` lo que falta. */
export function abonarServicio(s, { valor, cuentaId, fecha }) {
  if (valor > s.valor) throw new Error('El abono supera lo que falta');
  if (valor === s.valor) return { abono: null, cambios: cobrar(s, { cuentaId, fecha }) };
  const abono = {
    servicioId: s.servicioId || null, descripcion: s.descripcion, clienteId: s.clienteId || null,
    negocioId: s.negocioId, categoriaId: s.categoriaId, fecha: s.fecha, valor, estado: 'cobrado',
    cuentaId, fechaCobro: fecha, fechaVence: null, recurrenteId: null, nota: '', abonoDe: s.id, ...(s.grupoPagos ? { grupoPagos: s.grupoPagos } : {}), ...(s.partes?.length ? { partes: s.partes } : {}),
  };
  return { abono, cambios: { valor: s.valor - valor, valorOriginal: s.valorOriginal ?? s.valor } };
}

/** Qué pasa al borrar cobros ya hechos (servicios o comisiones): sale la plata de su cuenta y vuelve lo apartado en metas.
 *  cobros = [{ id, valor, cuentaId }] → { aportes (hay que borrarlos), texto (para el aviso) }. */
export function efectoBorrarCobro(datos, cobros) {
  const porCuenta = new Map();
  for (const c of cobros) if (c.cuentaId) porCuenta.set(c.cuentaId, (porCuenta.get(c.cuentaId) || 0) + c.valor);
  let texto = cobros.length ? ' La plata sale de la cuenta donde entró.' : '';
  for (const [id, valor] of porCuenta) {
    const cuenta = vivos(datos.cuentas).find((x) => x.id === id);
    if (!cuenta || cuenta.saldoPorPoner) continue;
    const queda = saldoCuenta(datos, id) - valor;
    if (queda < 0) texto += ` «${cuenta.nombre}» quedará en negativo (${formatoPesos(queda)}).`;
  }
  const aportes = cobros.flatMap((c) => aportesDeReparto(datos, c.id));
  const apartado = aportes.reduce((n, a) => n + a.valor, 0);
  if (apartado > 0) texto += ` También vuelven ${formatoPesos(apartado)} que apartaste en metas.`;
  return { aportes, texto };
}

export function porCobrar(datos, hoy) {
  const lista = vivos(datos.serviciosPrestados).filter((s) => s.estado === 'por-cobrar')
    .sort((a, b) => String(a.fechaVence || '9999').localeCompare(String(b.fechaVence || '9999')) || String(a.fecha).localeCompare(String(b.fecha)));
  let total = 0, vencido = 0;
  for (const s of lista) {
    total += s.valor;
    if (s.fechaVence && s.fechaVence < hoy) vencido += s.valor;
  }
  return { total, vencido, lista };
}

const nombreCliente = (datos, id) => vivos(datos.clientes).find((c) => c.id === id)?.nombre || '';

/** A qué cuenta entra una iguala: la de la última vez de ese cliente; si no hay, la única de diario. null = preguntar. */
export function cuentaIguala(datos, rec) {
  const cuentas = vivos(datos.cuentas).filter((c) => !c.archivada);
  const ultima = vivos(datos.serviciosPrestados)
    .filter((s) => s.estado === 'cobrado' && (rec.clienteId ? s.clienteId === rec.clienteId : s.recurrenteId === rec.id) && cuentas.some((c) => c.id === s.cuentaId))
    .sort((a, b) => String(b.fechaCobro).localeCompare(String(a.fechaCobro)) || String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  if (ultima) return ultima.cuentaId;
  const diario = cuentasDeDiario(cuentas);
  return diario.length === 1 ? diario[0].id : null;
}

export function fechasServicios(datos, { desde, hasta, hoy, cuentaId = null }) {
  const out = [];
  // V12: la cuenta recordada se ve en la fila («se anota en Nequi»).
  const cn = cuentaId ? vivos(datos.cuentas).find((c) => c.id === cuentaId)?.nombre : '';
  const cuentaTexto = cn ? `se anota en ${cn}` : '';
  for (const s of vivos(datos.serviciosPrestados)) {
    if (s.estado !== 'por-cobrar' || !s.fechaVence) continue;
    if (s.fechaVence > hasta || (desde && s.fechaVence < desde)) continue;
    const quien = nombreCliente(datos, s.clienteId) || s.descripcion || 'Servicio';
    const parcial = s.valorOriginal > s.valor;
    const cliS = vivos(datos.clientes).find((c) => c.id === s.clienteId);
    const extra = { id: s.id, ...contactoCobro(cliS?.telefono, textoCobroServicio({ nombre: cliS?.nombre, trato: cliS?.trato, descripcion: s.descripcion || 'el servicio', valor: s.valor, fecha: s.fechaVence, hoy }), s.clienteId) };
    out.push({
      clave: `serv:${s.id}`, modulo: 'servicios', tipo: 'cobro', fecha: s.fechaVence,
      titulo: `Cobrar: ${quien}`,
      detalle: parcial ? `Abonó ${formatoPesos(s.valorOriginal - s.valor)} de ${formatoPesos(s.valorOriginal)} · faltan ${formatoPesos(s.valor)}` : (s.descripcion || ''), monto: s.valor,
      vencido: s.fechaVence < hoy, ruta: 'servicios', enCalendario: true,
      acciones: [{ clave: 'cobrado', texto: 'Me pagó' }], marca: null, extra, cuentaTexto,
    });
  }
  // Igualas: con desde null solo la próxima (si ya llegó); con desde, todas las del rango.
  for (const r of vivos(datos.recurrentes)) {
    if (r.tipo !== 'servicio' || !r.activo || !r.proximaFecha) continue;
    const quien = nombreCliente(datos, r.clienteId) || r.nombre;
    const nom = vivos(datos.cuentas).find((c) => c.id === cuentaIguala(datos, r))?.nombre;
    let f = r.proximaFecha;
    for (let k = 0; k < 400 && f <= hasta; k++) {
      if (enRango(f, desde, hasta)) {
        out.push({
          clave: `iguala:${r.id}:${f}`, modulo: 'servicios', tipo: 'cobro', fecha: f,
          titulo: `Cobrar: ${quien}`, detalle: `Servicio mensual · ${r.nombre}`, monto: r.valor,
          vencido: f < hoy, ruta: 'servicios', enCalendario: true,
          // Solo la próxima se cobra o se salta, como en fechasRecurrentes: la acción siempre avanza desde esa.
          acciones: f !== r.proximaFecha ? [] : [
            { clave: 'recibido', texto: 'Me pagó' },
            { clave: 'por-cobrar', texto: 'Queda por cobrar', variante: 'secundario' },
            { clave: 'omitir', texto: 'No aplica este mes', variante: 'secundario' },
          ],
          marca: null, extra: { recurrenteId: r.id, ...contactoFijo(datos, r, f, hoy) }, cuentaTexto: nom ? `se anota en ${nom}` : '',
        });
      }
      if (desde === null || desde === undefined) break;
      f = siguienteFecha(r, f);
    }
  }
  return out;
}

/** Crea el servicio prestado de una iguala y avanza la fecha del recurrente. */
export function generarDesdeRecurrente(rec, fecha, { cobrado = false, cuentaId = null, hoy }) {
  const prestado = {
    servicioId: rec.servicioId || null, descripcion: rec.nombre, clienteId: rec.clienteId || null, valor: rec.valor, fecha,
    negocioId: rec.negocioId || 'neg-servicios', categoriaId: rec.categoriaId || 'cat-honorarios',
    estado: cobrado ? 'cobrado' : 'por-cobrar',
    fechaVence: cobrado ? null : fecha, fechaCobro: cobrado ? hoy : null, cuentaId: cobrado ? cuentaId : null,
    recurrenteId: rec.id, nota: '',
  };
  return { prestado, cambiosRecurrente: { proximaFecha: siguienteFecha(rec, rec.proximaFecha) } };
}

export function aportePatrimonio(datos, hoy) {
  return { tienes: [{ id: 'servicios', emoji: '💼', texto: 'Trabajos por cobrar', valor: porCobrar(datos, hoy).total, ayuda: 'por-cobrar', ruta: 'servicios' }], debes: [] };
}

export function transaccionesServicios(datos, desde, hasta) {
  return vivos(datos.serviciosPrestados).filter((s) => enRango(s.fecha, desde, hasta)).map((s) => ({
    fecha: s.fecha, tipo: 'ingreso', valor: s.valor, categoriaId: s.categoriaId || 'cat-honorarios',
    negocioId: s.negocioId || 'neg-servicios', origen: 'serviciosPrestados',
    ref: { col: 'serviciosPrestados', id: s.id }, texto: `${s.abonoDe ? 'Abono' : 'Servicio'} · ${s.descripcion || 'Servicio'}`,
  }));
}

// R6 #22: negocio que se propone para un servicio mensual: el llamado «Iguala…» (o parecido) y, si no hay, null.
export function negocioDeIguala(negocios) {
  const n = (negocios || []).find((x) => x && !x.deleted && /iguala/i.test(x.nombre || ''));
  return n ? n.id : null;
}

// R6 #27: un servicio o cobro fijo que vence hoy no está «al día»: falta cobrarlo (o lo que falte si abonó).
export function lineaVence(p, hoyF) {
  const falta = p.items.filter((i) => (i.tipo === 'servicio' || i.tipo === 'fijo') && i.fecha === hoyF).reduce((n, i) => n + i.saldo, 0);
  return falta > 0 ? `Vence hoy · falta ${formatoPesos(falta)}` : lineaAlDia(p, hoyF);
}
