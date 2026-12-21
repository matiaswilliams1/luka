// Luka$ — periodos y agregaciones para Reportes (pieza E). Módulo puro.
import { sumarDias, sumarMeses } from './fechas.js';
import { flujosCaja } from './capital.js';
import { estadoProducto } from './inventario.js';
import { estadoPrestamo } from './prestamos.js';

export const PERIODOS = [
  { clave: 'este-mes', texto: 'Este mes' },
  { clave: 'mes-pasado', texto: 'Mes pasado' },
  { clave: '3-meses', texto: '3 meses' },
  { clave: 'anio', texto: 'Este año' },
];

export function periodo(clave, hoy) {
  const primero = `${hoy.slice(0, 7)}-01`;
  switch (clave) {
    case 'mes-pasado': return { desde: sumarMeses(primero, -1), hasta: sumarDias(primero, -1), etiqueta: 'Mes pasado' };
    case '3-meses': return { desde: sumarMeses(primero, -2), hasta: hoy, etiqueta: 'Últimos 3 meses' };
    case 'anio': return { desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy, etiqueta: 'Este año' };
    default: return { desde: primero, hasta: hoy, etiqueta: 'Este mes' };
  }
}

export function filtrar(trans, { desde, hasta, negocioId = null } = {}) {
  return (trans || []).filter((t) => t
    && (!desde || t.fecha >= desde) && (!hasta || t.fecha <= hasta)
    && (!negocioId || t.negocioId === negocioId));
}

export function totales(trans) {
  let ingresos = 0; let gastos = 0;
  for (const t of trans || []) { if (t.tipo === 'ingreso') ingresos += t.valor; else if (t.tipo === 'gasto') gastos += t.valor; }
  return { ingresos, gastos, neto: ingresos - gastos };
}

export function porCategoria(trans, tipo = 'gasto') {
  const m = new Map();
  for (const t of trans || []) if (t.tipo === tipo) m.set(t.categoriaId ?? null, (m.get(t.categoriaId ?? null) || 0) + t.valor);
  return [...m].map(([categoriaId, valor]) => ({ categoriaId, valor })).sort((a, b) => b.valor - a.valor);
}

export function porNegocio(trans) {
  const m = new Map();
  for (const t of trans || []) {
    const f = m.get(t.negocioId) || { negocioId: t.negocioId, ingresos: 0, gastos: 0, neto: 0 };
    if (t.tipo === 'ingreso') f.ingresos += t.valor; else if (t.tipo === 'gasto') f.gastos += t.valor;
    f.neto = f.ingresos - f.gastos;
    m.set(t.negocioId, f);
  }
  return [...m.values()].sort((a, b) => b.neto - a.neto);
}

export function porMes(trans, desde, hasta) {
  const filas = new Map();
  for (let d = `${desde.slice(0, 7)}-01`; d.slice(0, 7) <= hasta.slice(0, 7); d = sumarMeses(d, 1)) {
    filas.set(d.slice(0, 7), { mes: d.slice(0, 7), ingresos: 0, gastos: 0 });
  }
  for (const t of trans || []) {
    const f = filas.get(String(t.fecha).slice(0, 7));
    if (!f) continue;
    if (t.tipo === 'ingreso') f.ingresos += t.valor; else if (t.tipo === 'gasto') f.gastos += t.valor;
  }
  return [...filas.values()];
}

// REGLA ÚNICA (Reportes y Resumen semanal dan las mismas cifras):
// Entró = plata que llegó a tus cuentas. Salió = lo gastado con plata de tus cuentas + intereses de deudas
// + intereses y cuota de manejo de tarjetas. Te quedó = Entró − Salió.
// Lo que no es gasto ni ingreso (prestar, abonar capital de deudas, pagar la tarjeta, comprar mercancía,
// que te presten) va en «otros». Las compras con tarjeta van aparte (comprasTarjeta): no cuentan en Salió, ni en las categorías, ni en los negocios.
// flujos = capital.flujosCaja; transacciones = registro.transacciones del mismo periodo.
// Misma regla para balance() y gananciaNegocios(): una compra con tarjeta aún no sacó plata ni es gasto del negocio.
const esCompraTarjeta = (t) => t.origen === 'comprasTarjeta';

