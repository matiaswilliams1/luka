// Luka$ — cifras del Inicio por perfil (puro, sin DOM).
import { estadoDeuda, faltaDelPlanMes } from './deudas.js';
import { sumarDias, sumarMeses, diasEntre, formatoCorto } from './fechas.js';
import { capitalTotal, flujosCaja } from './capital.js';
import { estadoProducto } from './inventario.js';
import { siguienteFecha, loQueFalta } from './recurrentes.js';
import { proximoPagoTarjetas } from './tarjetas.js';
import { apartadoMetas } from './metas.js';
import { fechasEquipo } from './equipo.js';
import { formatoPesos } from './dinero.js';

// perfil.js (pieza C) trae esTienda; si aún no está, un respaldo sencillo: «tienda» puesta a mano o un negocio propio.
const perfilMod = await import('./perfil.js').catch(() => ({}));
const esTienda = perfilMod.esTienda || (({ negocios, ajustes }) => ajustes?.perfil === 'tienda' || (negocios || []).some((n) => n && !n.deleted && n.id !== 'neg-personal'));
const perfilesDe = perfilMod.perfilesDe || ((aj) => [aj?.perfil].filter(Boolean));

const vivos = (l) => (l || []).filter((x) => x && !x.deleted);
const sinTildes = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const RE_CONDUCTOR = /conduc|taxi|uber|didi|indrive|plataforma|moto|carro/; // «domicilios» ya no: puede ir en bici o a pie (V36)

// `explicitos` = modulosEfectivos(...): lo que la persona escogió (Préstamos se prende solo con Compraventa y no cuenta).
export function perfilInicio({ explicitos, ajustes, negocios }) {
  const e = explicitos || new Set();
  const perfiles = perfilesDe(ajustes);
  if (e.has('prestamos') && !perfiles.includes('pensionado')) return 'prestamista';
  const conduce = ajustes?.perfil === 'conductor' || perfiles.includes('conductor')
    || vivos(negocios).some((n) => n.id !== 'neg-personal' && RE_CONDUCTOR.test(sinTildes(n.nombre)));
  if (conduce) return 'conductor';
  if (e.has('compraventa') && esTienda({ negocios, ajustes })) return 'tienda';
  if (['compraventa', 'servicios', 'comisiones'].some((m) => e.has(m))) return 'negocio';
  return 'hogar';
}

const esCobro = (it) => it.modulo === 'prestamos' && it.extra?.prestamoId;
export function resumenCobros(items) {
  let total = 0, clientes = 0, llevas = 0, faltan = 0, cobrado = 0, faltanMonto = 0;
  const pendientes = [];
  for (const it of items || []) {
    if (!esCobro(it)) continue;
    const debia = Number.isFinite(it.extra.debia) ? it.extra.debia : (it.marca ? 0 : it.monto || 0);
    const pagado = it.extra.pagadoHoy || 0;
    total += debia;
    if (debia > 0) clientes++;
    llevas += pagado;
    cobrado += pagado;
    if (it.marca ? pagado > 0 && pagado < debia : it.acciones?.some((a) => a.clave === 'pago')) faltan++; // un pago parcial todavía debe; «No pagó» ya es una respuesta
    const falta = Math.max(0, debia - pagado); // con tope por cliente: lo que sobra de uno no tapa lo de otro (V2)
    faltanMonto += falta;
    if (falta > 0) pendientes.push({ nombre: it.extra.nombre || String(it.titulo || '').replace(/^Cobrar( fiado)?: /, ''), monto: falta });
  }
  pendientes.sort((a, b) => b.monto - a.monto);
  return { total, clientes, llevas, faltan, cobrado, faltanMonto, alDia: total - faltanMonto, pendientes };
}

