// Luka$ — pantalla Reportes (pieza E): en qué se va la plata, ingresos vs gastos, qué negocio deja más y patrimonio.
import * as store from '../data/store.js';
import { html, montar, delegar, toast, icono, signo, listaVacia } from '../ui/ui.js';
import { registrarPantalla } from '../ui/router.js';
import { hoy, MESES_CORTOS, sumarMeses } from '../core/fechas.js';
import { PERIODOS, periodo, filtrar, balance, balancePorMes, gananciaNegocios, prestadoPorCobrar, recortarMesesVacios, filasExportar, csvMovimientos, otroNegocio } from '../core/reportes.js';
import { usaNegocios } from '../core/perfil.js';
import { descargarArchivo } from '../ui/recordatorios.js';
import { entradas, flujosCaja, patrimonioNeto } from '../core/capital.js';
import { formatoPesos } from '../core/dinero.js';
import { consejosBase } from '../core/consejos.js';
import { barrasHorizontales, barrasMeses, linea } from '../ui/graficas.js';
import { ayuda } from '../ui/ayuda.js';
import * as registro from '../modulos/registro.js';

// Filtros que se conservan mientras la app está abierta (la pantalla se repinta cuando llegan datos).
const filtro = { periodo: 'este-mes', negocioId: '' };
const escuchas = new WeakMap();

const MESES_LARGOS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const mesLargo = (aaaamm) => `${MESES_LARGOS[Number(aaaamm.slice(5, 7)) - 1]} ${aaaamm.slice(0, 4)}`;
const verbo = (n) => (n > 0 ? 'subieron' : n < 0 ? 'bajaron' : 'quedaron igual');
// Si una sección falla, las demás se pintan.
const seguro = (nombre, f) => { try { return f(); } catch (e) { console.error(`Reportes · ${nombre}:`, e?.message); return ''; } };

const etiquetaMes = (aaaamm) => `${MESES_CORTOS[Number(aaaamm.slice(5, 7)) - 1]}${aaaamm.slice(2, 4) !== hoy().slice(2, 4) ? ` ${aaaamm.slice(2, 4)}` : ''}`;

function filasCategorias(lista, categorias) {
  const nombre = new Map(categorias.map((c) => [c.id, c]));
  const juntas = new Map(); // las categorías borradas se suman en «Otros»
  for (const f of lista) { const id = nombre.has(f.categoriaId) ? f.categoriaId : 'cat-otros-gasto'; juntas.set(id, (juntas.get(id) || 0) + f.valor); }
  const todas = [...juntas].sort((a, b) => b[1] - a[1]).map(([id, valor]) => ({ etiqueta: nombre.get(id)?.nombre || 'Otros', valor }));
  if (todas.length <= 8) return todas;
  const resto = todas.slice(7).reduce((s, f) => s + f.valor, 0);
  return [...todas.slice(0, 7), { etiqueta: 'Otros', valor: resto }];
}

const lineas = (filas) => filas.filter(([, v]) => v > 0).map(([t, v]) => html`<div class="di-linea"><span class="texto-2">${t}</span><strong>${formatoPesos(v)}</strong></div>`);

function alertas(datos, hoyF, activos) {
  const desde = sumarMeses(`${hoyF.slice(0, 7)}-01`, -1);
  const trans = registro.transacciones(datos, desde, hoyF);
  let extra = [];
  try { extra = registro.consejosModulos(datos, hoyF); } catch (e) { console.error('consejosModulos', e?.message); }
  return [...consejosBase(datos, hoyF, { transacciones: trans, activos }), ...extra].sort((a, b) => (b.prioridad || 1) - (a.prioridad || 1));
}

// Los consejos traen un emoji desde core y los módulos: aquí se muestra como icono de línea.
const ICONO_CONSEJO = { '📈': 'crecimiento', '🐜': 'hormiga', '🤑': 'comision', '💼': 'maletin' };
export function tarjetaConsejo(c, { clase = '' } = {}) {
  const cuerpo = html`<span class="di-consejo__emoji" aria-hidden="true">${icono(ICONO_CONSEJO[c.emoji] || 'alerta')}</span><span class="di-consejo__texto">${c.texto}</span>`;
  return c.ruta
    ? html`<a class="di-consejo di-consejo--${c.tono} ${clase}" href="#/${c.ruta}">${cuerpo}<span class="di-consejo__ir" aria-hidden="true">›</span></a>`
    : html`<div class="di-consejo di-consejo--${c.tono} ${clase}">${cuerpo}</div>`;
}

