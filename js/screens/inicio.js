// Luka$ — Inicio: cuánto puedes gastar, qué pagar y quién te debe. Quien presta, vende o conduce ve además sus cifras del día.
import { registrarPantalla, ir, repintar, alCambiarRuta } from '../ui/router.js';
import { html, crudo, icono, montar, delegar, boton, cifra, anchoCifra, signo, etiqueta, abrirHoja, toast, toqueRepetido, campoDinero, leerFormulario, errorCampo } from '../ui/ui.js';
import * as store from '../data/store.js';
import * as sync from '../data/sync.js';
import { estadoGuia, MODULOS_ACTIVABLES, modulosEfectivos } from '../data/esquema.js';
import { hoy, horaBogota, formatoCorto, sumarDias, diasEntre, conEl, conDel, conAl, mayus } from '../core/fechas.js';
import { formatoPesos } from '../core/dinero.js';
import { horasDeAviso } from '../core/ics.js';
import { patrimonioNeto, saldosCuentas } from '../core/capital.js';
import { quienMeDebe, deudasSinFila, ordenarPorRuta, textoCobroPersona, enlaceWhatsAppLibre } from '../core/clientes.js';
import { textoPromesa, quedaronDePagar } from '../core/promesa.js';
import { ingresoPorRepartir } from '../core/repartir.js';
import { perfilInicio, resumenCobros, cobradoHoy, loQueViene, limpioHoy, cuotaCarro, cuentasNegativas, ordenarHoy, ventasDeHoy, porAcabarse, textoVencido, resumenHechoDetalle, actividadHoy, partesCapital, agruparDiarias, cifraLibre, sinSaldo, nombresCuentas, ultimoPagoDeHoy, textoFalta, textoAtraso, hormigaMes, claveFila, fraseCobros, nombrePago, nombreItem } from '../core/inicio.js';
import { todosLosMovimientos } from '../core/movimientos.js';
import { accionCobro, diceCobro } from './quien-debe.js';
import { iconoBanco } from './cuentas.js';
import { apartadoMetas } from '../core/metas.js';
import { calcularRacha } from '../core/racha.js';
import { usaEquipo } from '../core/perfil.js';
import { itemsFecha, aportesPatrimonio, ejecutar, accesos } from '../modulos/registro.js';
import { CATALOGO, MAX_ATAJOS, atajosDe } from '../core/atajos.js';
import { cajita } from './registrar.js';

// El botón «?» es de otra pieza: si no está, el inicio funciona igual.
const { ayuda } = await import('../ui/ayuda.js').catch(() => ({ ayuda: () => '' }));

// Pieza de tarjetas: si no está, Inicio funciona sin sus líneas.
const tarjetasMod = await import('../core/tarjetas.js').catch(() => ({}));
// Perfil (rasgos del oficio): si falta, Inicio sigue sin esos atajos.
const perfilMod = await import('../core/perfil.js').catch(() => ({}));
const $p = formatoPesos;
const sinTildes = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const dias = (n) => `${n} ${n === 1 ? 'día' : 'días'}`;
let escribiendoHistorial = false;
let desgloseLibre = null; // detalle de «Puedes gastar» que se abre en una hoja
let tituloLibre = '', porRepartirId = null;
let planoAbierto = null, ponerSaldo = ''; // el plano que quedó al frente se recuerda al repintar

// Las pantallas se cargan al usarlas: si falta una, la app avisa y sigue.
async function de(archivo) {
  try { return await import(`./${archivo}.js`); } catch (e) {
    console.error('No se pudo cargar', archivo, e?.message);
    toast('Esta función aún no está disponible', { tipo: 'error' });
    return null;
  }
}

// La guía de un aparato nuevo en modo Google espera a que termine la primera sincronización (si no, se vería vacía por error).
const puedeMostrarGuia = () => localStorage.getItem('luka.modo') === 'local' || ['sincronizado', 'pendiente'].includes(sync.estado().tipo);

const todosLosModulos = (d) => { const e = modulosEfectivos(d.ajustes, d); return Object.fromEntries(MODULOS_ACTIVABLES.map((k) => [k, e.has(k)])); };


// Estado de la visita: las filas no se reordenan al marcar (T18) y se borra al salir de Inicio.
let ordenVisita = null, pendientesVisita = new Set(), diaVisita = '';
let modoVarios = false; const seleccion = new Set();
let busquedaRuta = '', ordenRuta = 'atraso'; // buscador y orden de la ruta de cobro (V2)
const limpiarVisita = () => { ordenVisita = null; pendientesVisita = new Set(); modoVarios = false; seleccion.clear(); busquedaRuta = ''; ordenRuta = 'atraso'; };
alCambiarRuta(({ nombre }) => { if (nombre !== 'inicio') limpiarVisita(); });

const seguro = (nombre, fn) => { try { return fn() || ''; } catch (e) { console.error(`Inicio «${nombre}»:`, e?.message); return ''; } };

const POR_COBRAR = ['prestamos', 'ventas-credito', 'servicios', 'comisiones'];
function barraCuota(c, h) {
  const aparta = c.apartaDia || 0;
  const abonado = c.abonado || 0;
  const total = abonado > 0 && c.montoCuota > 0 ? c.montoCuota : c.cuota;
  const pct = Math.min(100, Math.round(100 * ((abonado > 0 ? abonado : 0) + c.llevas) / total));
  const del = !c.fecha ? '' : ` ${conDel(c.fecha, h)}`;
  const resto = aparta > 0 ? `hoy aparta ${formatoPesos(aparta)} para la cuota` : '¡ya la tienes!';
  const texto = abonado > 0
    ? `Cuota${del}: pagaste ${formatoPesos(abonado)} · faltan ${formatoPesos(c.faltante)} · llevas ${formatoPesos(c.llevas)} · ${resto}`
    : `Cuota${del}: llevas ${formatoPesos(c.llevas)} de ${formatoPesos(c.cuota)} · ${resto}`;
  return html`<div class="in-dato"><div class="in-dato__rotulo">${texto}</div>
    <div class="in-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div></div>`;
}

// Pagos de tarjeta que aún no aparecen como fila de Hoy / Esta semana (C6).
function tarjetasAparte(d, h, items) {
  const ya = new Set(items.map((it) => it.extra?.tarjetaId).filter(Boolean));
  return (tarjetasMod.proximoPagoTarjetas?.(d, h) || []).filter((t) => !ya.has(t.tarjetaId));
}

// «Te deben» y cuántos vencidos: con quienMeDebe (incluye cobros fijos vencidos); si falla, la suma de las líneas del patrimonio.
function teDeben(d, h, p, hoyItems) {
  try {
    const q = quienMeDebe(d, h);
    const n = Number.isFinite(q.nVencidos) ? q.nVencidos : q.personas.reduce((s, x) => s + x.items.filter((i) => i.vencido > 0).length, 0);
    return { total: q.total, n, fijosHoy: Number(q.fijosHoy) || 0 };
  } catch (e) {
    console.error('Te deben:', e?.message);
    return { total: p.tienes.lineas.filter((l) => POR_COBRAR.includes(l.id)).reduce((s, l) => s + (l.valor || 0), 0), n: hoyItems.filter((it) => it.tipo === 'cobro' && it.vencido && !it.marca).length, fijosHoy: 0 };
  }
}

const RAP = {
  carrera: ['+ Carrera', 'ingreso', 'cat-carreras'], gasolina: ['+ Gasolina', 'gasto', 'cat-gasolina'],
  domicilio: ['+ Domicilio', 'ingreso', 'cat-domicilios'], tinto: ['+ Tinto', 'gasto', 'cat-hormiga', 'Tinto'], snack: ['+ Snack', 'gasto', 'cat-hormiga', 'Snack'],
};
// Máximo 3 atajos: nunca una pared de botones.
function botonesRapidos(lista) {
  const l = lista.slice(0, 3);
  if (!l.length) return '';
  return html`<div class="in-botones-rapidos${l.length === 3 ? ' in-botones-rapidos--3' : ''}">${l.map(([texto, tipo, cat, nota], i) => boton(texto, {
    variante: i === 0 ? 'primario' : 'secundario', bloque: true,
    attrs: { 'data-accion': 'rapido', 'data-tipo': tipo, 'data-cat': cat, ...(nota ? { 'data-nota': nota } : {}) } }))}</div>`;
}
const botonesConductor = (rasgos) => botonesRapidos([RAP.carrera, RAP.gasolina, ...(rasgos?.domicilios ? [RAP.domicilio] : [])]);

// Estudiante: la hormiga del mes contra su tope (opcional).
function lineaHormiga(d, h) {
  const tope = Number(d.ajustes?.topeHormiga) || 0;
  const r = hormigaMes(d.movimientos, h, tope, d.comprasTarjeta);
  if (!tope) return html`<div class="in-hormiga"><span>Hormiga este mes: ${$p(r.gastado)}</span> <button type="button" class="btn btn--texto btn--chico" data-accion="tope-hormiga">Poner un tope</button></div>`;
  return html`<div class="in-hormiga"><span>Hormiga este mes: ${$p(r.gastado)} de ${$p(tope)}</span> <button type="button" class="btn btn--texto btn--chico" data-accion="tope-hormiga">Cambiar tope</button>
    ${r.pasado ? html`<div class="in-hormiga__aviso">Te pasaste ${$p(r.gastado - tope)} del tope</div>` : ''}
    <div class="in-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, r.pct)}"><span style="width:${Math.min(100, r.pct)}%"></span></div></div>`;
}

// V11: lo que se cobra hoy de un fijo va aparte, para que la cifra se entienda.
const subDeben = (t) => [t.fijosHoy > 0 ? `incluye ${$p(t.fijosHoy)} que cobras hoy` : '', t.n ? `${t.n} ${t.n === 1 ? 'vencido' : 'vencidos'} ›` : ''].filter(Boolean).join(' · ');