// V8: el próximo ingreso fijo (sueldo, pensión) pone el horizonte de «Puedes gastar»; sin ingreso, 30 días; tope 62 (W7: una pensión a 38 días sí cuenta).
// X12: lo que paga un cliente cada mes no cuenta, porque puede atrasarse.
export function horizonteLibre(datos, hoy) {
  const tope = sumarDias(hoy, 62);
  let mejor = null;
  for (const r of vivos(datos?.recurrentes)) {
    if (r.tipo !== 'ingreso' || r.activo === false || !r.proximaFecha) continue;
    let fecha = r.proximaFecha;
    if (fecha <= hoy) { try { fecha = siguienteFecha(r, hoy); } catch { continue; } }
    if (fecha > hoy && (!mejor || fecha < mejor.fecha)) mejor = { nombre: r.nombre || 'tu ingreso', fecha };
  }
  if (!mejor) return { hasta: sumarDias(hoy, 30), ingreso: null };
  return mejor.fecha > tope ? { hasta: tope, ingreso: null } : { hasta: mejor.fecha, ingreso: mejor };
}

// Lo libre hasta `hasta`: pagos sin marcar + tarjetas no cubiertas (que no estén ya como fila) hasta esa fecha.
export function libreHasta({ enCuentas, items, tarjetas, apartado = 0, hasta }) {
  const lista = items || [];
  const base = libreSemana(enCuentas, lista.filter((it) => !it.fecha || it.fecha <= hasta), apartado);
  const ya = new Set(lista.map((it) => it.extra?.tarjetaId).filter(Boolean));
  const tarj = (tarjetas || []).filter((t) => t.fecha <= hasta && !t.cubierto && !ya.has(t.tarjetaId))
    .map((t) => ({ tarjetaId: t.tarjetaId, nombre: t.nombre, fecha: t.fecha, monto: (t.pagaTotal ? t.total : t.minimo) || 0 }));
  const sumaTarj = tarj.reduce((s, t) => s + t.monto, 0);
  const descontado = base.restados.reduce((s, r) => s + r.monto, 0) + sumaTarj;
  return { libre: base.libre - sumaTarj, restados: base.restados, tarjetas: tarj, descontado };
}

// X5: las cuotas diarias que vienen de una deuda van en una sola fila por cada `dias` días («7 cuotas de $20.000 a Don Fabio»).
export function agruparDiarias(items, datos, hoy, dias = 7) {
  const diarias = new Map(vivos(datos?.deudas).filter((d) => d.frecuencia === 'diaria').map((d) => [d.id, d]));
  const grupos = new Map(), out = [];
  for (const it of items || []) {
    const id = it.extra?.deudaId;
    if (it.tipo !== 'pago' || it.marca || !(it.fecha > hoy) || !diarias.has(id)) { out.push(it); continue; }
    const k = `${id}:${Math.floor((diasEntre(hoy, it.fecha) - 1) / dias)}`;
    if (!grupos.has(k)) { grupos.set(k, []); out.push(grupos.get(k)); }
    grupos.get(k).push(it);
  }
  return out.map((g) => {
    if (!Array.isArray(g)) return g;
    if (g.length === 1) return g[0];
    const [a] = g, fin = g[g.length - 1].fecha;
    const iguales = g.every((x) => x.monto === a.monto);
    return { ...a, clave: `${a.clave}:diarias`, titulo: `${g.length} cuotas${iguales ? ` de ${formatoPesos(a.monto)}` : ''} a ${diarias.get(a.extra.deudaId).acreedor}`,
      detalle: `una cada día, hasta el ${formatoCorto(fin)}`, monto: g.reduce((s, x) => s + x.monto, 0), acciones: [], extra: { ...a.extra, fechaFin: fin } };
  });
}