export function balance({ flujos = [], transacciones = [] } = {}) {
  const entroPor = { ingresos: 0, cobros: 0, ventas: 0, servicios: 0, comisiones: 0, otros: 0 };
  const clave = { movimientos: 'ingresos', pagos: 'cobros', movInventario: 'ventas', serviciosPrestados: 'servicios', comisiones: 'comisiones' };
  const otros = { prestaste: 0, abonosDeudas: 0, pagosTarjeta: 0, mercancia: 0, teprestaron: 0 };
  let entro = 0, pagadoDeudas = 0, cambio = 0, entroTodo = 0;
  const salioPor = { gastos: 0, mercancia: 0, prestaste: 0, deudas: 0, tarjetas: 0, otros: 0 };
  const claveSalio = { movimientos: 'gastos', movInventario: 'mercancia', prestamos: 'prestaste', pagosDeuda: 'deudas', pagosTarjeta: 'tarjetas' };
  for (const f of flujos) {
    const col = f.ref && f.ref.col, v = f.valor;
    cambio += v;
    if (v > 0) entroTodo += v; else if (v < 0) salioPor[claveSalio[col] || 'otros'] += -v;
    if (col === 'deudas') { if (v > 0) otros.teprestaron += v; continue; }
    if (v > 0) { entro += v; entroPor[clave[col] || 'otros'] += v; }
    if (col === 'prestamos') otros.prestaste += Math.abs(v);
    else if (col === 'pagosDeuda') pagadoDeudas += Math.abs(v);
    else if (col === 'pagosTarjeta') otros.pagosTarjeta += Math.abs(v);
    else if (col === 'movInventario' && v < 0) otros.mercancia += -v;
  }
  const gastosPor = { gastos: 0, interesesDeudas: 0, cargosTarjeta: 0 };
  let comprasTarjeta = 0, gananciaNegocios = 0, intereses = 0;
  const cat = { gasto: new Map(), ingreso: new Map() };
  const ingMov = new Map();
  for (const t of transacciones) {
    if (!t) continue;
    if (t.tipo === 'gasto') {
      if (t.origen === 'movimientos') gastosPor.gastos += t.valor;
      else if (t.origen === 'pagosDeuda') gastosPor.interesesDeudas += t.valor;
      else if (t.origen === 'tarjetas') gastosPor.cargosTarjeta += t.valor;
      else if (t.origen === 'comprasTarjeta') comprasTarjeta += t.valor;
    }
    if (esCompraTarjeta(t)) continue; // aún no salió plata: va aparte, no en categorías ni en negocios
    if (t.tipo !== 'gasto' && t.tipo !== 'ingreso') continue;
    const id = t.categoriaId || (t.tipo === 'gasto' ? 'cat-otros-gasto' : 'cat-otros-ingreso');
    cat[t.tipo].set(id, (cat[t.tipo].get(id) || 0) + t.valor);
    if (t.tipo === 'ingreso' && t.origen === 'movimientos') ingMov.set(id, (ingMov.get(id) || 0) + t.valor);
    if (t.negocioId !== 'neg-personal') gananciaNegocios += t.tipo === 'ingreso' ? t.valor : -t.valor;
    if (t.tipo === 'ingreso' && t.categoriaId === 'cat-intereses') intereses += t.valor;
  }
  otros.abonosDeudas = Math.max(0, pagadoDeudas - gastosPor.interesesDeudas);
  // Los intereses y cuota de manejo ya cuentan en «Salió»: aquí solo lo que abonó a las compras.
  otros.pagosTarjeta = Math.max(0, otros.pagosTarjeta - gastosPor.cargosTarjeta);
  const salio = gastosPor.gastos + gastosPor.interesesDeudas + gastosPor.cargosTarjeta;
  const lista = (m) => [...m].map(([categoriaId, valor]) => ({ categoriaId, valor })).sort((a, b) => b.valor - a.valor);
  const salioTodo = Object.values(salioPor).reduce((a, b) => a + b, 0);
  entroPor.teprestaron = otros.teprestaron;
  return { entro, salio, quedo: entro - salio, cambio, entroTodo, salioTodo, salioPor, entroPor, gastosPor, comprasTarjeta, otros, ingresosPorCategoria: lista(ingMov),
    porCategoria: { gasto: lista(cat.gasto), ingreso: lista(cat.ingreso) }, gananciaNegocios, intereses };
}