const SALIDAS = [['gastos', 'En gastos'], ['mercancia', 'Compras de mercancía'], ['prestaste', 'Préstamos que entregaste'], ['tarjetas', 'Pagos de tarjeta'], ['deudas', 'Pagos de deudas'], ['equipo', 'Pagos a tu equipo o socios'], ['otros', 'Otros']];

// Si las cuentas bajaron y parte fue plata prestada, se explica de qué se compone «Salió» (X3: sin restas, suma lo mismo).
// `prestadoPorCobrar` = lo que aún deben de eso (X51); si no viene, todo. Mientras lo deban, la baja no se pinta en rojo.
const prestoMucho = (bal) => bal.cambio < 0 && bal.salioPor.prestaste > 0;
const aunDeben = (bal) => bal.prestadoPorCobrar ?? bal.salioPor.prestaste;
export function explicarBaja(bal) {
  if (!prestoMucho(bal)) return '';
  const s = bal.salioPor, deben = aunDeben(bal);
  const partes = [`Prestaste ${formatoPesos(s.prestaste)}`, `gastaste ${formatoPesos(s.gastos)}`,
    ...[[s.deudas, 'pagaste', 'de deudas'], [s.tarjetas, 'pagaste', 'de tarjetas'], [s.mercancia, 'compraste', 'de mercancía'], [s.equipo, 'pagaste', 'a tu equipo o socios'], [s.otros, 'salieron', 'por otros motivos']]
      .filter(([v]) => v > 0).map(([v, verboP, de]) => `${verboP} ${formatoPesos(v)} ${de}`)];
  const texto = `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}.`;
  const tuyo = deben >= s.prestaste ? ' Lo prestado sigue siendo tuyo: te lo deben.' : deben > 0 ? ` De lo prestado aún te deben ${formatoPesos(deben)}: eso sigue siendo tuyo.` : '';
  return html`<p class="texto-3 di-nota">${texto}${tuyo}</p>`;
}

// «Tu plata este mes»: Entró, Salió con sus líneas y cuánto cambiaron tus cuentas. También la usa el Resumen semanal.
export function bloquePlata(bal, { desdeEntro = [] } = {}) {
  const sP = bal.salioPor;
  return html`
    <div class="di-plata">
      <div class="di-linea di-linea--grande"><span class="hilera">${signo(true)} Entró ${ayuda('entro')}</span><strong style="color:var(--entra)">${formatoPesos(bal.entroTodo)}</strong></div>
      ${desdeEntro.some(([, v]) => v > 0) ? html`<details class="di-plegable" open><summary>De dónde entró</summary>${lineas(desdeEntro)}</details>` : ''}
      <div class="di-linea di-linea--grande"><span class="hilera">${signo(false)} Salió ${ayuda('salio')}</span><strong style="color:var(--debe)">${formatoPesos(bal.salioTodo)}</strong></div>
      <div class="di-sublineas">${lineas(SALIDAS.map(([k, t]) => [t, sP[k]]))}</div>
      ${explicarBaja(bal)}
      <div class="di-neto"><span class="texto-2">${bal.cambio > 0 ? 'Tus cuentas subieron' : bal.cambio < 0 ? 'Tus cuentas bajaron' : 'Tus cuentas quedaron igual'} ${ayuda('cuentas-cambio')}</span>${bal.cambio === 0 ? '' : html`<span class="di-cambio ${bal.cambio > 0 ? 'di-cambio--sube' : prestoMucho(bal) && aunDeben(bal) > 0 ? '' : 'di-cambio--baja'}">${formatoPesos(Math.abs(bal.cambio))}</span>`}</div>
    </div>`;
}

export const hayNegocio = (filas) => (filas || []).some((g) => g.negocioId !== 'neg-personal');