// «Puedes gastar»: cuentas − ahorro en inversión (X11) − lo que vence hasta el próximo ingreso − lo apartado en metas.
// `plan` = lo que además quiere pagar de deudas este mes (X13): se dice, no se resta. `items` = lo de hoy y lo que viene.
export function puedesGastar({ datos, hoy, items, tarjetas, apartado = 0 }) {
  const { cuentas, inversiones } = capitalTotal(datos, hoy);
  const hz = horizonteLibre(datos, hoy);
  const L = libreHasta({ enCuentas: cuentas.total - inversiones, items: agruparDiarias(items, datos, hoy, Infinity), tarjetas, apartado, hasta: hz.hasta });
  const finMes = sumarDias(sumarMeses(`${hoy.slice(0, 7)}-01`, 1), -1);
  const yaContado = libreHasta({ items: (items || []).filter((it) => it.modulo === 'deudas' || it.modulo === 'tarjetas'), tarjetas, hasta: hz.hasta < finMes ? hz.hasta : finMes }).descontado;
  return { ...L, hz, enCuentas: cuentas.total, inversiones, apartado, plan: faltaDelPlanMes(datos, hoy, Number(datos.ajustes?.presupuestoDeudas) || 0, yaContado) };
}

// La cifra de Inicio. Repartir la usa igual, con los datos como van a quedar. `itemsFecha` es el de modulos/registro.
export function cifraLibre(datos, hoy, itemsFecha) {
  const { hasta } = horizonteLibre(datos, hoy);
  const items = [...itemsFecha(datos, { desde: null, hasta: hoy, hoy }), ...itemsFecha(datos, { desde: sumarDias(hoy, 1), hasta, hoy }),
    // La parte del socio ya cobrada no es plata propia, aunque se le pague después del próximo ingreso.
    ...fechasEquipo(datos, { desde: sumarDias(hasta, 1), hasta: '9999-12-31', hoy }).map((it) => ({ ...it, fecha: hasta }))];
  return puedesGastar({ datos, hoy, items, tarjetas: proximoPagoTarjetas(datos, hoy), apartado: apartadoMetas(datos.metas, datos.aportesMeta).total });
}

// Cuentas a las que aún no se les ha puesto el saldo: con ellas no hay cifra que sea cierta.
export const sinSaldo = (datos) => vivos(datos?.cuentas).filter((c) => c.saldoPorPoner && !c.archivada);
export const nombresCuentas = (cuentas) => cuentas.map((c) => c.nombre).join(', ').replace(/, ([^,]*)$/, (_, x) => ` ${/^h?i(?![ae])/i.test(x) ? 'e' : 'y'} ${x}`); // «Celular e Internet»

// «Deshacer» de una fila de cobro quita solo el último pago de hoy de ese préstamo.
export const ultimoPagoDeHoy = (pagos, prestamoId, hoy) => vivos(pagos)
  .filter((x) => x.prestamoId === prestamoId && x.tipo === 'pago' && x.fecha === hoy)
  .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || ''))).pop() || null;

// X32: cuando no alcanza, la frase dice la causa de verdad: metas, cuentas en negativo o pagos.
// Devuelve la cifra que se muestra grande (`falta`, 0 si no hace falta plata para pagos) y su frase.
export function textoFalta({ libre, apartado = 0, descontado = 0, hz }) {
  if (!(libre < 0)) return { falta: 0, texto: '' };
  const falta = -(libre + apartado); // sin contar las metas
  if (falta <= 0) return { falta: 0, texto: `Apartaste en metas ${formatoPesos(-libre)} más de lo que tienes libre` };
  if (!(descontado > 0)) return { falta: 0, texto: `Tus cuentas están ${formatoPesos(falta)} por debajo de cero` };
  return { falta, texto: `para cubrir lo que vence antes ${hz?.ingreso ? 'de tu próximo ingreso' : `del ${formatoCorto(hz.hasta)}`}${apartado > 0 ? ', sin contar lo apartado en metas' : ''}` };
}

