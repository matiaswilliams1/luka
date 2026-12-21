// Luka$ — periodos y agregaciones para Reportes (pieza E). Módulo puro.
import { sumarDias, sumarMeses } from './fechas.js';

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
    if (t.origen === 'comprasTarjeta') continue; // aún no salió plata: va aparte, no en categorías ni en negocios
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