// «Ganancia por negocio»: una línea de cuentas por negocio. Sin filas, no hay nada.
export function bloqueGanancia(filas) {
  return (filas || []).map((g) => {
    const suelto = g.sueltoSinCosto || 0;
    const noSe = suelto > 0 && g.teDejo <= 0; // con ventas sin costo no se puede decir que perdió
    const pierde = g.teDejo < 0 && !noSe;
    const soloIntereses = g.vendiste === 0 && (g.intereses > 0 || g.noPagaron > 0); // prestamista: no hubo ventas, solo intereses; sin «Trabajaste por $0» ni un 100 % sin sentido
    return html`<section class="tarjeta pila pila--chica di-ganancia" aria-label="Ganancia de ${g.nombre}">
      <h3 class="tarjeta__titulo">${g.nombre}</h3>
      ${soloIntereses ? '' : g.servicios > 0 && g.productos > 0
        ? lineas([['Servicios', g.servicios], ['Productos', g.productos], ['Otras ventas', g.vendiste - g.servicios - g.productos]])
        : html`<div class="di-linea"><span>${g.conVentas ? 'Vendiste' : 'Trabajaste por'}</span><strong>${formatoPesos(g.vendiste)}</strong></div>`}
      ${g.fiadoSinCosto > 0 ? html`<p class="texto-2 di-nota di-gris">Además fiaste ${formatoPesos(g.fiadoSinCosto)} sin anotar el costo: no se cuenta en la ganancia</p>` : ''}
      ${[['Intereses cobrados', g.intereses - (g.mora || 0)], ['Mora cobrada', g.mora || 0]].filter(([, v]) => v > 0).map(([t, v], i) => html`<div class="di-linea"><span class="${soloIntereses ? '' : 'texto-2'}">${soloIntereses && !i ? t : `+ ${t}`}</span><strong>${formatoPesos(v)}</strong></div>`)}
      ${lineas([['− Costo de lo vendido', g.costo - g.perdido], ['− Mercancía perdida', g.perdido]])}
      ${g.negocioId === 'neg-personal' ? '' : html`<div class="di-linea"><span class="texto-2">− Gastos del negocio</span><strong>${formatoPesos(g.gastos)}</strong></div>`}
      ${lineas([['− La parte de tu equipo o socios', g.equipo], ['− Comprado con tarjeta (se paga después)', g.conTarjeta], ['− Prestado que no te pagaron', g.noPagaron]])}
      ${suelto > 0 ? html`<p class="texto-2 di-nota di-gris">${noSe ? `No sabemos cuánto ganaste: hay ${formatoPesos(suelto)} en ventas sin costo anotado` : `Sin contar ${formatoPesos(suelto)} sin costo anotado`}</p>` : ''}
      ${noSe ? '' : html`<div class="di-linea di-linea--total ${pierde ? 'di-cambio--baja' : 'di-cambio--sube'}"><span>${pierde ? '= Perdiste' : g.sinCobrar > 0 ? '= Te deja cuando te paguen' : '= Te dejó'}</span><strong>${formatoPesos(Math.abs(g.teDejo))}${g.porcentaje === null || soloIntereses ? '' : ` (${g.porcentaje} %)`}</strong></div>`}
      ${g.sinCobrar > 0 && !pierde ? html`<div class="di-linea"><span class="texto-2">Ya te pagaron</span><strong>${formatoPesos(Math.max(0, g.vendiste + g.intereses - g.sinCobrar - g.ventaNoPagada))}</strong></div>` : ''}
      ${g.sinCobrar > 0 ? html`<p class="texto-2 di-nota di-gris">Todavía te deben: ${formatoPesos(g.sinCobrar)}</p>` : ''}
    </section>`;
  });
}