export function balancePorMes({ flujos = [], transacciones = [], desde, hasta } = {}) {
  const out = [];
  for (let d = `${desde.slice(0, 7)}-01`; d.slice(0, 7) <= hasta.slice(0, 7); d = sumarMeses(d, 1)) {
    const mes = d.slice(0, 7);
    const b = balance({ flujos: flujos.filter((f) => String(f.fecha).slice(0, 7) === mes), transacciones: transacciones.filter((t) => String(t.fecha).slice(0, 7) === mes) });
    out.push({ mes, entro: b.entroTodo, salio: b.salioTodo }); // las mismas cifras que la tarjeta de arriba
  }
  return out;
}

/** Quita del inicio los meses sin entradas ni salidas; deja al menos el último. */
export function recortarMesesVacios(meses) {
  const l = meses || [];
  let i = 0;
  while (i < l.length - 1 && !l[i].entro && !l[i].salio) i++;
  return l.slice(i);
}

const vivos = (l) => (l || []).filter((x) => x && !x.deleted);
const enRango = (f, desde, hasta) => f >= desde && f <= hasta;

// Ventas y pérdidas de inventario del rango, con su negocio: la fuente única de «vendido» y «costo».
function ventasInventario(datos, desde, hasta) {
  const movs = datos.movInventario || [];
  const out = [];
  for (const p of vivos(datos.productos)) {
    const est = estadoProducto(p, movs);
    const neg = (movId) => (vivos(movs).find((m) => m.id === movId) || {}).negocioId || p.negocioId || 'neg-personal';
    for (const v of est.ventas) if (enRango(v.fecha, desde, hasta)) out.push({ negocioId: neg(v.movId), vendido: v.valor, costo: v.costo });
    for (const l of est.perdidas) if (enRango(l.fecha, desde, hasta)) out.push({ negocioId: neg(l.movId), vendido: 0, costo: l.costo, perdida: true });
  }
  return out;
}

/** Ganancia de las ventas de inventario del rango: la misma cuenta de costo que usa gananciaNegocios. */
export function gananciaVentas({ datos, desde, hasta } = {}) {
  const l = ventasInventario(datos, desde, hasta);
  const vendido = l.reduce((s, x) => s + x.vendido, 0), costo = l.reduce((s, x) => s + x.costo, 0);
  return { vendido, costo, ganancia: vendido - costo };
}

// «Vendiste + Intereses − Costo − Gastos del negocio = Te dejó». sinCobrar es parte de vendiste (informativo, no se resta).
export function gananciaNegocios({ datos, transacciones = [], desde, hasta, hoy, negocioId = null } = {}) {
  const filas = new Map();
  const fila = (id) => {
    const k = id || 'neg-personal';
    if (!filas.has(k)) filas.set(k, { negocioId: k, vendiste: 0, intereses: 0, costo: 0, gastos: 0, sinCobrar: 0, fiadoSinCosto: 0, conVentas: false });
    return filas.get(k);
  };
  for (const v of ventasInventario(datos, desde, hasta)) {
    const f = fila(v.negocioId);
    f.vendiste += v.vendido; f.costo += v.costo;
    if (!v.perdida) f.conVentas = true;
  }
  for (const t of transacciones) {
    if (!t || t.origen === 'movInventario' || esCompraTarjeta(t) || !enRango(t.fecha, desde, hasta)) continue;
    const id = t.negocioId || 'neg-personal';
    if (t.sinCosto) { fila(id).fiadoSinCosto += t.valor; continue; } // fiado rápido: sin producto ni costo, no entra en la ganancia
    // shortcut: sueldos e ingresos sueltos de la casa no son «ventas»; solo los de un negocio (o de servicios/intereses) cuentan.
    if (t.tipo === 'ingreso' && t.categoriaId === 'cat-intereses') fila(id).intereses += t.valor; // C15: aparte de lo vendido
    else if (t.tipo === 'ingreso' && !(id === 'neg-personal' && t.origen === 'movimientos' && t.categoriaId !== 'cat-ventas')) fila(id).vendiste += t.valor;
    else if (t.tipo === 'gasto' && id !== 'neg-personal') fila(id).gastos += t.valor;
  }
  for (const s of vivos(datos.serviciosPrestados)) {
    if (s.estado === 'por-cobrar' && enRango(s.fecha, desde, hasta)) fila(s.negocioId || 'neg-servicios').sinCobrar += s.valor;
  }
  for (const k of vivos(datos.comisiones)) {
    if (k.estado === 'por-cobrar' && enRango(k.fecha, desde, hasta)) fila(k.negocioId || 'neg-comisiones').sinCobrar += k.valor;
  }
  for (const p of vivos(datos.prestamos)) {
    if (p.origen !== 'venta' || !enRango(p.fechaInicio, desde, hasta)) continue;
    const saldo = estadoPrestamo(p, datos.pagos, hoy).saldo;
    fila(p.negocioId || 'neg-personal').sinCobrar += Math.max(0, Math.min(p.entregado || 0, saldo));
  }
  const nombres = new Map(vivos(datos.negocios).map((n) => [n.id, n.nombre]));
  return [...filas.values()]
    .filter((f) => !negocioId || f.negocioId === negocioId)
    .filter((f) => (f.fiadoSinCosto > 0 || (f.negocioId === 'neg-personal' ? f.vendiste + f.intereses > 0 : f.vendiste > 0 || f.intereses > 0 || f.costo > 0 || f.gastos > 0 || f.sinCobrar > 0)))
    .map((f) => {
      const base = f.vendiste + f.intereses, teDejo = base - f.costo - f.gastos;
      return { ...f, nombre: f.negocioId === 'neg-personal' ? 'Sin negocio asignado' : nombres.get(f.negocioId) || 'Otro negocio',
        teDejo, porcentaje: base > 0 ? Math.round((teDejo * 100) / base) : null };
    })
    .sort((a, b) => b.teDejo - a.teDejo);
}