// Un sueldo, pensión o mesada «te llega»: nadie te lo está debiendo.
const RE_SUELDO = /sueldo|salario|pensi[oó]n|mesada|n[oó]mina|quincena/i;
const esSueldo = (it, recurrentes) => {
  const r = vivos(recurrentes).find((x) => x.id === it.extra?.recId);
  return !!r && (NO_DEL_DIA.has(r.categoriaId) || RE_SUELDO.test(r.nombre || ''));
};
export function fraseCobro(cuando, items, recurrentes) {
  const monto = items.reduce((s, it) => s + it.monto, 0);
  return `${cuando} ${items.every((it) => esSueldo(it, recurrentes)) ? 'te llega' : 'te deben pagar'} ${formatoPesos(monto)}.`;
}

// Lo que se cobra hoy manda sobre lo que viene.
export function fraseCobros(hoyItems, vienen, hoy, recurrentes) {
  const deHoy = (hoyItems || []).filter((it) => it.tipo === 'cobro' && !it.marca && it.monto > 0);
  if (deHoy.length) { // lo ya vencido no es plata que llegue hoy
    const vencidos = deHoy.filter((it) => it.vencido), alDia = deHoy.filter((it) => !it.vencido);
    return [vencidos.length ? `Te deben ${formatoPesos(vencidos.reduce((s, it) => s + it.monto, 0))} ya vencidos.` : '',
      alDia.length ? fraseCobro('Hoy', alDia, recurrentes) : ''].filter(Boolean).join(' ');
  }
  const c = proximoCobro(vienen, hoy);
  return c ? fraseCobro(`El ${formatoCorto(c.fecha)}`, c.items, recurrentes) : '';
}

// Lo primero que te van a pagar: todo lo que se cobra ese mismo día.
export function proximoCobro(items, hoy) {
  const cobros = (items || []).filter((it) => it.tipo === 'cobro' && !it.marca && it.fecha > hoy && it.monto > 0);
  if (!cobros.length) return null;
  const fecha = cobros.reduce((f, it) => (it.fecha < f ? it.fecha : f), cobros[0].fecha);
  const del = cobros.filter((it) => it.fecha === fecha);
  return { fecha, monto: del.reduce((s, it) => s + it.monto, 0), items: del };
}

// En pantalla va el nombre solo: «Pagar: X» y «Cobrar: X» son para el calendario, donde no hay un botón que lo diga.
export const nombrePago = (it) => String(it.titulo || '').replace(/^Pagar(le a| tarjeta:|:) /, '');
export const nombreItem = (it) => (it.tipo === 'cobro' ? it.extra?.nombre || String(it.titulo || '').replace(/^(Cobrar( comisión| fiado)?|Recibir): /, '') : nombrePago(it));

// Una línea útil arriba de Inicio: lo atrasado manda; lo demás se turna de un día a otro. `items`: lo de hoy y lo que viene.
export function fraseDelDia({ hoy, items = [], movimientos = [], recurrentes = [], falta = false, consejoDeuda = null }) {
  const pagos = items.filter((it) => it.tipo === 'pago' && !it.marca && it.monto > 0);
  const atrasados = pagos.filter((it) => it.vencido);
  if (atrasados.length === 1) return `Un pago está atrasado: ${nombrePago(atrasados[0])}, ${formatoPesos(atrasados[0].monto)}.`;
  if (atrasados.length) { // se empieza por el más pequeño: si alguno alcanza con lo que hay, es ese
    const primero = atrasados.reduce((a, b) => (b.monto < a.monto ? b : a));
    return `${atrasados.length} pagos están atrasados (${formatoPesos(atrasados.reduce((s, it) => s + it.monto, 0))}). Vamos de a uno: empieza por ${nombrePago(primero)}.`;
  }
  const frases = [];
  const cobro = falta ? null : proximoCobro(items, hoy); // con plata faltante, ese dato ya va junto a la cifra
  if (cobro) frases.push(fraseCobro(`El ${formatoCorto(cobro.fecha)}`, cobro.items, recurrentes));
  const sigue = pagos.filter((it) => it.fecha > hoy).sort((a, b) => a.fecha.localeCompare(b.fecha))[0];
  if (sigue && diasEntre(hoy, sigue.fecha) > 7) frases.push(`Lo próximo que vence es el ${formatoCorto(sigue.fecha)}: ${nombrePago(sigue)}, ${formatoPesos(sigue.monto)}.`);
  const gastado = (desde, hasta) => vivos(movimientos).filter((m) => m.tipo === 'gasto' && m.fecha >= desde && m.fecha <= hasta).reduce((s, m) => s + (m.valor || 0), 0);
  const ahora = gastado(sumarDias(hoy, -6), hoy), antes = gastado(sumarDias(hoy, -13), sumarDias(hoy, -7));
  if (ahora > 0 && antes > 0) frases.push(`En los últimos 7 días gastaste ${formatoPesos(ahora)}${ahora === antes ? ', igual que' : `: ${formatoPesos(Math.abs(ahora - antes))} ${ahora < antes ? 'menos' : 'más'} que`} en los 7 anteriores.`);
  if (consejoDeuda) frases.push(consejoDeuda);
  return turnoDelDia(frases, hoy) || '';
}