function pintarReportes(cont) {
  const d = store.datos();
  const hoyF = hoy();
  const per = periodo(filtro.periodo, hoyF);
  const activos = registro.activos(d);

  // Para la gráfica por mes de un solo mes se muestran los últimos 6 meses.
  const largo = filtro.periodo === 'este-mes' || filtro.periodo === 'mes-pasado';
  const desdeMes = largo ? sumarMeses(`${per.hasta.slice(0, 7)}-01`, -5) : per.desde;
  const todas = registro.transacciones(d, desdeMes < per.desde ? desdeMes : per.desde, per.hasta);

  const negocios = d.negocios.filter((n) => !n.deleted);
  // Una sección prendida sin su negocio, o un negocio borrado: su plata también se puede ver aparte. Así los negocios suman el total.
  for (const { negocioId: id } of [...entradas(d), ...todas]) if (id && !negocios.some((n) => n.id === id)) negocios.push({ id, nombre: otroNegocio(id) });
  let conNegocios = true;
  try { conNegocios = !!usaNegocios(d); } catch (e) { console.error('usaNegocios', e?.message); }
  if (!conNegocios || (filtro.negocioId && !negocios.some((n) => n.id === filtro.negocioId))) filtro.negocioId = '';
  const delNegocio = filtrar(todas, { desde: '0000-01-01', hasta: per.hasta, negocioId: filtro.negocioId || null });
  const enPeriodo = filtrar(delNegocio, { desde: per.desde, hasta: per.hasta });
  const flujosTodos = flujosCaja(d, desdeMes < per.desde ? desdeMes : per.desde, per.hasta)
    .filter((f) => !filtro.negocioId || f.negocioId === filtro.negocioId);
  const flujosPer = flujosTodos.filter((f) => f.fecha >= per.desde);
  const bal = { ...balance({ flujos: flujosPer, transacciones: enPeriodo }), prestadoPorCobrar: prestadoPorCobrar({ datos: d, desde: per.desde, hasta: per.hasta, hoy: hoyF, negocioId: filtro.negocioId || null }) };
  const eP = bal.entroPor;

  const secPlata = () => {
    const ingresosCat = bal.ingresosPorCategoria.map((f) => {
      const c = (d.categorias || []).find((x) => x.id === f.categoriaId);
      return [c ? c.nombre : 'Otros ingresos', f.valor];
    });
    const sobranteIng = eP.ingresos - bal.ingresosPorCategoria.reduce((s, f) => s + f.valor, 0);
    if (sobranteIng > 0) ingresosCat.push(['Otros ingresos', sobranteIng]);
    const desdeEntro = [...ingresosCat, ['Cobros de préstamos y ventas a crédito', eP.cobros], ['Ventas de contado', eP.ventas], ['Servicios cobrados', eP.servicios], ['Comisiones', eP.comisiones], ['Otros', eP.otros], ['Te prestaron', eP.teprestaron]];
    return html`<section class="tarjeta pila pila--chica" aria-label="Tu plata">
      <h3 class="tarjeta__titulo">${filtro.periodo === 'este-mes' ? 'Tu plata este mes' : `Tu plata · ${per.etiqueta}`}</h3>
      ${bloquePlata(bal, { desdeEntro })}
    </section>
    ${bal.comprasTarjeta > 0 ? html`<section class="tarjeta pila pila--chica"><h3 class="tarjeta__titulo">Gastos con tarjeta (se pagan después) ${ayuda('compras-tarjeta')}</h3>
      <div class="di-linea"><span class="texto-2">Total del periodo</span><strong>${formatoPesos(bal.comprasTarjeta)}</strong></div>
      <p class="texto-3 di-nota">Todavía no salen de tus cuentas: salen cuando pagas la tarjeta.</p>
    </section>` : ''}`;
  };
  let ganancia = [];
  try { ganancia = gananciaNegocios({ datos: d, transacciones: todas, desde: per.desde, hasta: per.hasta, hoy: hoyF, negocioId: filtro.negocioId || null }); } catch (e) { console.error('Reportes · ganancia:', e?.message); }
  const primeroGanancia = hayNegocio(ganancia); // «¿gané?» va antes que la plata de las cuentas
  const secAlertas = () => {
    const avisos = alertas(d, hoyF, activos);
    return avisos.length ? html`<section class="pila pila--chica" aria-label="Alertas">
      <div class="seccion-titulo">Alertas y consejos</div>
      ${avisos.map((c) => tarjetaConsejo(c))}
    </section>` : '';
  };
  const secCategorias = () => {
    const gastosHormiga = enPeriodo.some((t) => t.tipo === 'gasto' && t.origen !== 'equipo' && t.valor <= 15000);
    const intereses = bal.gastosPor.interesesDeudas + bal.gastosPor.cargosTarjeta;
    const filas = filasCategorias(bal.porCategoria.gasto, d.categorias);
    // Vacía solo sale cuando no hay ningún dato: es el aviso de «aún no hay nada».
    if (!filas.length && !intereses && (delNegocio.length || flujosTodos.length)) return '';
    return html`<section class="tarjeta">
      <h3 class="tarjeta__titulo">¿En qué se va la plata? ${gastosHormiga ? ayuda('gasto-hormiga') : ''}</h3>
      ${filas.length || !intereses ? barrasHorizontales(filas) : ''}
      ${bal.comprasTarjeta > 0 ? html`<p class="texto-3 di-nota">Incluye ${formatoPesos(bal.comprasTarjeta)} que compraste con tarjeta, aunque se pague después.</p>` : ''}
      ${intereses > 0 ? html`<div class="di-linea"><span class="texto-2">Aparte, en intereses y cuota de manejo</span><strong>${formatoPesos(intereses)}</strong></div>` : ''}
    </section>`;
  };
  const secMeses = () => {
    const meses = recortarMesesVacios(balancePorMes({ flujos: flujosTodos, transacciones: delNegocio, desde: desdeMes, hasta: per.hasta })
      .map((m) => ({ clave: m.mes, nombre: etiquetaMes(m.mes), largo: mesLargo(m.mes), entro: m.entro, salio: m.salio })));
    if (meses.filter((m) => m.entro || m.salio).length < 2) return '';
    return html`<section class="tarjeta">
      <h3 class="tarjeta__titulo">Entró y salió por mes</h3>
      ${barrasMeses(meses)}
      <p class="gr-detalle" data-gr-detalle aria-live="polite">Toca un mes para ver el detalle.</p>
    </section>`;
  };
  // Lo que tengo menos lo que debo: en texto, sin rojo grande aunque el resultado sea negativo.
  const secMiPatrimonio = () => {
    const p = patrimonioNeto(d, hoyF, registro.aportesPatrimonio(d, hoyF));
    const sub = (l) => l.map((x) => html`<div class="di-linea"><span class="texto-3">${x.texto}</span><span class="texto-3">${formatoPesos(x.valor)}</span></div>`);
    return html`<section class="tarjeta pila pila--chica" aria-label="Lo que tengo y lo que debo">
      <h3 class="tarjeta__titulo">Lo que tengo y lo que debo ${ayuda('patrimonio')}</h3>
      <div class="di-linea"><span>Lo que tengo</span><strong>${formatoPesos(p.tienes.total)}</strong></div>
      <div class="di-sublineas">${sub(p.tienes.lineas)}</div>
      <div class="di-linea"><span>Lo que debo</span><strong>${formatoPesos(p.debes.total)}</strong></div>
      ${p.debes.lineas.length ? html`<div class="di-sublineas">${sub(p.debes.lineas)}</div>` : ''}
      ${p.neto < 0
        ? html`<p class="texto-2">Por ahora tus deudas son mayores que tu plata por ${formatoPesos(-p.neto)}. Vamos paso a paso.</p>`
        : html`<div class="di-linea di-linea--total"><span>= Te queda</span><strong>${formatoPesos(p.neto)}</strong></div>`}
    </section>`;
  };
  const secPatrimonio = () => {
    // El mes en curso es el patrimonio de hoy (la misma cifra de Inicio); los pasados, la foto guardada.
    const mesHoy = hoyF.slice(0, 7);
    let vivo = null;
    try { vivo = patrimonioNeto(d, hoyF, registro.aportesPatrimonio(d, hoyF)).neto; } catch (e) { console.error('Patrimonio vivo:', e?.message); }
    const pasados = (d.historial || []).filter((h) => !h.deleted && h.id !== mesHoy).sort((a, b) => (a.id < b.id ? -1 : 1)).slice(vivo === null ? -12 : -11);
    const hist = pasados.map((h) => ({ etiqueta: etiquetaMes(h.id), valor: h.patrimonio }));
    if (vivo !== null) hist.push({ etiqueta: etiquetaMes(mesHoy), valor: vivo });
    if (hist.length < 2) return '';
    return html`<section class="tarjeta">
      <h3 class="tarjeta__titulo">Cuánto tengo mes a mes ${ayuda('patrimonio')}</h3>
      ${linea(hist)}
      <p class="texto-3 di-nota">El mes en curso es lo que tienes hoy menos lo que debes; los meses pasados, lo que se guardó ese mes.</p>
      ${pasados[0]?.id < '2026-12' && (d.deudas || []).some((x) => !x.deleted && x.estado !== 'cerrada' && x.tasaMensual !== 0) ? html`<p class="texto-3 di-nota">En diciembre de 2026 puede verse un salto: desde ese mes las deudas se cuentan sin los intereses que todavía no debes.</p>` : ''}
    </section>`;
  };

  // Sin ningún dato: una sola pantalla vacía, no un resumen en ceros.
  const hoyTiene = patrimonioNeto(d, hoyF, registro.aportesPatrimonio(d, hoyF));
  if (!hoyTiene.tienes.total && !hoyTiene.debes.total && !flujosCaja(d, '0000-01-01', hoyF).length && !registro.transacciones(d, '0000-01-01', hoyF).length) {
    montar(cont, html`<div class="tarjeta">${listaVacia({ icono: 'reportes', titulo: 'Aún no hay nada que mostrar', texto: 'Anota tu primer gasto o ingreso y aquí verás en qué se va la plata.', accion: { texto: 'Anotar', attrs: { 'data-anotar': true } } })}</div>`);
    return;
  }

  montar(cont, html`
    <div class="pila di-reportes">
      <div class="chips" role="group" aria-label="Periodo">
        ${PERIODOS.filter((p) => p.clave !== 'anio-pasado' || entradas(d).some((e) => e.fecha < `${hoyF.slice(0, 4)}-01-01`)).map((p) => html`<button type="button" class="chip ${p.clave === filtro.periodo ? 'chip--activo' : ''}" data-periodo="${p.clave}" aria-pressed="${p.clave === filtro.periodo ? 'true' : 'false'}">${p.texto}</button>`)}
      </div>
      ${conNegocios ? html`<label class="campo di-negocio">
        <span class="campo__etiqueta">Negocio ${ayuda('negocio')}</span>
        <select class="campo__control" data-negocio aria-label="Filtrar por negocio">
          <option value="">Todos los negocios</option>
          ${negocios.map((n) => html`<option value="${n.id}" ${n.id === filtro.negocioId ? 'selected' : ''}>${n.nombre}</option>`)}
        </select>
      </label>` : ''}
      ${primeroGanancia ? seguro('ganancia', () => bloqueGanancia(ganancia)) : ''}
      ${seguro('plata', secPlata)}
      ${primeroGanancia ? '' : seguro('ganancia', () => bloqueGanancia(ganancia))}
      ${seguro('alertas', secAlertas)}
      ${seguro('categorias', secCategorias)}
      ${seguro('meses', secMeses)}
      ${seguro('mi-patrimonio', secMiPatrimonio)}
      ${seguro('patrimonio', secPatrimonio)}
      <button type="button" class="btn btn--secundario btn--bloque" data-exportar>Pasar a Excel</button>
    </div>`);
}