// V8: «Puedes gastar» descuenta lo que vence hasta el próximo ingreso (tarjetas, cuotas y fijos incluidos).
const fechaLarga = (f) => `${Number(f.slice(8, 10))} de ${MESES_LARGOS[Number(f.slice(5, 7)) - 1]}`;
function puedes({ d, h, hoyItems, vienen, estado }) {
  const ap = seguro('apartado', () => apartadoMetas(d.metas, d.aportesMeta)) || { total: 0, lista: [] };
  const sinPoner = sinSaldo(d);
  if (sinPoner.length) {
    estado.poner = `cuenta?id=${encodeURIComponent(sinPoner[0].id)}`;
    return { rotulo: 'Puedes gastar', valor: null, sub: `Falta saber cuánto tienes en ${nombresCuentas(sinPoner)}. Ponlo y aquí te sale la cifra.`, corto: `Falta saber cuánto tienes en ${nombresCuentas(sinPoner)}` };
  }
  const L = cifraLibre(d, h, itemsFecha);
  const { hz, plan } = L;
  const f = textoFalta(L);
  const cobro = f.falta > 0 ? fraseCobros(hoyItems, vienen, h, d.recurrentes) : '';
  const hasta = formatoCorto(hz.hasta);
  const hastaLargo = fechaLarga(hz.hasta);
  const fila = (txt, val) => html`<div class="desglose"><span>${txt}</span><span>${formatoPesos(val)}</span></div>`;
  estado.desglose = html`
    ${f.texto ? html`<p><strong>${f.falta > 0 ? `Te faltan ${$p(f.falta)} ${f.texto}` : f.texto}.</strong>${cobro ? ` ${cobro}` : ''}</p>` : ''}
    <p class="texto-2">Cuenta lo que vence hasta el ${hastaLargo}${hz.ingreso ? `, cuando te llega ${hz.ingreso.nombre}` : ''}. No cuenta lo que te van a pagar.</p>
    ${fila('Plata en tus cuentas', L.enCuentas)}
    ${L.inversiones ? fila('− Ahorro en inversión', L.inversiones) : ''}
    ${L.restados.map((r) => fila(`− ${nombrePago(r)} · ${formatoCorto(r.fecha)}${r.fechaFin ? ` ${conAl(r.fechaFin)}` : ''}`, r.monto))}
    ${L.tarjetas.map((t) => fila(`− Tarjeta ${t.nombre} · ${formatoCorto(t.fecha)}`, t.monto))}
    ${ap.lista.map((m) => fila((d.metas || []).find((x) => x.id === m.id)?.estado === 'cumplida' ? `− Apartado en la meta cumplida ${m.nombre} (si ya lo usaste, ve a Metas y toca «Ya usé esta plata»)` : `− Apartado para ${m.nombre}`, m.valor))}
    <div class="desglose desglose--total"><strong>${f.falta > 0 ? `Te faltan${ap.total > 0 ? ' (sin contar las metas)' : ''}` : 'Puedes gastar'}</strong><strong>${formatoPesos(f.falta || L.libre)}</strong></div>
    ${plan > 0 ? html`<p class="texto-2">Además quieres pagar ${formatoPesos(plan)} de tu plan de deudas este mes.</p>` : ''}
    ${L.restados.length || L.tarjetas.length || ap.lista.length ? '' : html`<p class="texto-2">No tienes pagos antes del ${hasta}.</p>`}`;
  if (f.falta > 0) { // dice cuánto falta y de dónde puede salir, no un $0
    estado.falta = true;
    return { rotulo: 'Te faltan', valor: f.falta, sub: `${f.texto}.${cobro ? ` ${cobro}` : ''}`, corto: `Para tus pagos hasta el ${hasta}` };
  }
  if (L.libre < 0) return { rotulo: 'Puedes gastar', valor: 0, rojo: false, sub: f.texto, corto: L.libre + L.apartado < 0 ? 'Tus cuentas están por debajo de cero' : 'Apartaste de más en tus metas' }; // tono amable: la cifra grande queda en $0
  if (L.descontado > 0) return { rotulo: 'Puedes gastar', valor: L.libre, sub: `Reservado para pagos hasta el ${hastaLargo}${hz.ingreso ? `, cuando te llega ${hz.ingreso.nombre}` : ''}: ${$p(L.descontado)}`, corto: `Ya descontado lo que pagas hasta el ${hasta}` };
  return { rotulo: 'Puedes gastar', valor: L.libre, sub: hz.ingreso ? 'No tienes pagos antes de tu próximo ingreso' : 'No tienes pagos en los próximos 30 días', corto: hz.ingreso ? 'No tienes pagos antes de tu próximo ingreso' : 'No tienes pagos en los próximos 30 días' };
}
// ---------- La bóveda, para todos los oficios: la cifra arriba y debajo planos apilados; el que se toca viene al frente ----------
const plano = (id, dibujo, titulo, total, contenido) => html`<section class="bv-plano${planoAbierto === id ? ' bv-plano--frente' : ''}" data-plano="${id}">
  <button type="button" class="bv-cab" data-accion="plano" aria-expanded="${String(planoAbierto === id)}">${icono(dibujo)}<span>${titulo}</span><b>${total === null ? 'Falta dato' : $p(total)}</b></button>
  <div class="bv-cuerpo"><div>${contenido}</div></div></section>`;
const grande = (v) => html`<b style="--n:${anchoCifra($p(v))}">${$p(v)}</b>`;
const barra = (pct, nombre) => (pct === undefined ? '' : html`<div class="in-barra" role="progressbar" aria-label="${nombre}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>`);
// «Puedes gastar» arriba: toda la cifra se toca y lo dice.
const saldoLibre = (x) => html`<button type="button" class="bv-saldo" data-accion="centro"><span>${x.rotulo}</span>${x.valor === null ? '' : grande(x.valor)}<small>${x.corto}</small><span class="bv-ver">${x.valor === null ? 'Ponerlo' : 'Ver la cuenta'} ›</span></button>`;
// La cifra del día de quien presta, vende o conduce.
const saldoDia = (rotulo, valor, sub, pct) => html`<div class="bv-saldo"><span>${rotulo}</span>${valor === null ? '' : grande(valor)}${sub ? html`<small>${sub}</small>` : ''}${barra(pct, 'Te pagaron hoy')}</div>`;