// Una sola cosa por día, por turnos.
export const turnoDelDia = (lista, hoy) => (lista.length ? lista[diasEntre('2026-01-01', hoy) % lista.length] : null);

// V24: lo hecho hoy separado: cobros, «No pagó», lo que entró y lo que salió.
export function resumenHechoDetalle(items) {
  let n = 0, cobros = 0, noPago = 0, entro = 0, salio = 0;
  for (const it of items || []) {
    if (!it.marca && !(it.extra?.pagadoHoy > 0)) continue; // un abono parcial sigue en la lista, pero la plata ya entró
    if (it.extra?.noPago) { noPago++; continue; }
    if (String(it.clave || '').startsWith('rec-salto:')) continue;
    n++;
    const v = it.extra?.pagadoHoy ?? it.monto ?? 0;
    if (it.tipo === 'cobro') { cobros++; entro += v; } else if (it.tipo === 'pago') salio += v;
  }
  return { n, cobros, cobrado: entro, noPago, entro, salio };
}

// Todo lo que de verdad entró y salió hoy (gastos e ingresos sueltos, préstamos entregados, pagos de tarjeta, ventas, abonos…).
// `cubiertos` = filas de «Hecho hoy» que ya muestran su plata (para no repetirla): trae `filas` con lo que falta mostrar.
export function actividadHoy(datos, hoy, cubiertos = []) {
  const ids = new Set(), prestamos = new Set(), tarjetas = new Set(), iguales = new Set();
  for (const it of cubiertos || []) {
    const x = it.extra || {};
    for (const k of [x.movId, x.pagoId, x.id]) if (k) ids.add(k);
    if (x.prestamoId) prestamos.add(x.prestamoId);
    if (x.tarjetaId) tarjetas.add(x.tarjetaId);
    if (x.recurrenteId) iguales.add(x.recurrenteId);
  }
  const por = (col, id) => (datos[col] || []).find((r) => r.id === id);
  let entro = 0, salio = 0;
  const filas = [];
  for (const f of flujosCaja(datos, hoy, hoy)) {
    if (!f.valor) continue;
    if (f.valor > 0) entro += f.valor; else salio -= f.valor;
    const { col, id } = f.ref || {};
    const g = col === 'pagos' ? por('pagos', id) : col === 'pagosTarjeta' ? por('pagosTarjeta', id) : col === 'serviciosPrestados' ? por('serviciosPrestados', id) : null;
    const cubierto = ids.has(id) || (col === 'pagos' && g && prestamos.has(g.prestamoId)) || (col === 'pagosTarjeta' && g && tarjetas.has(g.tarjetaId))
      || (col === 'serviciosPrestados' && g?.recurrenteId && iguales.has(g.recurrenteId));
    if (!cubierto) filas.push({ clave: `${col}:${id}`, titulo: (f.detalle && /^(Gasto|Ingreso)\b/.test(f.titulo || '') ? `${f.detalle}${f.titulo.replace(/^(Gasto|Ingreso)/, '')}` : f.titulo) || (f.valor > 0 ? 'Ingreso' : 'Gasto'), valor: Math.abs(f.valor), entro: f.valor > 0 });
  }
  return { entro, salio, filas };
}