function exportar() {
  try {
    const per = periodo(filtro.periodo, hoy());
    const filas = filasExportar({ datos: store.datos(), desde: per.desde, hasta: per.hasta, negocioId: filtro.negocioId || null });
    if (!filas.length) { toast('No hay movimientos en este periodo'); return; }
    const mes = filtro.periodo === 'este-mes' || filtro.periodo === 'mes-pasado';
    descargarArchivo(`luka-movimientos-${mes ? per.desde.slice(0, 7) : `${per.desde}-a-${per.hasta}`}.csv`, csvMovimientos(filas), 'text/csv;charset=utf-8');
    toast('Listo: ábrelo con Excel o Google Sheets', { tipo: 'ok' });
  } catch (e) { console.error('Exportar:', e?.message); toast('No se pudo crear el archivo. Intenta de nuevo', { tipo: 'error' }); }
}

function mostrarDetalleMes(cont, el) {
  const caja = cont.querySelector('[data-gr-detalle]');
  if (!caja) return;
  const e = Number(el.dataset.entro) || 0, sl = Number(el.dataset.salio) || 0;
  caja.textContent = `${mesLargo(el.dataset.grMes)}: entró ${formatoPesos(e)} · salió ${formatoPesos(sl)} · tus cuentas ${verbo(e - sl)}${e === sl ? '' : ` ${formatoPesos(Math.abs(e - sl))}`}`;
}

