// Agenda: lo vencido y lo que viene en los próximos 45 días, agrupado por día.
import * as store from '../data/store.js';
import { registrarPantalla } from '../ui/router.js';
import { html, montar, delegar, $, toast, boton, cifra, etiqueta, listaVacia } from '../ui/ui.js';
import { itemsFecha, ejecutar } from '../modulos/registro.js';
import { hoy, sumarDias, formatoCorto, formatoRelativo, diaSemana, NOMBRES_DIAS } from '../core/fechas.js';

// T8: dos líneas, el título completo (se parte, no se corta) y el monto a la derecha; el botón de la primera acción va aparte.
const filaItem = (it, h, n) => {
  const accion = !it.marca && it.acciones?.[0];
  const l2 = it.marca ? etiqueta(it.marca.texto, it.marca.tono === 'ok' ? 'ok' : 'neutro')
    : [it.detalle, it.vencido ? `Venció ${formatoRelativo(it.fecha, h)}` : ''].filter(Boolean).join(' · ');
  const cuerpo = html`<span class="fila__avatar" aria-hidden="true">${it.tipo === 'cobro' ? '💰' : '💸'}</span>
    <span class="cb-fila__texto">
      <span class="cb-fila__l1"><span class="cb-fila__titulo">${it.titulo}</span>${cifra(it.monto, { tam: 's' })}</span>
      ${l2 ? html`<span class="cb-fila__l2 texto-2">${l2}</span>` : ''}
    </span>`;
  return html`<div class="cb-fila">
    ${it.ruta ? html`<a class="cb-fila__enlace" href="#/${it.ruta}">${cuerpo}</a>` : html`<div class="cb-fila__enlace">${cuerpo}</div>`}
    ${accion ? boton(accion.texto, { variante: 'secundario', chico: true, attrs: { 'data-ag-accion': String(n) } }) : ''}
  </div>`;
};

registrarPantalla('agenda', {
  titulo: 'Agenda',
  pestaña: 'mas',
  atras: 'mas',
  render(cont) {
    const d = store.datos();
    const h = hoy();
    const vencidos = itemsFecha(d, { desde: null, hasta: sumarDias(h, -1), hoy: h }).filter((i) => i.vencido);
    const proximos = itemsFecha(d, { desde: h, hasta: sumarDias(h, 45), hoy: h });
    const dias = [...new Set(proximos.map((i) => i.fecha))];
    const todos = [...vencidos, ...proximos];
    const fi = (i) => filaItem(i, h, todos.indexOf(i));
    montar(cont, html`
      <div class="pila pila--grande n-agenda">
        ${boton('📅 Descargar recordatorios (.ics)', { variante: 'secundario', bloque: true, attrs: { 'data-ag-ics': '1' } })}
        ${vencidos.length ? html`
          <section class="pila pila--chica">
            <h2 class="seccion-titulo">Atrasado · ${vencidos.length}</h2>
            <div class="lista">${vencidos.map(fi)}</div>
          </section>` : ''}
        ${dias.map((f) => html`
          <section class="pila pila--chica">
            <h2 class="seccion-titulo">${f === h ? 'Hoy' : `${NOMBRES_DIAS[diaSemana(f)]} ${formatoCorto(f)}`}</h2>
            <div class="lista">${proximos.filter((i) => i.fecha === f).map(fi)}</div>
          </section>`)}
        ${!vencidos.length && !dias.length ? listaVacia({ icono: '📅', titulo: 'Agenda libre', texto: 'No tienes cobros ni pagos en los próximos 45 días.' }) : ''}
      </div>`);
    const raiz = $('.n-agenda', cont);
    if (!raiz) return;
    delegar(raiz, 'click', '[data-ag-ics]', async () => {
      try {
        const { descargarRecordatorios } = await import('../ui/recordatorios.js');
        if (typeof descargarRecordatorios !== 'function') throw new Error('no disponible');
        await descargarRecordatorios();
      } catch (e) { toast('Esta función aún no está disponible', { tipo: 'info' }); }
    });
    delegar(raiz, 'click', '[data-ag-accion]', async (ev, btn) => {
      const it = todos[Number(btn.dataset.agAccion)];
      const ac = it?.acciones?.[0];
      if (!ac || btn.disabled) return;
      btn.disabled = true;
      try { await ejecutar(it, ac.clave); } catch (e) { toast('No se pudo completar. Intenta de nuevo.', { tipo: 'error' }); }
      finally { btn.disabled = false; }
    });
  },
});