// «ayer no pagó · debe $25.000 + mora $2.500» (V2)
export function textoAtraso({ diasAtraso = 0, ultimoNoPago = null, debe = 0, mora = 0, hoy, noPagoHoy = false }) {
  const resto = `debe ${formatoPesos(debe)}${mora > 0 ? ` + mora ${formatoPesos(mora)}` : ''}`;
  if (noPagoHoy) return `hoy no pagó · ${resto}`;
  if (ultimoNoPago && hoy && ultimoNoPago === sumarDias(hoy, -1)) return `ayer no pagó · ${resto}`;
  if (diasAtraso > 0) return `${diasAtraso} ${diasAtraso === 1 ? 'día' : 'días'} de atraso · ${resto}`;
  return '';
}

// V38: línea corta del capital.
export function textoCapital(cap) {
  return `En cuentas ${formatoPesos(cap.enCuentas)} · En la calle ${formatoPesos(cap.enLaCalle)}${cap.interesesPorCobrar > 0 ? ` (con ${formatoPesos(cap.interesesPorCobrar)} de intereses por cobrar)` : ''}`;
}

// Gasto hormiga del mes contra su tope (opcional).
export function hormigaMes(movimientos, hoy, tope = 0, comprasTarjeta = []) {
  const mes = String(hoy).slice(0, 7);
  const gastado = [...vivos(movimientos).filter((m) => m.tipo === 'gasto'), ...vivos(comprasTarjeta).filter((c) => !c.saldoInicial)].filter((m) => m.categoriaId === 'cat-hormiga' && String(m.fecha).slice(0, 7) === mes && m.fecha <= hoy)
    .reduce((s, m) => s + (m.valor || 0), 0);
  const t = tope > 0 ? tope : 0;
  return { gastado, tope: t, pct: t ? Math.round(100 * gastado / t) : 0, pasado: t > 0 && gastado > t };
}

export function libreSemana(enCuentas, items, apartado = 0) {
  const vistas = new Set();
  const restados = [];
  for (const it of items || []) {
    if (it.tipo !== 'pago' || it.marca || vistas.has(it.clave)) continue;
    vistas.add(it.clave);
    restados.push({ clave: it.clave, titulo: it.titulo, fecha: it.fecha, monto: it.monto || 0, ...(it.extra?.fechaFin ? { fechaFin: it.extra.fechaFin } : {}) });
  }
  return { libre: (enCuentas || 0) - restados.reduce((s, r) => s + r.monto, 0) - (apartado || 0), restados, apartado: apartado || 0 };
}

const NO_DEL_DIA = new Set(['cat-sueldo', 'cat-pension', 'cat-mesada']); // ingresos mensuales: no inflan el día (V36)
export function limpioHoy(movimientos, hoy, aparta = 0) {
  let entro = 0, salio = 0;
  for (const m of vivos(movimientos)) {
    if (m.fecha !== hoy || m.recurrenteId) continue; // lo de un fijo (pagos o cobros mensuales) no es «lo del día»
    if (m.tipo === 'ingreso') { if (!NO_DEL_DIA.has(m.categoriaId)) entro += m.valor || 0; }
    else if (m.tipo === 'gasto') salio += m.valor || 0;
  }
  return { entro, salio, aparta, limpio: entro - salio }; // lo apartado se muestra aparte, nunca se resta (C9)
}

// Cuánto apartar cada día para llegar a la cuota (redondeado hacia arriba a miles).
export function apartarPorDia({ cuota, llevasAyer, fecha, hoy }) {
  const falta = Math.max(0, (cuota || 0) - (llevasAyer || 0));
  if (falta === 0) return 0;
  const dias = Math.max(1, fecha ? diasEntre(hoy, fecha) : 1);
  return Math.ceil(falta / dias / 1000) * 1000;
}