registrarPantalla('reportes', {
  titulo: 'Reportes',
  pestaña: 'reportes',
  atras: 'ajustes',
  render: async (cont) => {
    escuchas.get(cont)?.();
    try { pintarReportes(cont); } catch (e) { console.error('Reportes:', e?.message); montar(cont, html`<div class="tarjeta"><p class="texto-2 centro">No pudimos armar los reportes. Tus datos están a salvo.</p></div>`); }
    const q = [
      delegar(cont, 'click', '[data-periodo]', (ev, el) => { filtro.periodo = el.dataset.periodo; pintarReportes(cont); }),
      delegar(cont, 'change', '[data-negocio]', (ev, el) => { filtro.negocioId = el.value; pintarReportes(cont); }),
      delegar(cont, 'click', '[data-gr-mes]', (ev, el) => mostrarDetalleMes(cont, el)),
      delegar(cont, 'keydown', '[data-gr-mes]', (ev, el) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); mostrarDetalleMes(cont, el); } }),
      delegar(cont, 'click', '[data-exportar]', exportar),
      delegar(cont, 'click', '[data-anotar]', () => import('./registrar.js').then((m) => m.abrirRegistrar()).catch((e) => console.error('Anotar:', e?.message))),
    ];
    escuchas.set(cont, () => q.forEach((x) => x()));
    return () => { escuchas.get(cont)?.(); escuchas.delete(cont); };
  },
});