function boveda(perfil, { d, h, hoyItems, vienen, estado, pagos, cobros, tarjetas, patrimonio }) {
  const mods = modulosEfectivos(d.ajustes, d);
  const conDeudas = mods.has('deudas') || mods.has('tarjetas');
  const conRuta = mods.has('prestamos');
  const simple = perfil === 'hogar' || perfil === 'negocio';
  const sinPoner = sinSaldo(d);
  const faltaSaldo = sinPoner.length ? `Falta el saldo de ${nombresCuentas(sinPoner)}` : '';
  const linea = (id) => patrimonio.tienes.lineas.find((l) => l.id === id)?.valor || 0;
  const cuentas = saldosCuentas(d).filter((x) => !x.cuenta.archivada).map((x) => ({ ...x.cuenta, saldo: x.saldo }));
  const filasCuentas = cuentas.map((c) => html`<a class="bv-fila" href="#/cuenta?id=${encodeURIComponent(c.id)}"><span class="bv-logo" aria-hidden="true">${iconoBanco(c.nombre) || icono(c.tipo === 'efectivo' ? 'efectivo' : 'banco')}</span><span>${c.nombre}</span><b>${formatoPesos(c.saldo)}</b></a>`);
  const aviso = faltaSaldo ? html`<p class="bv-nota">${faltaSaldo}</p>` : '';
  const pTienes = () => plano('cuentas', 'cuentas', 'Tienes', simple ? cuentas.reduce((s, c) => s + c.saldo, 0) : faltaSaldo ? null : linea('cuentas'), html`${simple ? '' : aviso}${filasCuentas}`);
  const pPagar = () => {
    const total = pagos.filter((it) => !it.marca).reduce((s, it) => s + (it.monto || 0), 0)
      + tarjetas.filter((t) => !t.cubierto).reduce((s, t) => s + (t.pagaTotal ? t.total : t.minimo), 0);
    return plano('pagos', 'deudas', 'Por pagar', total, porPagar(pagos, tarjetas, h));
  };
  // Quien vende ve «Me deben» aunque esté en cero; los demás, solo si hay a quién cobrar.
  const pDeben = () => {
    const tienda = perfil === 'tienda';
    const t = teDeben(d, h, patrimonio, hoyItems);
    const m = conRuta && !simple ? '' : seguro('me deben', () => meDeben(cobros, d, h, t.total));
    if (!m && !tienda) return '';
    const nota = tienda ? html`<p class="bv-nota">${[m && m.total !== t.total ? `Me deben ${$p(t.total)}` : '', subDeben(t)].filter(Boolean).join(' · ')} ${ayuda('te-deben')}</p>` : '';
    return plano('deben', 'cobro', m ? m.titulo : 'Me deben', m ? m.total : t.total, html`${nota}${m ? m.lista : html`<a class="bv-fila" href="#/quien-debe">Ver quién te debe ›</a>`}`);
  };
  const libre = () => seguro('libre', () => puedes({ d, h, hoyItems, vienen, estado })) || null;
  const pLibre = () => {
    const x = conDeudas ? libre() : null;
    return x ? plano('libre', 'efectivo', x.rotulo, x.valor, html`<p class="bv-nota">${x.sub}</p><button type="button" class="bv-fila" data-accion="centro">${x.valor === null ? 'Ponerlo' : 'Ver la cuenta'} ›</button>`) : '';
  };
  let arriba = '', debajo = '', planos = [];
  if (simple) {
    const x = libre();
    arriba = x ? saldoLibre(x) : '';
    planos = [pTienes(), pPagar(), pDeben()];
  } else if (perfil === 'prestamista') {
    const r = { ...resumenCobros(hoyItems), cobrado: cobradoHoy(d, h) };
    const cap = partesCapital(d, h);
    const pct = r.total > 0 ? Math.max(0, Math.min(100, Math.round(100 * r.alDia / r.total))) : undefined;
    const sub = r.total <= 0 ? 'Hoy no te toca cobrar a nadie' : r.faltanMonto <= 0 ? '¡Ya cobraste todo lo de hoy!' : `Faltan ${$p(r.faltanMonto)} de ${$p(r.total)}`;
    // Con deudas o gastos fijos, lo que se puede gastar va primero.
    const x = conDeudas || (d.recurrentes || []).some((y) => !y.deleted && y.tipo === 'gasto' && y.activo !== false) ? libre() : null;
    const enRuta = r.faltan > 0; // en la calle, con la ruta por delante: sin mostrar cuánta plata se tiene
    arriba = x ? saldoLibre(x) : saldoDia('Te pagaron hoy', r.cobrado, sub, pct);
    if (x && enRuta) debajo = html`<div class="in-compacta">Te pagaron <strong>${$p(r.cobrado)}</strong> de ${$p(r.total)}${barra(pct || 0, 'Te pagaron hoy')}</div>`;
    planos = [
      x && !enRuta ? plano('pagaron', 'ingreso', 'Te pagaron hoy', r.cobrado, html`<div class="bv-nota">${sub}${barra(pct, 'Te pagaron hoy')}</div>`) : '',
      enRuta ? '' : plano('cuentas', 'cuentas', 'Mi plata en total', faltaSaldo ? null : cap.total, html`${aviso}${filasCuentas}
        <a class="bv-fila" href="#/prestamos"><span class="bv-logo" aria-hidden="true">${icono('prestamo')}</span><span>En la calle</span><b>${$p(cap.enLaCalle)}</b></a>
        <p class="bv-nota">Qué es «Mi plata en total» ${ayuda('capital-total')}</p>`),
      pagos.length || tarjetas.some((t) => !t.cubierto) ? pPagar() : '', // sin nada que pagar no le quita sitio a la ruta
    ];
  } else if (perfil === 'tienda') {
    const v = seguro('vendido', () => ventasDeHoy(d, h)) || { vendido: 0, ganancia: 0 };
    arriba = saldoDia('Vendí hoy', v.vendido, v.sinCosto > 0 && v.sinCosto === v.vendido ? 'Sin costo anotado: no sabemos cuánto ganaste' : `Gané ${formatoPesos(v.ganancia)}${v.sinCosto > 0 ? `, sin contar ${$p(v.sinCosto)} sin costo anotado` : ''}`);
    const poco = seguro('acabando', () => porAcabarse(d)) || [];
    if (poco.length) debajo = html`<a class="in-acabando" href="#/inventario">Se está acabando: ${poco.length} ${poco.length === 1 ? 'producto' : 'productos'} ›</a>`;
    planos = [pTienes(), plano('mercancia', 'caja', 'Mercancía', linea('inventario'), html`<a class="bv-fila" href="#/inventario">Ver el inventario ›</a>`), pDeben(), pPagar(), pLibre()];
  } else if (perfil === 'conductor') {
    const l = limpioHoy(d.movimientos, h);
    const rot = html`Hoy me queda ${ayuda('limpio-hoy')}`;
    const det = `Entró ${formatoPesos(l.entro)} · gastos ${formatoPesos(l.salio)}`;
    arriba = !l.entro && !l.salio ? saldoDia(rot, null, 'Aún no anotas nada hoy')
      : l.limpio < 0 ? saldoDia(rot, null, html`<strong class="in-dato__aviso">Hoy gastaste ${formatoPesos(-l.limpio)} más de lo que entró</strong><br>${det}`)
      : saldoDia(rot, l.limpio, det);
    planos = [pTienes(), pPagar(), pDeben(), pLibre()];
  }
  // El conductor (también si presta) conserva a la vista sus botones y la barra de la cuota.
  if (perfil === 'conductor' || (perfil === 'prestamista' && d.ajustes?.perfil === 'conductor')) {
    const c = seguro('cuota', () => cuotaCarro(d, h));
    debajo = html`${debajo}${botonesConductor(perfilMod.rasgosPerfil?.(d.ajustes) || {})}${c ? barraCuota(c, h) : ''}`;
  }
  return html`<section class="bv" aria-label="Resumen">${arriba}${debajo ? html`<div class="bv-debajo">${debajo}</div>` : ''}<div class="bv-planos">${planos}</div></section>`;
}
// ---------- Accesos rápidos: ocho botones debajo de los planos ----------
const enCatalogo = (mapa) => CATALOGO.filter((x) => mapa.has(x.clave)).map((x) => ({ ...x, ...mapa.get(x.clave) }));
/** Botones grandes de Inicio, para quien vende o atiende: [texto, clave]. */
function botonesGrandes(d) {
  const mods = modulosEfectivos(d.ajustes || {}, d);
  return [
    mods.has('compraventa') ? ['Vendí', 'venta'] : null,
    mods.has('servicios') && ((d.ajustes?.tiposNegocio || []).includes('peluqueria') || [...(d.servicios || []), ...(d.equipo || [])].some((x) => !x.deleted && !x.archivado)) ? ['Nuevo trabajo', 'servicio'] : null,
  ].filter(Boolean);
}
// Lo que ya tiene botón grande no se repite abajo, salvo que la persona lo haya escogido.
function misAccesos(d, mapa) {
  // «Por pagar» ya tiene su plano: solo sale aquí si la persona lo escogió.
  const grandes = d.ajustes?.atajos?.length ? [] : [...botonesGrandes(d).map(([, clave]) => clave), 'agenda'];
  return atajosDe(d, [...mapa.keys()].filter((k) => !grandes.includes(k)));
}
function accesosRapidos(d) {
  const mapa = accesos(d);
  const mios = misAccesos(d, mapa);
  return html`<section class="at-caja" aria-label="Accesos rápidos">
    <div class="at">${enCatalogo(mapa).filter((a) => mios.includes(a.clave)).map((a) => (a.ruta
    ? html`<a class="at-b" href="#/${a.ruta}">${cajita(a.icono, a.texto)}</a>`
    : html`<button type="button" class="at-b" data-accion="atajo" data-clave="${a.clave}">${cajita(a.icono, a.texto)}</button>`))}</div>
    <button type="button" class="btn btn--texto btn--chico" data-accion="cambiar-atajos">Cambiar botones</button></section>`;
}
function abrirCambiarAtajos() {
  const d = store.datos();
  const mapa = accesos(d);
  const sel = new Set(misAccesos(d, mapa));
  abrirHoja({
    titulo: 'Tus botones',
    contenido: html`<div class="pila">
      <div class="at">${enCatalogo(mapa).map((a) => html`<button type="button" class="at-b" data-clave="${a.clave}" aria-pressed="${String(sel.has(a.clave))}">${cajita(a.icono, a.texto)}</button>`)}</div>
      <p class="texto-2 centro" data-lleno aria-live="polite"></p>
      ${boton('Guardar', { bloque: true, attrs: { 'data-guardar': '1' } })}
    </div>`,
    alAbrir: (el, cerrar) => {
      const fichas = [...el.querySelectorAll('[data-clave]')];
      const pintar = () => {
        const lleno = sel.size >= MAX_ATAJOS;
        for (const b of fichas) { const si = sel.has(b.dataset.clave); b.setAttribute('aria-pressed', String(si)); b.disabled = lleno && !si; }
        el.querySelector('[data-lleno]').textContent = lleno ? 'Quita una para poner otra' : `Puedes marcar ${MAX_ATAJOS - sel.size} más`;
      };
      pintar();
      delegar(el, 'click', '[data-clave]', (ev, b) => { if (!sel.delete(b.dataset.clave)) sel.add(b.dataset.clave); pintar(); });
      el.querySelector('[data-guardar]').addEventListener('click', async () => {
        try { await store.guardarAjustes({ atajos: [...sel] }); cerrar(); }
        catch (e) { console.error('Accesos:', e?.message); toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' }); }
      });
    },
  });
}

// Atajos del estudiante y del domiciliario, debajo de la cifra.
function atajosSimples(d, h) {
  const rasgos = perfilMod.rasgosPerfil?.(d.ajustes) || {};
  const atajos = rasgos.estudiante ? [RAP.tinto, RAP.snack, ...(rasgos.domicilios ? [RAP.domicilio] : [])] : rasgos.domicilios ? [RAP.domicilio] : [];
  return html`${botonesRapidos(atajos)}${Number(d.ajustes?.topeHormiga) > 0 ? html`<section class="tarjeta" aria-label="Gastos pequeños">${lineaHormiga(d, h)}</section>` : ''}`;
}

// ---------- «Por pagar» y «Me deben»: una fila por cosa, con un solo botón; lo demás sale al tocar la fila ----------
const MAX_FILAS = 4;
const cuando = (it, h) => {
  const n = it.vencido ? it.diasAtraso || diasEntre(it.fecha, h) : 0;
  return n > 0 ? html`<span class="in-corta__rojo">Vencido hace ${dias(n)}</span>` : it.fecha <= h ? 'Hoy' : `${formatoCorto(it.fecha)}${it.extra?.fechaFin ? ` ${conAl(it.extra.fechaFin)}` : ''}`;
};
const filaBase = (nombre, sub, der) => html`<div class="in-corta">${nombre(html`<span class="in-corta__sub">${sub}</span>`)}${der}</div>`;
const iconoWa = (enlace, nombre) => html`<a class="in-icono" href="${enlace}" target="_blank" rel="noopener" aria-label="Abrir WhatsApp de ${nombre}">${icono('whatsapp', { tam: 22 })}</a>`;
function filaCorta(it, h) {
  const nombre = nombreItem(it), cobro = it.tipo === 'cobro';
  const a = it.marca ? null : it.acciones?.find((x) => !esNo(x)) || it.acciones?.[0];
  const dice = it.modulo === 'prestamos' ? 'Me pagó' : a?.texto; // el mismo nombre que en «Por pagar» y «Me deben»
  const texto = (sub) => html`<button type="button" class="in-corta__texto" data-accion="opciones" data-item="${it.clave}"><span class="in-corta__nombre">${nombre}</span>${sub}</button>`;
  return filaBase(texto, it.marca ? it.marca.texto : html`${cuando(it, h)} · ${$p(it.monto)}${it.extra?.saldo > it.monto ? ` de ${$p(it.extra.saldo)}` : ''}`, html`
    ${cobro && !it.marca && it.extra?.wa ? iconoWa(it.extra.wa, nombre) : ''}
    ${it.marca?.deshacer ? boton('Deshacer', { variante: 'texto', chico: true, attrs: { 'data-accion': 'hoy', 'data-item': it.clave, 'data-hoy': it.marca.deshacer } }) : ''}
    ${a ? boton(dice, { variante: cobro ? 'cobra' : 'primario', chico: true, attrs: { 'data-accion': 'hoy', 'data-item': it.clave, 'data-hoy': a.clave, 'aria-label': `${dice} ${nombre} ${$p(it.monto)}` } }) : ''}`);
}
const enlaceFila = (nombre, ruta) => (sub) => html`<a class="in-corta__texto" href="#/${ruta}"><span class="in-corta__nombre">${nombre}</span>${sub}</a>`;
const listaCorta = (titulo, filas, ruta, vacio, total = 0) => html`<section class="tarjeta in-cortas" aria-label="${titulo}">
  <h2 class="in-cortas__titulo">${titulo}${total > 0 ? html` <span>${$p(total)}</span>` : ''}</h2>
  ${filas.length ? filas.slice(0, MAX_FILAS) : html`<p class="texto-2">${vacio}</p>`}
  <a class="btn btn--texto btn--chico in-cortas__todos" href="#/${ruta}">Ver todos ›</a></section>`;

function porPagar(cosas, tarjetas, h) {
  const filas = [
    ...cosas.map((it) => [it.fecha, filaCorta(it, h)]),
    ...tarjetas.filter((t) => !t.cubierto).map((t) => [t.fecha, filaBase(enlaceFila(t.nombre, `tarjeta?id=${encodeURIComponent(t.tarjetaId)}`), `${formatoCorto(t.fecha)} · ${$p(t.pagaTotal ? t.total : t.minimo)}`, '')]),
  ].sort((a, b) => a[0].localeCompare(b[0])).map((x) => x[1]);
  return listaCorta('Por pagar', filas, 'agenda', 'No tienes pagos en los próximos 30 días.');
}

const restos = new Map(); // lo que mostró la lista sin fecha: «Me pagó» cobra eso y no otra cuenta de la misma persona
function meDeben(cosas, d, h, total) {
  // Un renglón por préstamo o venta, con su cuota más urgente: si no, una sola persona llena la lista. Las demás cuotas están en «Ver todos».
  const vistos = new Set();
  cosas = cosas.filter(({ extra }) => !extra?.prestamoId || (!vistos.has(extra.prestamoId) && vistos.add(extra.prestamoId)));
  const sinFecha = deudasSinFila(d, h, cosas); // lo que se debe sin fecha acordada va después
  restos.clear(); for (const p of sinFecha) restos.set(p.clave, p);
  const filas = [...cosas.map((it) => filaCorta(it, h)),
    ...sinFecha.map((p) => filaBase(enlaceFila(p.nombre, p.clienteId ? `cliente?id=${p.clienteId}` : p.items[0]?.ruta || 'quien-debe'), $p(p.total), html`${iconoWa(enlaceWhatsAppLibre(p.tel, textoCobroPersona(p, h)), p.nombre)}
      ${accionCobro(p) ? boton(diceCobro(p), { variante: 'cobra', chico: true, attrs: { 'data-accion': 'cobrar-persona', 'data-persona': p.clave, 'aria-label': `${diceCobro(p)} ${p.nombre} ${$p(p.total)}` } }) : ''}`))];
  if (!filas.length) return '';
  // Un ingreso fijo (pensión, iguala) no es una deuda: si hay, la lista se llama «Por recibir». El total ya trae los que llegaron; faltan los que vienen.
  const fijos = cosas.filter((it) => !it.marca && /^(rec|iguala):/.test(it.clave));
  const titulo = fijos.length || !(total > 0) ? 'Por recibir' : 'Me deben', suma = total + fijos.filter((it) => it.fecha > h).reduce((s, it) => s + it.monto, 0);
  return { titulo, total: suma, lista: listaCorta(titulo, filas, 'quien-debe', '', suma) };
}

// Todo lo que se puede hacer con una fila: pagar otra parte, no aplica este mes, WhatsApp, ver el detalle.
function abrirOpciones(it, h) {
  const { cerrada } = abrirHoja({
    titulo: nombreItem(it),
    contenido: html`<div class="pila pila--chica">
      <p class="texto-2">${it.marca ? it.marca.texto : html`${cuando(it, h)} · ${$p(it.monto)}${it.detalle ? ` · ${it.detalle}` : ''}`}</p>
      ${(it.marca ? [] : it.acciones || []).map((a, i) => boton(a.texto, { variante: i ? 'secundario' : 'primario', bloque: true, attrs: { 'data-op': a.clave } }))}
      ${it.extra?.wa && !it.marca ? html`<a class="btn btn--secundario btn--bloque" href="${it.extra.wa}" target="_blank" rel="noopener">Abrir WhatsApp</a>` : ''}
      ${it.ruta ? boton('Ver el detalle', { variante: 'texto', bloque: true, attrs: { 'data-op': 'ver' } }) : ''}
    </div>`,
    alAbrir: (el, cerrar) => delegar(el, 'click', '[data-op]', (ev, b) => {
      cerrar();
      cerrada.then(() => new Promise((ok) => { setTimeout(ok, 80); })).then(() => (b.dataset.op === 'ver' ? ir(...rutaDe(it.ruta)) : ejecutar(it, b.dataset.op)))
        .catch((e) => { console.error('Opciones:', e?.message); toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' }); });
    }),
  });
}
const rutaDe = (ruta) => { const [n, q] = ruta.split('?'); return [n, Object.fromEntries(new URLSearchParams(q || ''))]; };

const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function lineasRojas(d) {
  const sinPoner = sinSaldo(d);
  const neg = cuentasNegativas(saldosCuentas(d)).filter((c) => !sinPoner.some((x) => x.id === c.id));
  return sinPoner.length || neg.length ? html`<div class="pila pila--chica">
    ${sinPoner.map((c) => html`<a class="in-porponer" href="#/cuenta?id=${encodeURIComponent(c.id)}">¿Cuánto tienes hoy en ${c.nombre}? Ponlo ›</a>`)}
    ${neg.map((c) => html`<div class="in-roja"><span class="in-roja__t">${icono('alerta', { tam: 20 })} ${c.nombre} quedó en ${formatoPesos(c.saldo)}</span><a href="#/cuenta?id=${encodeURIComponent(c.id)}">Corregir ›</a></div>`)}</div>` : '';
}

const telLimpio = (t) => String(t || '').replace(/[^\d+]/g, '');
// Pagos y cobros, como en Pendientes: botones pequeños a la derecha; lo de «no» como texto. Un pago dice cuánto y de qué cuenta sale.
const esNo = (a) => a.clave === 'abonar' || a.clave === 'omitir' || a.clave === 'nopago' || a.clave === 'deshacer';
function pieDeFila(it, contacto = '') {
  const largo = it.acciones?.some((a) => a.clave === 'otro');
  const texto = (a) => (it.tipo === 'pago' && !esNo(a) && !a.texto.includes('$') ? `${a.texto} ${$p(it.monto)}` : a.texto);
  return html`<div class="in-pago">${contacto}${[...(it.acciones || [])].sort((a, b) => esNo(b) - esNo(a)).map((a) => boton(texto(a), {
    variante: esNo(a) ? 'texto' : 'secundario', chico: true,
    attrs: { 'data-accion': 'hoy', 'data-item': it.clave, 'data-hoy': a.clave, ...(largo && a.clave === 'pago' ? { 'data-largo': '1' } : {}) } }))}${it.acciones?.length && it.cuentaTexto ? html`<small class="in-cuenta">${it.cuentaTexto}</small>` : ''}</div>`;
}

// El registro que movió la plata de una fila ya hecha: se abre como en Movimientos.
const registroDe = ({ extra: x = {} }) => (x.movId ? ['movimientos', x.movId] : x.pagoId && !x.noPago ? [x.deudaId ? 'pagosDeuda' : 'pagos', x.pagoId] : null);
const botonMov = ([col, ref], cuerpo) => html`<button type="button" class="cobro__cabeza in-mov" data-accion="abrir-mov" data-col="${col}" data-ref="${ref}">${cuerpo}</button>`;

function itemHoy(it, h, { varios = false, hecho = false } = {}) {
  const cobro = it.tipo === 'cobro', nombre = nombreItem(it);
  const dd = it.vencido ? it.diasAtraso || diasEntre(it.fecha, h) : 0;
  const rotulo = it.vencido ? (textoVencido(it.fecha, h) || (dd > 0 ? `Vencido hace ${dias(dd)}` : 'Atrasada')) : '';
  const etiq = it.vencido
    ? etiqueta(`${rotulo}${it.recargo ? ` · recargo ${formatoPesos(it.recargo)}` : ''}`, 'peligro')
    : etiqueta('Hoy', 'luka');
  // La etiqueta roja ya dice los días y el recargo: no se repiten en el detalle.
  const detalle = it.vencido && !it.marca ? String(it.detalle || '').replace(/ · \d+ días?( · recargo .*)?$/, '') : it.detalle;
  const base = detalle || (it.marca ? '' : cobro ? 'Por recibir' : 'Por pagar');
  const sub = base;
  // La etiqueta va bajo el título: a la derecha apretaba el nombre y se partía en dos líneas.
  const cabeza = html`
    <span class="n-item__emoji" aria-hidden="true">${signo(cobro)}</span>
    <div class="fila__cuerpo">
      <div class="fila__titulo in-completo">${nombre}</div>
      ${sub ? html`<div class="fila__sub">${sub}</div>` : ''}
      ${!it.marca && !it.acciones?.length && it.cuentaTexto ? html`<div class="fila__sub in-cuenta-linea">${it.cuentaTexto}</div>` : ''}
      ${it.marca && !it.vencido ? '' : html`<div class="in-etiq">${etiq}</div>`}
    </div>
    <div class="fila__der">${cifra(it.monto, { tam: 's' })}</div>`;
  const tel = telLimpio(it.extra?.tel);
  const conWa = cobro && !it.marca && it.extra?.wa;
  const contacto = !it.marca && (tel || conWa) ? html`
    ${tel ? html`<a class="in-icono" href="tel:${tel}" aria-label="Llamar a ${nombre}">${icono('telefono', { tam: 20 })}</a>` : ''}
    ${conWa ? iconoWa(it.extra.wa, nombre) : ''}
    ${conWa && it.extra.waLibre && it.extra.clienteId ? html`<a class="in-wa-tel" href="#/cliente?id=${encodeURIComponent(it.extra.clienteId)}">Agregar teléfono</a>` : ''}` : '';
  let pie = '';
  if (it.marca) {
    pie = html`
      <div class="cobro__marca ${it.marca.tono === 'ok' ? 'cobro__marca--pago' : 'cobro__marca--nopago'}">
        <span>${it.marca.texto}</span>
        ${it.marca.deshacer ? boton('Deshacer', { variante: 'texto', chico: true, attrs: { 'data-accion': 'hoy', 'data-item': it.clave, 'data-hoy': it.marca.deshacer } }) : ''}
        ${it.marca.editar ? boton('Editar', { variante: 'texto', chico: true, attrs: { 'data-accion': 'hoy', 'data-item': it.clave, 'data-hoy': it.marca.editar } }) : ''}
      </div>`;
  } else if (it.acciones?.length || contacto) {
    pie = pieDeFila(it, contacto);
  }
  const sel = varios && !it.marca && it.acciones?.some((a) => a.clave === 'pago') && it.extra?.prestamoId;
  return html`
    <div class="cobro n-item ${it.vencido ? 'n-item--vencido in-item--vencido' : ''}">
      <div class="in-fila">
        ${sel ? html`<label class="in-casilla"><input type="checkbox" id="sel-${it.clave}" data-sel="${it.clave}" ${seleccion.has(it.clave) ? 'checked' : ''} aria-label="Seleccionar a ${nombre}"></label>` : ''}
        ${sel ? html`<label class="cobro__cabeza" for="sel-${it.clave}">${cabeza}</label>` : hecho && it.marca && registroDe(it) ? botonMov(registroDe(it), cabeza)
          : it.ruta ? html`<a class="cobro__cabeza" href="#/${it.ruta}">${cabeza}</a>` : html`<div class="cobro__cabeza">${cabeza}</div>`}
      </div>
      ${varios ? '' : pie}
    </div>`;
}

async function deshacerUltimoCobro(prestamoId) {
  const g = ultimoPagoDeHoy(store.listar('pagos'), prestamoId, hoy());
  if (!g) return;
  await store.borrar('pagos', g.id);
  toast(`Listo, se deshizo el pago de ${$p(g.valor)}`);
}

// En la ruta la fila ya trae «Deshacer»: el aviso del cobro va sin botón (quedaba sobre «Me pagó») y solo.
async function cobrarEnRuta(item, clave) {
  const antes = new Set(document.querySelectorAll('.toast'));
  await ejecutar(item, clave);
  const nuevo = [...document.querySelectorAll('.toast--ok')].filter((t) => !antes.has(t)).pop();
  if (!nuevo || !nuevo.textContent.startsWith('Te pagó')) return; // «Quedó de pagar» conserva su «Deshacer»
  nuevo.querySelector('.toast__accion')?.remove();
  document.querySelectorAll('.toast').forEach((t) => { if (t !== nuevo) t.remove(); });
}

const sePuedePagar = (it) => it.modulo === 'prestamos' && it.extra?.prestamoId && !it.marca && it.acciones?.some((a) => a.clave === 'pago');

// Cobro de la ruta: fila compacta (nombre, monto, Me pagó). Fiados y demás siguen con la fila de siempre.
const esRuta = (it) => it.modulo === 'prestamos' && !!it.extra?.prestamoId && (!!it.marca || !!it.acciones?.some((a) => a.clave === 'pago'));

function filaRuta(it, h, { varios = false } = {}) {
  const x = it.extra || {};
  const nombre = nombreItem(it);
  const noPago = !!x.noPago;
  const parcial = !it.marca && x.pagadoHoy > 0 && x.debia > x.pagadoHoy;
  const mora = x.mora || 0;
  const debeSinMora = Math.max(0, (noPago ? x.debia : it.monto) - mora);
  const hecho = !!it.marca && !noPago;
  let linea = '';
  if (noPago) linea = textoAtraso({ noPagoHoy: true, debe: debeSinMora, mora, hoy: h });
  else if (hecho) linea = it.marca.texto;
  else if (parcial) linea = `Abonó ${$p(x.pagadoHoy)} · faltan ${$p(it.monto)}`;
  else if (it.vencido) linea = textoAtraso({ diasAtraso: x.diasAtraso || diasEntre(it.fecha, h), ultimoNoPago: x.ultimoNoPago, debe: debeSinMora, mora, hoy: h }) || it.detalle || '';
  else linea = it.detalle || '';
  const rojo = noPago || !!it.vencido;
  const valor = noPago ? x.debia : it.monto;
  // El monto va junto al detalle; si la línea ya lo dice, no se repite.
  const yaLoDice = hecho || linea.includes($p(valor || 0));
  const cuerpo = () => html`<span class="in-ruta__titulo">${nombre}</span>${barrio}${nota}<span class="in-ruta__linea">${yaLoDice ? '' : html`<strong class="in-ruta__monto">${$p(valor || 0)}</strong>${linea ? ' · ' : ''}`}${linea}</span>`;
  const sel = varios && sePuedePagar(it);
  const clave = it.marca?.deshacer || (!it.marca && it.acciones?.some((a) => a.clave === 'deshacer') ? 'deshacer' : ''); // un abono parcial no trae marca
  const deshacer = clave && !varios ? boton('Deshacer', { variante: 'texto', chico: true, attrs: { 'data-accion': 'hoy', 'data-item': it.clave, 'data-hoy': clave } }) : '';
  const barrio = (ordenRuta === 'barrio' || ordenRuta === 'mia') && x.barrio ? html`<span class="rc2-barrio">${x.barrio}</span>` : '';
  const nota = x.promesa && !hecho && !noPago ? html`<span class="rc2-nota">${textoPromesa(x.promesa, h)}</span>` : '';
  return html`<div class="in-ruta${rojo ? ' in-ruta--atraso' : ''}${hecho ? ' in-ruta--hecho' : ''}${deshacer ? ' in-ruta--marcada' : ''}" data-nombre="${sinTildes(nombre)}">
    ${sel ? html`<label class="in-casilla"><input type="checkbox" id="sel-${it.clave}" data-sel="${it.clave}" ${seleccion.has(it.clave) ? 'checked' : ''} aria-label="Seleccionar a ${nombre}"></label>` : ''}
    ${hecho ? html`<div class="in-ruta__nombre">${cuerpo()}</div>` : sel ? html`<label class="in-ruta__nombre" for="sel-${it.clave}">${cuerpo()}</label>`
      : html`<button type="button" class="in-ruta__nombre" data-accion="hoy" data-item="${it.clave}" data-hoy="otro">${cuerpo()}<span class="solo-lector"> · toca para otra cantidad o contacto</span></button>`}
    ${x.wa && !varios && !hecho ? html`<a class="in-ruta__wa" href="${x.wa}" target="_blank" rel="noopener" aria-label="Abrir WhatsApp de ${nombre}">${icono('whatsapp', { tam: 22 })}</a>` : ''}
    ${hecho ? html`<span class="in-ruta__cobrado">${icono('check', { tam: 18 })}Pagó</span>` : noPago || varios ? '' : boton('Me pagó', { variante: 'cobra', attrs: { 'data-accion': 'hoy', 'data-item': it.clave, 'data-hoy': 'pago', 'data-largo': '1', 'aria-label': `Me pagó ${nombre} ${$p(it.monto || 0)}` } })}
    ${deshacer ? html`<div class="in-ruta__deshacer">${deshacer}</div>` : ''}
  </div>`;
}

// Falta por hacer: lo que no tiene marca, lo que sigue atrasado y lo que dice «No pagó».
const sigueEnHoy = (it) => !it.marca || !!it.vencido || !!it.extra?.noPago;
// Lo que se marca se queda en su sitio hasta salir de Inicio: si la fila se fuera, el siguiente cliente subiría justo debajo del dedo.
const seVeEnHoy = (it) => sigueEnHoy(it) || pendientesVisita.has(claveFila(it));
const abiertos = new Set(); // qué pliegues dejó abiertos la persona

function ordenarRuta(base) {
  if (ordenRuta === 'atraso') {
    // «No pagó» cuenta como vencido para el orden (sin cambiar la fila).
    const porClave = new Map(base.map((i) => [i.clave, i]));
    // Quien paga a diario trae la fecha de hoy aunque deba días: el orden usa sus días de atraso.
    const r = ordenarHoy(base.map((i) => ({ ...i, vencido: i.vencido || !!i.extra?.noPago, fecha: i.extra?.diasAtraso > 0 ? sumarDias(hoy(), -i.extra.diasAtraso) : i.fecha })), ordenVisita);
    ordenVisita = r.orden;
    return r.lista.map((i) => porClave.get(i.clave));
  }
  const nom = (it) => sinTildes(it.extra?.nombre || it.titulo);
  if (ordenRuta === 'mia') return ordenarPorRuta(base, store.ajustes().rutaOrden, (i) => i.extra?.clienteId, nom);
  const bar = (it) => sinTildes(it.extra?.barrio);
  return [...base].sort((a, b) => ordenRuta === 'barrio'
    ? (!a.extra?.barrio - !b.extra?.barrio) || bar(a).localeCompare(bar(b), 'es') || nom(a).localeCompare(nom(b), 'es')
    : (!a.extra?.nombre - !b.extra?.nombre) || nom(a).localeCompare(nom(b), 'es'));
}

function seccionHoy(hoyItems, h, perfil) {
  const ruta = perfil === 'prestamista';
  if (ruta) ordenRuta = localStorage.getItem('luka.ordenRuta') || 'atraso'; // se recuerda el orden escogido
  // Quien quedó de pagar otro día sale de la lista y queda en su pliegue.
  const quedaron = quedaronDePagar(store.datos(), h);
  const esperan = new Set(quedaron.map((q) => q.prestamo.id));
  const base = hoyItems.filter((it) => seVeEnHoy(it) && !esperan.has(it.extra?.prestamoId));
  let lista;
  if (ruta) lista = ordenarRuta(base);
  else { const r = ordenarHoy(base, ordenVisita); ordenVisita = r.orden; lista = r.lista; }
  const candidatos = lista.filter(sePuedePagar);
  const varios = modoVarios && candidatos.length >= 2;
  const suma = candidatos.filter((it) => seleccion.has(it.clave)).reduce((s, it) => s + (it.monto || 0), 0);
  const delDia = hoyItems.filter((it) => esRuta(it) && !esperan.has(it.extra.prestamoId));
  const faltan = delDia.filter((it) => !it.marca && !(it.extra.pagadoHoy > 0)).length;
  const pagaron = delDia.filter((it) => it.marca && !it.extra.noPago && it.extra.pagadoHoy > 0 && it.extra.pagadoHoy >= it.extra.debia).length;
  const abonaron = delDia.filter((it) => it.extra.pagadoHoy > 0).length - pagaron;
  const noPagaron = delDia.filter((it) => it.marca && it.extra.noPago).length;
  const prometieron = hoyItems.filter((it) => esRuta(it) && esperan.has(it.extra.prestamoId)).length;
  const titulo = !ruta || !(faltan || pagaron || abonaron || noPagaron || prometieron) ? 'Hoy'
    : !pagaron && !abonaron && !noPagaron && !prometieron ? `Hoy · ${faltan} por cobrar`
    : [`Faltan ${faltan}`, pagaron ? `${pagaron} ${pagaron === 1 ? 'pagó' : 'pagaron'}` : '', abonaron ? `${abonaron} ${abonaron === 1 ? 'abonó' : 'abonaron'}` : '', noPagaron ? `${noPagaron} no ${noPagaron === 1 ? 'pagó' : 'pagaron'}` : '', prometieron ? `${prometieron} ${prometieron === 1 ? 'quedó' : 'quedaron'} de pagar` : ''].filter(Boolean).join(' · ');
  const controles = ruta && (lista.filter(esRuta).length >= 6 || ordenRuta === 'mia') ? html`<div class="in-ruta-barra">
      <input type="search" class="campo__control in-busca" data-busca value="${busquedaRuta}" placeholder="Buscar cliente" aria-label="Buscar cliente" autocomplete="off">
      <div class="in-chips" role="group" aria-label="Ordenar por">${[['mia', 'Mi ruta'], ['atraso', 'Atraso'], ['nombre', 'Nombre'], ['barrio', 'Barrio']].map(([k, t]) => html`<button type="button" class="in-chip${ordenRuta === k ? ' in-chip--on' : ''}" aria-pressed="${ordenRuta === k ? 'true' : 'false'}" data-accion="orden-ruta" data-orden="${k}">${t}</button>`)}</div>
      ${ordenRuta === 'mia' ? boton('Ordenar mi ruta', { variante: 'texto', chico: true, attrs: { 'data-accion': 'orden-ruta', 'data-orden': 'editar' } }) : ''}
    </div>` : '';
  return html`
    <section class="pila pila--chica n-hoy" aria-label="Hoy">
      <div class="hilera hilera--entre in-hoy-cab"><h2 class="seccion-titulo">${titulo}</h2>
        ${candidatos.length >= 2 && !varios ? boton('Marcar varios', { variante: 'texto', chico: true, attrs: { 'data-accion': 'varios-entrar' } }) : ''}</div>
      ${controles}
      ${lista.length
        ? html`<div class="tarjeta">${lista.map((it) => (esRuta(it) ? filaRuta(it, h, { varios }) : itemHoy(it, h, { varios })))}</div>`
        : html`<p class="in-nada">Nada pendiente hoy</p>`}
      ${quedaron.length ? html`<details class="in-hecho" data-pliegue="promesas" ${abiertos.has('promesas') ? 'open' : ''}><summary>Quedaron de pagar (${quedaron.length}) ›</summary><div class="tarjeta">${quedaron.map(({ prestamo: p, promesa, est }) => {
        const n = store.obtener('clientes', p.clienteId)?.nombre || 'Cliente';
        return html`<div class="in-ruta" data-nombre="${sinTildes(n)}"><a class="in-ruta__nombre rc2-enlace" href="#/prestamo?id=${p.id}"><span class="in-ruta__titulo">${n}</span><span class="rc2-nota">${textoPromesa(promesa, h)} · debe ${$p(est.saldo)}</span></a></div>`;
      })}</div></details>` : ''}
      ${varios ? html`<div class="in-varios" role="region" aria-label="Marcar varios">
        ${boton(`Me pagaron (${[...seleccion].filter((k) => candidatos.some((x) => x.clave === k)).length}) · ${formatoPesos(suma)}`, { attrs: { 'data-accion': 'varios-pagar', id: 'in-varios-pagar' } })}
        ${boton('Cancelar', { variante: 'secundario', attrs: { 'data-accion': 'varios-cancelar' } })}
      </div>` : ''}
    </section>`;
}

const filaSuelta = (f) => {
  const corte = f.clave.indexOf(':');
  return html`<div class="cobro n-item"><div class="in-fila">${botonMov([f.clave.slice(0, corte), f.clave.slice(corte + 1)], html`
  <span class="n-item__emoji" aria-hidden="true">${signo(f.entro)}</span>
  <div class="fila__cuerpo"><div class="fila__titulo in-completo">${f.titulo}</div></div>
  <div class="fila__der">${cifra(f.valor, { tam: 's' })}</div>`)}</div></div>`;
};

function seccionHecho(hoyItems, h, perfil, d) {
  const hechos = hoyItems.filter((it) => !sigueEnHoy(it));
  const parciales = hoyItems.filter((it) => !it.marca && it.extra?.pagadoHoy > 0); // los abonos parciales también suman: cuadra con «Te pagaron hoy»
  const r = resumenHechoDetalle([...hechos, ...parciales]);
  const act = actividadHoy(d, h, [...hechos, ...parciales]); // gastos, ingresos, préstamos entregados, tarjetas y ventas anotados hoy
  if (!r.n && !act.filas.length) return '';
  const noPago = hoyItems.filter((it) => it.extra?.noPago && it.marca).length;
  const soloCobros = perfil === 'prestamista' && !act.filas.length && r.n === r.cobros;
  const partes = soloCobros
    ? [`${r.cobros} ${r.cobros === 1 ? 'cobro' : 'cobros'}`, r.cobrado ? $p(r.cobrado) : '', noPago ? `${noPago} no pagó` : '']
    : [act.entro ? `entró ${$p(act.entro)}` : '', act.salio ? `salió ${$p(act.salio)}` : '', noPago ? `${noPago} no pagó` : ''];
  return html`<div class="in-dia"><details class="in-hecho" data-pliegue="hecho" ${abiertos.has('hecho') ? 'open' : ''}><summary>${soloCobros ? 'Ya cobré hoy' : 'Hoy'}: ${partes.filter(Boolean).join(' · ') || 'nada movió plata'} ›</summary><div class="tarjeta">${hechos.map((it) => (esRuta(it) && !it.marca ? filaRuta(it, h) : itemHoy(it, h, { hecho: true })))}${act.filas.map(filaSuelta)}</div></details></div>`;
}

const verTodo = html`<a class="btn btn--secundario btn--bloque in-todo" href="#/modulos">Ver todo lo que hace Luka$</a>`;

function estadoVacio(prestamosActivo) {
  return html`
    <div class="pila pila--grande">
      <div class="vacia">
        <div class="vacia__icono">${icono('cuentas', { tam: 40 })}</div>
        <div class="vacia__titulo">Empecemos por tus cuentas</div>
        <p class="vacia__texto">Crea tu primera cuenta (efectivo, Nequi, banco…) o haz la guía de inicio y Luka$ se adapta a lo que haces.</p>
        <div class="pila pila--chica" style="width:100%;max-width:320px">
          ${boton('Crear mi primera cuenta', { bloque: true, attrs: { 'data-accion': 'primera-cuenta' } })}
          ${boton('Hacer la guía', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'guia' } })}
          ${prestamosActivo ? boton('Pegar mi lista de préstamos', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'importar' } }) : ''}
        </div>
      </div>
      ${verTodo}
    </div>`;
}

function guardarHistorial(d, h, p) {
  const mes = h.slice(0, 7);
  const previo = d.historial.find((x) => x.id === mes);
  // En modo Google, hasta que termine la sincronización los datos de este celular o computador pueden estar atrasados.
  if (!puedeMostrarGuia() || escribiendoHistorial || (previo && previo.fecha === h)) return;
  escribiendoHistorial = true;
  store.fijar('historial', mes, { patrimonio: p.neto, tienes: p.tienes.total, debes: p.debes.total, fecha: h })
    .catch((e) => console.error('Historial:', e?.message))
    .finally(() => { escribiendoHistorial = false; });
}

registrarPantalla('inicio', {
  titulo: 'Inicio',
  pestaña: 'inicio',
  vivo: true,
  render(cont) {
    const d = store.datos();
    const h = hoy();
    const aj = store.ajustes();
    const racha = calcularRacha(d.actividad.map((a) => a.id), h);
    const sinCuentas = d.cuentas.filter((c) => !c.archivada).length === 0 && d.prestamos.length === 0;
    const guia = estadoGuia(aj, d);
    let quitarSync = null;
    const items = new Map();
    if (diaVisita !== h) { limpiarVisita(); diaVisita = h; }

    if (sinCuentas) {
      if (guia === 'mostrar') {
        if (puedeMostrarGuia()) { ir('guia'); return undefined; }
        // Aparato nuevo en modo Google: se espera a que termine la primera sincronización antes de abrir la guía.
        quitarSync = sync.suscribir((est) => { if (['sincronizado', 'pendiente'].includes(est.tipo)) repintar(); });
      }
      montar(cont, estadoVacio(modulosEfectivos(aj, d).has('prestamos'))); // V38: «Pegar mi lista» solo si Préstamos es elección explícita
    } else {
      const patrimonio = patrimonioNeto(d, h, aportesPatrimonio(d, h));
      const hoyItems = itemsFecha(d, { desde: null, hasta: h, hoy: h });
      const vienen = seguro('lo que viene', () => loQueViene(d, h, sumarDias(h, 45), itemsFecha, hoyItems)) || [];
      const porVenir = agruparDiarias(vienen.filter((it) => it.fecha <= sumarDias(h, 30)), d, h).filter((it) => !it.marca);
      // En las listas, cada fijo sale una vez, aunque la cifra de arriba resta todas sus repeticiones.
      const proximos = porVenir.filter((it) => it.acciones?.length || it.extra?.fechaFin);
      for (const it of [...hoyItems, ...porVenir]) items.set(it.clave, it);
      for (const it of hoyItems) if (!it.marca) pendientesVisita.add(claveFila(it));
      const estado = {};
      let tarjetas = [];
      try { tarjetas = tarjetasAparte(d, h, [...hoyItems, ...porVenir]); } catch (e) { console.error('Tarjetas:', e?.message); }
      const avisos = horasDeAviso(aj);
      const primeraHora = avisos[0];
      // Recién empezada: nada anotado ni pendiente; una sola invitación en vez de varios «no hay nada».
      const nuevo = !hoyItems.length && !vienen.length && !tarjetas.length && !todosLosMovimientos(d, h).length;
      const recordar = !nuevo && !!primeraHora && horaBogota() >= primeraHora && !racha.hoyRegistrado;
      const nadaHoy = boton('Hoy no gasté nada', { variante: 'secundario', chico: true, attrs: { 'data-accion': 'nada-hoy' } });
      const porRepartir = usaEquipo(d) ? seguro('repartir', () => ingresoPorRepartir(d, h)) || null : null; // sin equipo, basta el aviso al cobrar
      const mods = modulosEfectivos(aj, d);
      const rapidos = botonesGrandes(d);
      const perfil = perfilInicio({ explicitos: modulosEfectivos(aj, d), ajustes: aj, negocios: d.negocios });
      // Quien presta conserva su ruta de cobro a la vista; «Por pagar» y «Me deben» van en los planos.
      const conRuta = mods.has('prestamos');
      const deHoy = hoyItems.filter(seVeEnHoy), visibles = [...deHoy, ...proximos];
      const pagos = visibles.filter((it) => it.tipo === 'pago'), cobros = visibles.filter((it) => it.tipo === 'cobro');
      const simple = perfil === 'hogar' || perfil === 'negocio'; // casa, servicios y comisiones llevan además los accesos rápidos
      const cifras = !simple && nuevo && !patrimonio.tienes.total && !patrimonio.debes.total ? ''
        : seguro('boveda', () => boveda(perfil, { d, h, hoyItems, vienen, estado, pagos, cobros, tarjetas, patrimonio }));
      const botonesDeUso = rapidos.length ? html`<div class="in-vender${rapidos.length > 1 ? ' in-vender--2' : ''}">${rapidos.map(([t, modo], i) => boton(t, { variante: i ? 'secundario' : 'primario', bloque: true, attrs: { 'data-accion': 'rapida', 'data-modo': modo } }))}</div>` : '';
      // Recién llegada: lo primero es qué anotar, según lo que hace; los accesos salen con lo primero que anote.
      const primera = rapidos.map(([, modo]) => (modo === 'venta' ? 'tu primera venta' : 'tu primer trabajo')).join(' o ') || (conRuta ? 'tu primer préstamo' : 'lo que gastaste o ganaste hoy');
      const empieza = html`<section class="tarjeta in-cerrar" aria-label="Empieza aquí">
        <p><strong>Empieza aquí:</strong> anota ${primera}</p>
        ${rapidos.length ? botonesDeUso : conRuta ? boton('Nuevo préstamo', { bloque: true, attrs: { 'data-accion': 'atajo', 'data-clave': 'prestamo' } }) : boton('Anotar', { bloque: true, attrs: { 'data-accion': 'registrar' } })}</section>`;
      const listas = nuevo ? '' : html`
        ${conRuta ? seguro('hoy', () => seccionHoy(hoyItems.filter((it) => it.tipo === 'cobro'), h, 'prestamista')) : ''}
        ${seguro('hecho', () => seccionHecho(hoyItems, h, perfil, d))}`;

      montar(cont, html`
        <div class="in-cuerpo${conRuta || nuevo ? '' : ' in-cuerpo--sinruta'}">
          <div class="pila pila--grande in-lado">${nuevo ? html`${empieza}${cifras}` : simple ? html`${cifras}${botonesDeUso}${seguro('accesos', () => accesosRapidos(d))}${seguro('atajos', () => atajosSimples(d, h))}` : html`${botonesDeUso}${cifras}`}</div>
          <div class="pila pila--grande">
          ${guia === 'ofrecer' ? html`
            <div class="banner banner--info n-banner-guia" role="status">
              <span class="banner__texto"><strong>Novedad:</strong> Luka$ ahora sirve para cualquier negocio. Personalízala en 1 minuto.</span>
              <span class="hilera">${boton('Empezar', { variante: 'secundario', chico: true, attrs: { 'data-accion': 'guia' } })}${boton('No, gracias', { variante: 'texto', chico: true, attrs: { 'data-accion': 'guia-no' } })}</span>
            </div>` : ''}
          ${recordar ? html`
            <div class="banner banner--info n-banner-guia" role="status">
              <span class="banner__texto"><strong>¿Ya anotaste lo de hoy?</strong><br>Anota lo que gastaste y lo que te entró.</span>
              <span class="hilera in-banner-botones">${boton('Anotar', { variante: 'secundario', chico: true, attrs: { 'data-accion': 'registrar' } })}${nadaHoy}</span>
            </div>` : ''}
          ${porRepartir ? html`
            <section class="tarjeta in-cerrar" aria-label="Apartar para pagos y metas">
              <h2 class="seccion-titulo">Te entraron ${$p(porRepartir.valor)}</h2>
              ${porRepartir.texto || porRepartir.otros ? html`<p class="texto-2">${[porRepartir.texto, porRepartir.otros ? `${porRepartir.otros === 1 ? 'hay otro cobro' : `hay otros ${porRepartir.otros} cobros`} por apartar` : ''].filter(Boolean).join(' · ')}</p>` : ''}
              <div class="hilera in-banner-botones">${boton('Apartar para pagos y metas', { variante: 'secundario', attrs: { 'data-accion': 'repartir' } })}${boton('Ahora no', { variante: 'texto', attrs: { 'data-accion': 'repartir-no' } })}</div>
            </section>` : ''}
          ${seguro('rojas', () => lineasRojas(d))}
          ${listas}
          </div>
          ${verTodo}
        </div>`);

      guardarHistorial(d, h, patrimonio);
      desgloseLibre = estado.desglose || null; ponerSaldo = estado.poner || '';
      tituloLibre = estado.falta ? 'Cómo sale lo que te falta' : 'Cómo sale lo que puedes gastar';
      porRepartirId = porRepartir?.origen || null;
    }

    // Buscador de la ruta: oculta filas sin repintar (la búsqueda queda guardada y se aplica tras cada pintado).
    const aplicarBusqueda = () => {
      const q = sinTildes(busquedaRuta).trim();
      cont.querySelectorAll('.in-ruta[data-nombre]').forEach((f) => { f.hidden = !!q && !f.dataset.nombre.includes(q); });
    };
    aplicarBusqueda();
    const onBusca = (ev) => {
      if (!ev.target?.matches?.('[data-busca]')) return;
      busquedaRuta = ev.target.value || '';
      aplicarBusqueda();
    };
    cont.addEventListener('input', onBusca);

    const actualizarBarra = () => {
      const marcados = [...seleccion].map((k) => items.get(k)).filter(Boolean);
      const b = cont.querySelector('#in-varios-pagar');
      if (b) b.textContent = `Me pagaron (${marcados.length}) · ${formatoPesos(marcados.reduce((s, it) => s + (it.monto || 0), 0))}`;
    };
    const onCambio = (ev) => {
      const k = ev.target?.dataset?.sel;
      if (!k) return;
      if (ev.target.checked) seleccion.add(k); else seleccion.delete(k);
      actualizarBarra();
    };
    cont.addEventListener('change', onCambio);
    const onToggle = (ev) => { const k = ev.target?.dataset?.pliegue; if (k) abiertos[ev.target.open ? 'add' : 'delete'](k); };
    cont.addEventListener('toggle', onToggle, true);

    // Mantener presionado el botón de pago = «Otro valor» (pago parcial).
    let suprimirHasta = 0, timer = null, inicio = null;
    const cancelarLargo = () => { clearTimeout(timer); timer = null; };
    const onDown = (ev) => {
      const btn = ev.target?.closest?.('[data-largo]');
      if (!btn) return;
      inicio = { x: ev.clientX, y: ev.clientY };
      cancelarLargo();
      timer = setTimeout(async () => {
        timer = null; suprimirHasta = Date.now() + 800;
        const item = items.get(btn.dataset.item);
        if (item) { try { await (btn.closest('.in-ruta') ? cobrarEnRuta : ejecutar)(item, 'otro'); } catch (e) { console.error('Otro valor:', e?.message); toast('No se pudo abrir. Intenta de nuevo', { tipo: 'error' }); } }
      }, 500);
    };
    const onMove = (ev) => { if (timer && inicio && Math.hypot(ev.clientX - inicio.x, ev.clientY - inicio.y) > 10) cancelarLargo(); };
    const onMenu = (ev) => { if (ev.target?.closest?.('[data-largo]')) ev.preventDefault(); };
    cont.addEventListener('pointerdown', onDown);
    cont.addEventListener('pointermove', onMove);
    cont.addEventListener('pointerup', cancelarLargo);
    cont.addEventListener('pointercancel', cancelarLargo);
    cont.addEventListener('contextmenu', onMenu);

    const quitarClics = delegar(cont, 'click', '[data-accion]', async (ev, el) => {
      const accion = el.dataset.accion;
      if (accion === 'cambiar-atajos') { abrirCambiarAtajos(); return; }
      if (accion === 'atajo') {
        try { await accesos(store.datos()).get(el.dataset.clave)?.abrir(); }
        catch (e) { console.error('Acceso:', e?.message); toast('No se pudo abrir. Intenta de nuevo', { tipo: 'error' }); }
        return;
      }
      if (accion === 'cobrar-persona') { const p = restos.get(el.dataset.persona); if (p) await accionCobro(p)?.(); return; }
      if (accion === 'opciones') { const it = items.get(el.dataset.item); if (it) abrirOpciones(it, h); return; }
      if (accion === 'rapido') { // «+ Carrera» / «+ Gasolina»: Anotar ya con tipo y categoría; si falla, Anotar normal
        const m = await de('registrar');
        try { await m?.abrirRegistrar({ tipo: el.dataset.tipo, categoriaId: el.dataset.cat, ...(el.dataset.nota ? { nota: el.dataset.nota } : {}) }); }
        catch (e) { console.error('Atajo:', e?.message); try { await m?.abrirRegistrar(); } catch { /* ya se avisó */ } }
        return;
      }
      if (accion === 'orden-ruta') {
        if (el.dataset.orden === 'editar') { (await de('clientes'))?.abrirOrdenarRuta(); return; }
        localStorage.setItem('luka.ordenRuta', ['mia', 'atraso', 'nombre', 'barrio'].includes(el.dataset.orden) ? el.dataset.orden : 'atraso');
        repintar(); return;
      }
      if (accion === 'tope-hormiga') {
        abrirHoja({
          titulo: 'Tope de gastos hormiga',
          contenido: html`<form class="pila" novalidate>${campoDinero({ nombre: 'tope', etiqueta: '¿Cuánto quieres gastar como máximo en el mes?', valor: store.ajustes().topeHormiga || null, ayuda: 'Tinto, snacks, dulces… Luka$ te muestra cuánto llevas.' })}${boton('Guardar', { tipo: 'submit', bloque: true })}</form>`,
          alAbrir: (hoja, cerrar) => {
            const f = hoja.querySelector('form');
            f?.addEventListener('submit', async (e) => {
              e.preventDefault();
              const v = leerFormulario(f).tope;
              if (!Number.isInteger(v) || v <= 0) { errorCampo(f.elements.namedItem('tope'), 'Escribe un valor mayor que cero'); return; }
              try { await store.guardarAjustes({ topeHormiga: v }); cerrar(); toast('Tope guardado', { tipo: 'ok' }); repintar(); }
              catch { toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' }); }
            });
          },
        });
        return;
      }
      if (accion === 'plano') { // solo cambian las clases: así se ve cómo se corren los planos
        const id = el.closest('[data-plano]').dataset.plano;
        planoAbierto = planoAbierto === id ? null : id;
        cont.querySelectorAll('.bv-plano').forEach((x) => {
          const si = x.dataset.plano === planoAbierto;
          x.classList.toggle('bv-plano--frente', si);
          x.querySelector('.bv-cab').setAttribute('aria-expanded', String(si));
        });
        return;
      }
      if (accion === 'centro') {
        if (ponerSaldo) ir(...rutaDe(ponerSaldo)); else if (desgloseLibre) abrirHoja({ titulo: tituloLibre, ancho: 'ancho', contenido: desgloseLibre });
        return;
      }
      if (accion === 'abrir-mov') { (await de('cuentas'))?.abrirOrigen(el.dataset.col, el.dataset.ref); return; }
      if (accion === 'rapida') { await (await de('rapido'))?.abrirRapido({ modo: el.dataset.modo }); return; }
      if (accion === 'repartir') { if (porRepartirId) await (await de('repartir'))?.abrirRepartir({ origen: porRepartirId }); return; }
      if (accion === 'repartir-no') {
        if (porRepartirId) await store.guardarAjustes({ repartidos: [...(store.ajustes().repartidos || []), porRepartirId.id].slice(-60) });
        repintar(); return;
      }
      if (accion === 'nada-hoy') {
        el.disabled = true;
        try { await store.registrarActividad(); toast('Anotado: hoy no gastaste nada', { tipo: 'ok' }); repintar(); }
        catch (e) { console.error('Sin gastos:', e?.message); el.disabled = false; toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' }); }
        return;
      }
      if (accion === 'registrar') { (await de('registrar'))?.abrirRegistrar(); return; }
      if (accion === 'importar') { ir('importar'); return; }
      if (accion === 'guia') { ir('guia'); return; }
      if (accion === 'primera-cuenta') { (await de('cuentas'))?.abrirFormCuenta(); return; }
      if (accion === 'guia-no') {
        try { await store.guardarAjustes({ guia: 'descartada', modulos: todosLosModulos(store.datos()) }); } catch { toast('No se pudo guardar', { tipo: 'error' }); }
        return;
      }
      if (accion === 'varios-entrar') { modoVarios = true; seleccion.clear(); repintar(); return; }
      if (accion === 'varios-cancelar') { modoVarios = false; seleccion.clear(); repintar(); return; }
      if (accion === 'varios-pagar') {
        const ids = [...seleccion].map((k) => items.get(k)?.extra?.prestamoId).filter(Boolean);
        if (!ids.length || el.disabled) { if (!ids.length) toast('Marca a quién te pagó', { tipo: 'error' }); return; }
        el.disabled = true;
        try {
          const m = await import('./prestamo-acciones.js');
          await m.pagarVarios(ids);
          modoVarios = false; seleccion.clear();
        } catch (e) { console.error('Pagar varios:', e?.message); toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' }); }
        finally { el.disabled = false; repintar(); }
        return;
      }
      if (accion === 'hoy') {
        if (Date.now() < suprimirHasta) return; // el clic que sigue a un «mantener presionado»
        const item = items.get(el.dataset.item);
        if (!item || el.disabled || (el.dataset.hoy !== 'otro' && toqueRepetido(ev))) return;
        el.disabled = true; // evita doble toque mientras se guarda
        try {
          if (el.dataset.hoy === 'deshacer' && item.modulo === 'prestamos' && item.extra?.prestamoId && !item.extra.noPago) await deshacerUltimoCobro(item.extra.prestamoId);
          else await (el.closest('.in-ruta') ? cobrarEnRuta : ejecutar)(item, el.dataset.hoy);
        }
        catch (e) { console.error('Acción de Hoy:', e?.message); toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' }); }
        finally { el.disabled = false; }
      }
    });
    return () => {
      quitarClics(); quitarSync?.(); cancelarLargo();
      cont.removeEventListener('input', onBusca);
      cont.removeEventListener('toggle', onToggle, true);
      for (const [ev, f] of [['change', onCambio], ['pointerdown', onDown], ['pointermove', onMove], ['pointerup', cancelarLargo], ['pointercancel', cancelarLargo], ['contextmenu', onMenu]]) cont.removeEventListener(ev, f);
    };
  },
});