// Ventas de hoy: de contado o a crédito, más el fiado rápido y los ingresos de un negocio o de «Ventas» (igual que
// «Vendiste» en Reportes). Lo que no tiene costo anotado se vende, pero no se cuenta como ganancia: va en `sinCosto`.
export function ventasDeHoy(datos, hoy) {
  let vendido = 0, ganancia = 0, sinCosto = 0;
  for (const p of vivos(datos.productos)) {
    for (const v of estadoProducto(p, datos.movInventario || []).ventas) {
      if (v.fecha === hoy) { vendido += v.valor; ganancia += v.ganancia; }
    }
  }
  for (const pr of vivos(datos.prestamos)) {
    if (pr.fiado === true && !pr.ventaId && pr.fechaInicio === hoy) sinCosto += pr.totalDevolver || 0;
  }
  for (const m of vivos(datos.movimientos)) {
    if (m.tipo !== 'ingreso' || m.fecha !== hoy || m.categoriaId === 'cat-intereses') continue;
    if (m.categoriaId === 'cat-ventas' || (m.negocioId && m.negocioId !== 'neg-personal')) sinCosto += m.valor || 0;
  }
  return { vendido: vendido + sinCosto, ganancia, sinCosto };
}

export function porAcabarse(datos, limite = 3) {
  const movs = datos.movInventario || [];
  return vivos(datos.productos).filter((p) => !p.archivado)
    .map((p) => ({ p, e: estadoProducto(p, movs) })).filter((x) => x.e.bajo)
    .sort((a, b) => a.e.unidades - b.e.unidades)
    .slice(0, limite).map((x) => ({ id: x.p.id, nombre: x.p.nombre, unidades: x.e.unidades }));
}

const RE_CARRO = /carro|moto|veh[ií]culo|taxi/i;
export function cuotaCarro(datos, hoy) {
  let mejor = null;
  for (const d of vivos(datos.deudas)) {
    if (d.estado !== 'activa' || !(RE_CARRO.test(d.acreedor || '') || RE_CARRO.test(d.notas || ''))) continue;
    const est = estadoDeuda(d, datos.pagosDeuda || [], hoy);
    if (!(est.saldo > 0)) continue;
    const pendiente = est.vencido + (est.cuotaHoy?.faltante || 0);
    const cuota = pendiente > 0 ? pendiente : est.proximaCuota?.faltante || 0;
    const primera = est.cuotas.find((c) => c.faltante > 0) || null;
    const fecha = primera?.fecha || null;
    if (!(cuota > 0)) continue;
    if (!mejor || (fecha || '9') < (mejor.fecha || '9')) mejor = { d, cuota, fecha, primera };
  }
  // Un gasto fijo activo «Cuota del carro» también cuenta (si no hay deuda, o si su fecha llega antes).
  for (const r of vivos(datos.recurrentes)) {
    if (r.tipo !== 'gasto' || r.activo === false || !RE_CARRO.test(r.nombre || '') || !(r.valor > 0)) continue;
    const fecha = r.proximaFecha || null;
    if (!mejor || (fecha || '9') < (mejor.fecha || '9')) mejor = { d: null, r, cuota: loQueFalta(r, datos.movimientos).falta, fecha };
  }
  if (!mejor) return null;
  const { d, r, cuota, fecha, primera } = mejor;
  const ultimo = d ? vivos(datos.pagosDeuda).filter((p) => p.deudaId === d.id).map((p) => p.fecha).sort().pop() : null;
  // Se cuenta desde el día siguiente al último pago: lo de ese día ya salió en el pago, no se cuenta dos veces.
  const desde = ultimo ? sumarDias(ultimo, 1) : d ? d.fechaInicio : sumarDias(hoy, -30); // fijo: lo de los últimos 30 días
  let neto = 0, netoAyer = 0;
  for (const m of vivos(datos.movimientos)) {
    if (m.fecha < desde || m.fecha > hoy) continue;
    const v = m.tipo === 'ingreso' ? m.valor || 0 : m.tipo === 'gasto' ? -(m.valor || 0) : 0;
    neto += v;
    if (m.fecha < hoy) netoAyer += v;
  }
  const llevasAyer = Math.min(cuota, Math.max(0, netoAyer));
  const llevas = Math.min(cuota, Math.max(0, neto));
  // Con lo de hoy ya cubierta la cuota no se aparta nada; si no, nunca más de lo que falta.
  const apartaDia = Math.min(apartarPorDia({ cuota, llevasAyer, fecha, hoy }), cuota - llevas);
  return { deudaId: d ? d.id : null, acreedor: d ? d.acreedor : r.nombre, llevas, cuota, fecha, llevasAyer, apartaDia,
    abonado: primera?.abonado || 0, faltante: primera ? primera.faltante : cuota, montoCuota: primera ? primera.monto : cuota };
}

