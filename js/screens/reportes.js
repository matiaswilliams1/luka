// Luka$ — pantalla Reportes (pieza E): en qué se va la plata, ingresos vs gastos, qué negocio deja más y patrimonio.
import * as store from '../data/store.js';
import { html, montar, delegar, cifra } from '../ui/ui.js';
import { registrarPantalla } from '../ui/router.js';
import { hoy, MESES_CORTOS, sumarMeses } from '../core/fechas.js';
import { PERIODOS, periodo, filtrar, porNegocio, balance, balancePorMes } from '../core/reportes.js';
import { flujosCaja, patrimonioNeto } from '../core/capital.js';
import { formatoPesos } from '../core/dinero.js';
import { consejosBase } from '../core/consejos.js';
import { barrasHorizontales, barrasPareadas, linea } from '../ui/graficas.js';
import { ayuda } from '../ui/ayuda.js';
import * as registro from '../modulos/registro.js';

// Filtros que se conservan mientras la app está abierta (la pantalla se repinta cuando llegan datos).
const filtro = { periodo: 'este-mes', negocioId: '' };
const escuchas = new WeakMap();

const etiquetaMes = (aaaamm) => `${MESES_CORTOS[Number(aaaamm.slice(5, 7)) - 1]}${aaaamm.slice(2, 4) !== hoy().slice(2, 4) ? ` ${aaaamm.slice(2, 4)}` : ''}`;

function filasCategorias(lista, categorias) {
  const nombre = new Map(categorias.map((c) => [c.id, c]));
  const todas = lista.map((f) => {
    const c = nombre.get(f.categoriaId);
    return { etiqueta: c ? c.nombre : 'Otros', emoji: c ? c.emoji : '📦', valor: f.valor };
  });
  if (todas.length <= 8) return todas;
  const resto = todas.slice(7).reduce((s, f) => s + f.valor, 0);
  return [...todas.slice(0, 7), { etiqueta: 'Otros', emoji: '📦', valor: resto }];
}

const lineas = (filas) => filas.filter(([, v]) => v > 0).map(([t, v]) => html`<div class="di-linea"><span class="texto-2">${t}</span><strong>${formatoPesos(v)}</strong></div>`);

function alertas(datos, hoyF, activos) {
  const desde = sumarMeses(`${hoyF.slice(0, 7)}-01`, -1);
  const trans = registro.transacciones(datos, desde, hoyF);
  let extra = [];
  try { extra = registro.consejosModulos(datos, hoyF); } catch (e) { console.error('consejosModulos', e?.message); }
  return [...consejosBase(datos, hoyF, { transacciones: trans, activos }), ...extra].sort((a, b) => (b.prioridad || 1) - (a.prioridad || 1));
}

export function tarjetaConsejo(c, { clase = '' } = {}) {
  const cuerpo = html`<span class="di-consejo__emoji" aria-hidden="true">${c.emoji}</span><span class="di-consejo__texto">${c.texto}</span>`;
  return c.ruta
    ? html`<a class="di-consejo di-consejo--${c.tono} ${clase}" href="#/${c.ruta}">${cuerpo}<span class="di-consejo__ir" aria-hidden="true">›</span></a>`
    : html`<div class="di-consejo di-consejo--${c.tono} ${clase}">${cuerpo}</div>`;
}

