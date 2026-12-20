// Luka$ — pantalla Reportes (pieza E): en qué se va la plata, ingresos vs gastos, qué negocio deja más y patrimonio.
import * as store from '../data/store.js';
import { html, montar, delegar, cifra } from '../ui/ui.js';
import { registrarPantalla } from '../ui/router.js';
import { hoy, MESES_CORTOS, sumarMeses } from '../core/fechas.js';
import { PERIODOS, periodo, filtrar, totales, porCategoria, porNegocio, porMes } from '../core/reportes.js';
import { consejosBase } from '../core/consejos.js';
import { barrasHorizontales, barrasPareadas, linea } from '../ui/graficas.js';
import { ayuda } from '../ui/ayuda.js';
import * as registro from '../modulos/registro.js';

// Filtros que se conservan mientras la app está abierta (la pantalla se repinta cuando llegan datos).
const filtro = { periodo: 'este-mes', negocioId: '' };
const escuchas = new WeakMap();

const etiquetaMes = (aaaamm) => `${MESES_CORTOS[Number(aaaamm.slice(5, 7)) - 1]}${aaaamm.slice(2, 4) !== hoy().slice(2, 4) ? ` ${aaaamm.slice(2, 4)}` : ''}`;

function filasCategorias(trans, categorias) {
  const nombre = new Map(categorias.map((c) => [c.id, c]));
  const todas = porCategoria(trans, 'gasto').map((f) => {
    const c = nombre.get(f.categoriaId);
    return { etiqueta: c ? c.nombre : 'Sin categoría', emoji: c ? c.emoji : '📦', valor: f.valor };
  });
  if (todas.length <= 8) return todas;
  const resto = todas.slice(7).reduce((s, f) => s + f.valor, 0);
  return [...todas.slice(0, 7), { etiqueta: 'Otros', emoji: '📦', valor: resto }];
}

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
  const tot = totales(enPeriodo);
  const nombreNegocio = new Map(negocios.map((n) => [n.id, n.nombre]));

  const filasNeg = porNegocio(filtrar(todas, { desde: per.desde, hasta: per.hasta }))
    .map((f) => ({ etiqueta: nombreNegocio.get(f.negocioId) || 'Sin negocio', valor: f.neto }));
  const meses = porMes(delNegocio, desdeMes, per.hasta).map((m) => ({ etiqueta: etiquetaMes(m.mes), a: m.ingresos, b: m.gastos }));
  const hist = (d.historial || []).filter((h) => !h.deleted).sort((a, b) => (a.id < b.id ? -1 : 1)).slice(-12)
    .map((h) => ({ etiqueta: etiquetaMes(h.id), valor: h.patrimonio }));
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
          <div><div class="texto-2">Entró</div>${cifra(tot.ingresos, { tam: 'm' })}</div>
          <div><div class="texto-2">Salió</div>${cifra(tot.gastos, { tam: 'm' })}</div>
        </div>
        <div class="di-neto"><span class="texto-2">Te quedó</span>${cifra(tot.neto, { tam: 'l', signo: true })}</div>
      </section>

      ${avisos.length ? html`<section class="pila pila--chica" aria-label="Alertas">
        <div class="seccion-titulo">Alertas y consejos</div>
        ${avisos.map((c) => tarjetaConsejo(c))}
      </section>` : ''}

      <section class="tarjeta">
        <h3 class="tarjeta__titulo">¿En qué se va la plata? ${gastosHormiga ? ayuda('gasto-hormiga') : ''}</h3>
        ${barrasHorizontales(filasCategorias(enPeriodo, d.categorias))}
      </section>

      <section class="tarjeta">
        <h3 class="tarjeta__titulo">Ingresos vs gastos por mes</h3>
        ${barrasPareadas(meses, { nombres: ['Ingresos', 'Gastos'] })}
      </section>

      <section class="tarjeta">
        <h3 class="tarjeta__titulo">¿Qué negocio deja más? ${ayuda('negocio')}</h3>
        ${barrasHorizontales(filasNeg)}
      </section>

      <section class="tarjeta">
        <h3 class="tarjeta__titulo">Patrimonio mes a mes ${ayuda('patrimonio')}</h3>
        ${linea(hist)}
        <p class="texto-3 di-nota">Se guarda una foto al mes cuando abres Luka$. No depende de los filtros de arriba.</p>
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