export function cuentasNegativas(saldos) {
  return (saldos || []).filter((s) => !s.cuenta.archivada && s.saldo < 0).map((s) => ({ id: s.cuenta.id, nombre: s.cuenta.nombre, saldo: s.saldo }));
}

// Al pagar, la fila cambia de cuota o de fecha: se reconoce por su préstamo, gasto fijo, tarjeta o deuda, para que no cambie de lugar.
export const claveFila = (it) => {
  const x = it.extra || {};
  const id = x.prestamoId || x.recId || x.tarjetaId || x.deudaId;
  return id ? `${it.modulo || ''}:${id}` : it.clave;
};

// Las filas conocidas conservan su lugar (marcar no mueve nada, T18); las nuevas van después: vencidas, fecha, título.
export function ordenarHoy(items, orden) {
  const previo = orden instanceof Map ? orden : new Map();
  const conocidos = items.filter((i) => previo.has(claveFila(i))).sort((a, b) => previo.get(claveFila(a)) - previo.get(claveFila(b)));
  const nuevos = items.filter((i) => !previo.has(claveFila(i))).sort((a, b) =>
    (!!b.vencido - !!a.vencido) || String(a.fecha).localeCompare(String(b.fecha)) || String(a.titulo).localeCompare(String(b.titulo), 'es'));
  const nuevo = new Map(previo);
  let n = previo.size ? Math.max(...previo.values()) + 1 : 0;
  for (const i of nuevos) nuevo.set(claveFila(i), n++);
  return { lista: [...conocidos, ...nuevos], orden: nuevo };
}

// «Vencido hace 16 días» (C28); vacío si no está vencido.
export function textoVencido(fecha, hoy) {
  if (!fecha || !hoy || fecha >= hoy) return '';
  const n = diasEntre(fecha, hoy);
  return n === 1 ? 'Vencido ayer' : `Vencido hace ${n} días`;
}

// Lo ya marcado hoy: cuántos y cuánta plata.
export function resumenHecho(items) {
  let n = 0, total = 0;
  for (const it of items || []) {
    if (!it.marca) continue;
    n++;
    if (String(it.clave || '').startsWith('rec-salto:')) continue; // saltar no movió plata
    total += it.extra?.pagadoHoy ?? it.monto ?? 0;
  }
  return { n, total };
}

// La racha sale en Inicio para todos, salvo quien la apagó.
export function mostrarRacha(ajustes) {
  return ajustes?.rachaEnInicio !== false;
}

// Capital total en sus partes: en cuentas + en la calle = total siempre (C13).
export function partesCapital(datos, hoy) {
  const c = capitalTotal(datos, hoy);
  return { enCuentas: c.cuentas.total, enLaCalle: c.cartera.total, interesesPorCobrar: c.cartera.intereses || 0, total: c.total };
}