const TIPOS_FLUJO = { pagos: 'Cobro de préstamo', prestamos: 'Préstamo entregado', serviciosPrestados: 'Cobro de servicio', comisiones: 'Comisión cobrada', deudas: 'Te prestaron', pagosDeuda: 'Pago de deuda', pagosTarjeta: 'Pago de tarjeta' };

export function filasExportar({ datos, desde, hasta, negocioId = null } = {}) {
  const nom = (lista, id, otro = '') => (vivos(lista).find((x) => x.id === id) || {}).nombre || otro;
  const out = [];
  for (const f of flujosCaja(datos, desde, hasta)) {
    const col = f.ref && f.ref.col;
    const mov = col === 'movimientos' ? vivos(datos.movimientos).find((m) => m.id === f.ref.id) : null;
    const tipo = col === 'movimientos' ? (f.valor > 0 ? 'Ingreso' : 'Gasto') : col === 'movInventario' ? (f.valor < 0 ? 'Compra de mercancía' : 'Venta') : TIPOS_FLUJO[col] || 'Otro';
    out.push({ fecha: f.fecha, tipo, concepto: String((mov && mov.nota) || f.titulo || '').replace(/\p{Extended_Pictographic}\uFE0F?/gu, '').trim(), categoria: mov ? nom(datos.categorias, mov.categoriaId) : '',
      negocio: nom(datos.negocios, f.negocioId), cuenta: nom(datos.cuentas, f.cuentaId), entro: f.valor > 0 ? f.valor : 0, salio: f.valor < 0 ? -f.valor : 0, _neg: f.negocioId });
  }
  for (const c of vivos(datos.comprasTarjeta)) {
    if (c.saldoInicial || !enRango(c.fecha, desde, hasta)) continue;
    const t = vivos(datos.tarjetas).find((x) => x.id === c.tarjetaId);
    out.push({ fecha: c.fecha, tipo: 'Compra con tarjeta (aún no sale de tus cuentas)', concepto: c.descripcion || `Compra con ${t ? t.nombre : 'tarjeta'}`, categoria: '',
      negocio: nom(datos.negocios, c.negocioId || 'neg-personal'), cuenta: t ? t.nombre : '', entro: 0, salio: 0, conTarjeta: c.valor, _neg: c.negocioId || 'neg-personal' });
  }
  return out.filter((r) => !negocioId || r._neg === negocioId).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0))
    .map(({ _neg, ...r }) => r);
}

export function csvMovimientos(filas) {
  const texto = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = `'${s}`;
    return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const monto = (n) => (Math.round(Number(n) || 0) ? String(Math.round(n)) : '');
  const lineas = ['Fecha;Tipo;Concepto;Categoría;Negocio;Cuenta;Entró;Salió;Con tarjeta'];
  for (const r of filas || []) lineas.push([texto(r.fecha), texto(r.tipo), texto(r.concepto), texto(r.categoria), texto(r.negocio), texto(r.cuenta), monto(r.entro), monto(r.salio), monto(r.conTarjeta)].join(';'));
  return `\uFEFF${lineas.join('\r\n')}`;
}