function pintarReportes(cont) {
  const d = store.datos();
  const hoyF = hoy();
  const per = periodo(filtro.periodo, hoyF);
  const activos = registro.activos(d);
  const negocios = d.negocios.filter((n) => !n.deleted);
  if (filtro.negocioId && !negocios.some((n) => n.id === filtro.negocioId)) filtro.negocioId = '';

  // Para la gráfica por mes de un solo mes se muestran los últimos 6 meses.
  const largo = filtro.periodo === 'este-mes' || filtro.periodo === 'mes-pasado';
  const desdeMes = largo ? sumarMeses(`${per.hasta.slice(0, 7)}-01`, -5) : per.desde;
  const todas = registro.transacciones(d, desdeMes < per.desde ? desdeMes : per.desde, per.hasta);
  const delNegocio = filtrar(todas, { desde: '0000-01-01', hasta: per.hasta, negocioId: filtro.negocioId || null });
  const enPeriodo = filtrar(delNegocio, { desde: per.desde, hasta: per.hasta });
  const flujosTodos = flujosCaja(d, desdeMes < per.desde ? desdeMes : per.desde, per.hasta)
    .filter((f) => !filtro.negocioId || f.negocioId === filtro.negocioId);
  const flujosPer = flujosTodos.filter((f) => f.fecha >= per.desde);
  const bal = balance({ flujos: flujosPer, transacciones: enPeriodo });
  const gP = bal.gastosPor, eP = bal.entroPor, oM = bal.otros;
  const nombreNegocio = new Map(negocios.map((n) => [n.id, n.nombre]));

  const filasNeg = porNegocio(filtrar(todas, { desde: per.desde, hasta: per.hasta }).filter((t) => t.origen !== 'comprasTarjeta'))
    .map((f) => ({ etiqueta: nombreNegocio.get(f.negocioId) || 'Sin negocio', valor: f.neto }));
  const meses = balancePorMes({ flujos: flujosTodos, transacciones: delNegocio, desde: desdeMes, hasta: per.hasta }).map((m) => ({ etiqueta: etiquetaMes(m.mes), a: m.entro, b: m.salio }));
  // El mes en curso es el patrimonio de hoy (la misma cifra de Inicio); los pasados, la foto guardada.
  const mesHoy = hoyF.slice(0, 7);
  let vivo = null;
  try { vivo = patrimonioNeto(d, hoyF, registro.aportesPatrimonio(d, hoyF)).neto; } catch (e) { console.error('Patrimonio vivo:', e?.message); }
  const hist = (d.historial || []).filter((h) => !h.deleted && h.id !== mesHoy).sort((a, b) => (a.id < b.id ? -1 : 1)).slice(vivo === null ? -12 : -11)
    .map((h) => ({ etiqueta: etiquetaMes(h.id), valor: h.patrimonio }));
  if (vivo !== null) hist.push({ etiqueta: etiquetaMes(mesHoy), valor: vivo });
  const ingresosCat = bal.ingresosPorCategoria.map((f) => {
    const c = (d.categorias || []).find((x) => x.id === f.categoriaId);
    return [c ? `${c.emoji} ${c.nombre}` : 'Otros ingresos', f.valor];
  });
  const sobranteIng = eP.ingresos - bal.ingresosPorCategoria.reduce((s, f) => s + f.valor, 0);
  if (sobranteIng > 0) ingresosCat.push(['Otros ingresos', sobranteIng]);
  const avisos = alertas(d, hoyF, activos);
  const gastosHormiga = enPeriodo.some((t) => t.tipo === 'gasto' && t.valor <= 15000);

  montar(cont, html`
    <div class="pantalla pila di-reportes">
      <div class="chips" role="group" aria-label="Periodo">
        ${PERIODOS.map((p) => html`<button type="button" class="chip ${p.clave === filtro.periodo ? 'chip--activo' : ''}" data-periodo="${p.clave}" aria-pressed="${p.clave === filtro.periodo ? 'true' : 'false'}">${p.texto}</button>`)}
      </div>
      <label class="campo di-negocio">
        <span class="campo__etiqueta">Negocio ${ayuda('negocio')}</span>
        <select class="campo__control" data-negocio aria-label="Filtrar por negocio">
          <option value="">Todos los negocios</option>
          ${negocios.map((n) => html`<option value="${n.id}" ${n.id === filtro.negocioId ? 'selected' : ''}>${n.nombre}</option>`)}
        </select>
      </label>

      <section class="tarjeta di-totales" aria-label="Totales de ${per.etiqueta}">
        <div class="seccion-titulo">${per.etiqueta}</div>
        <div class="rejilla-2">
          <div><div class="texto-2">Entró ${ayuda('entro')}</div>${cifra(bal.entro, { tam: 'm' })}</div>
          <div><div class="texto-2">Salió ${ayuda('salio')}</div>${cifra(bal.salio, { tam: 'm' })}</div>
        </div>
        <div class="di-neto"><span class="texto-2">Te quedó ${ayuda('te-quedo')}</span>${cifra(bal.quedo, { tam: 'l', signo: true })}</div>
      </section>

      ${bal.entro > 0 ? html`<section class="tarjeta pila pila--chica"><h3 class="tarjeta__titulo">De dónde entró</h3>
        ${lineas([...ingresosCat, ['Cobros de préstamos y ventas a crédito', eP.cobros], ['Ventas de contado', eP.ventas], ['Servicios cobrados', eP.servicios], ['Comisiones', eP.comisiones], ['Otros', eP.otros]])}
      </section>` : ''}

      ${bal.salio > 0 ? html`<section class="tarjeta pila pila--chica"><h3 class="tarjeta__titulo">En qué se fue</h3>
        ${lineas([['Gastos', gP.gastos], ['Intereses de deudas (reparto aproximado)', gP.interesesDeudas], ['Intereses y cuota de manejo de tarjetas', gP.cargosTarjeta]])}
      </section>` : ''}

      ${bal.comprasTarjeta > 0 ? html`<section class="tarjeta pila pila--chica"><h3 class="tarjeta__titulo">Compras con tarjeta (se pagan después) ${ayuda('compras-tarjeta')}</h3>
        <div class="di-linea"><span class="texto-2">Total del periodo</span><strong>${formatoPesos(bal.comprasTarjeta)}</strong></div>
        <p class="texto-3 di-nota">Todavía no salen de tus cuentas: salen cuando pagas la tarjeta.</p>
      </section>` : ''}

      ${Object.values(oM).some((v) => v > 0) ? html`<section class="tarjeta pila pila--chica"><h3 class="tarjeta__titulo">Otros movimientos de plata ${ayuda('otros-movimientos')}</h3>
        ${lineas([['Prestaste', oM.prestaste], ['Abonaste a deudas', oM.abonosDeudas], ['Pagaste tarjetas', oM.pagosTarjeta], ['Compraste mercancía', oM.mercancia], ['Te prestaron', oM.teprestaron]])}
      </section>` : ''}

      ${avisos.length ? html`<section class="pila pila--chica" aria-label="Alertas">
        <div class="seccion-titulo">Alertas y consejos</div>
        ${avisos.map((c) => tarjetaConsejo(c))}
      </section>` : ''}

      <section class="tarjeta">
        <h3 class="tarjeta__titulo">¿En qué se va la plata? ${gastosHormiga ? ayuda('gasto-hormiga') : ''}</h3>
        ${barrasHorizontales(filasCategorias(bal.porCategoria.gasto, d.categorias))}
      </section>

      <section class="tarjeta">
        <h3 class="tarjeta__titulo">Entró y salió por mes</h3>
        ${barrasPareadas(meses, { nombres: ['Entró', 'Salió'] })}
      </section>

      <section class="tarjeta">
        <h3 class="tarjeta__titulo">Tus negocios: lo ganado ${ayuda('ganado-negocios')}</h3>
        ${barrasHorizontales(filasNeg)}
        <p class="texto-3 di-nota">Cuenta lo que vendiste o cobraste por servicios aunque no te hayan pagado todavía. Lo que de verdad llegó a tus cuentas está arriba, en «Entró».</p>
      </section>

      <section class="tarjeta">
        <h3 class="tarjeta__titulo">Patrimonio mes a mes ${ayuda('patrimonio')}</h3>
        ${linea(hist)}
        <p class="texto-3 di-nota">El mes en curso es tu patrimonio de hoy; los meses pasados, la foto que se guardó ese mes.</p>
        ${(d.deudas || []).some((x) => !x.deleted && x.estado !== 'cerrada' && x.tasaMensual !== 0) ? html`<p class="texto-3 di-nota">Desde diciembre de 2026 las deudas se cuentan sin los intereses que aún no se causan; por eso este mes puede verse un salto.</p>` : ''}
      </section>
    </div>`);
}

registrarPantalla('reportes', {
  titulo: 'Reportes',
  atras: 'inicio',
  render: async (cont) => {
    escuchas.get(cont)?.();
    pintarReportes(cont);
    const q1 = delegar(cont, 'click', '[data-periodo]', (ev, el) => { filtro.periodo = el.dataset.periodo; pintarReportes(cont); });
    const q2 = delegar(cont, 'change', '[data-negocio]', (ev, el) => { filtro.negocioId = el.value; pintarReportes(cont); });
    escuchas.set(cont, () => { q1(); q2(); });
    return () => { escuchas.get(cont)?.(); escuchas.delete(cont); };
  },
});
