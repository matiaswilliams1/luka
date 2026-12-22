// Agenda: lo vencido y lo que viene en los próximos 45 días, agrupado por día.
import * as store from '../data/store.js';
import { registrarPantalla } from '../ui/router.js';
import { html, montar, delegar, $, toast, boton, cifra, etiqueta, listaVacia } from '../ui/ui.js';
import { itemsFecha, ejecutar } from '../modulos/registro.js';
import * as tarjetas from '../core/tarjetas.js';
import { agruparDiarias } from '../core/inicio.js';
import { formatoPesos } from '../core/dinero.js';
import { hoy, sumarDias, formatoCorto, formatoRelativo, diaSemana, NOMBRES_DIAS } from '../core/fechas.js';

// T8: dos líneas, el título completo (se parte, no se corta) y el monto a la derecha; el botón de la primera acción va aparte.
const filaItem = (it, h, n) => {
  const accion = !it.marca && it.acciones?.[0];
  const l2 = it.marca ? etiqueta(it.marca.texto, it.marca.tono === 'ok' ? 'ok' : 'neutro')
    : [it.detalle, it.vencido && it.fecha < h ? `Venció ${formatoRelativo(it.fecha, h)}` : ''].filter(Boolean).join(' · ');
  const cuerpo = html`<span class="fila__avatar" aria-hidden="true">${it.tipo === 'cobro' ? '💰' : '💸'}</span>
    <span class="cb-fila__texto">
      <span class="cb-fila__l1"><span class="cb-fila__titulo">${it.titulo}</span>${cifra(it.monto, { tam: 's' })}</span>
      ${l2 ? html`<span class="cb-fila__l2 texto-2">${l2}</span>` : ''}
    </span>`;
  return html`<div class="cb-fila">
    ${it.ruta ? html`<a class="cb-fila__enlace" href="#/${it.ruta}">${cuerpo}</a>` : html`<div class="cb-fila__enlace">${cuerpo}</div>`}
    ${accion ? html`<span class="n-ag-accion">${boton(accion.texto, { variante: 'secundario', chico: true, attrs: { 'data-ag-accion': String(n) } })}${it.cuentaTexto ? html`<small class="texto-3">${it.cuentaTexto}</small>` : ''}</span>` : ''}
    ${it.marca?.deshacer ? boton('Deshacer', { variante: 'texto', chico: true, attrs: { 'data-ag-accion': String(n), 'data-ag-clave': 'deshacer' } }) : ''}
  </div>`;
};

const textoLejana = (t) => {
  try { const x = tarjetas.textoProximoPago?.(t); if (x) return x; } catch (e) { /* respaldo */ }
  return `${t.nombre} · paga antes del ${formatoCorto(t.fecha)} · mínimo ${formatoPesos(t.minimo)}${t.estimado ? ' (aprox.)' : ''}`;
};

registrarPantalla('agenda', {
  titulo: 'Agenda',
  pestaña: 'mas',
  atras: 'mas',
  render: function pintar(cont) {
    const d = store.datos();
    const h = hoy();
    const vencidos = itemsFecha(d, { desde: null, hasta: sumarDias(h, -1), hoy: h }).filter((i) => i.vencido);
    const proximos = agruparDiarias(itemsFecha(d, { desde: h, hasta: sumarDias(h, 45), hoy: h }), d, h); // X5: las cuotas diarias, una fila por semana
    const dias = [...new Set(proximos.map((i) => i.fecha))];
    const todos = [...vencidos, ...proximos];
    const fi = (i) => filaItem(i, h, todos.indexOf(i));
    // C6: el próximo pago de cada tarjeta aunque caiga fuera de los 45 días. X23: y la que ya tiene el mínimo pagado.
    let lejanas = [];
    try {
      const conItem = new Set(todos.map((i) => i.extra?.tarjetaId).filter(Boolean));
      lejanas = (tarjetas.proximoPagoTarjetas?.(d, h) || []).filter((t) => (t.cubierto || t.fecha > sumarDias(h, 45)) && !conItem.has(t.tarjetaId));
    } catch (e) { console.error('Agenda: próximo pago de tarjetas:', e?.message); }
    montar(cont, html`
      <div class="pila pila--grande n-agenda">
        ${boton('📅 Pasar los avisos a mi calendario', { variante: 'secundario', bloque: true, attrs: { 'data-ag-ics': '1' } })}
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
        ${lejanas.length ? html`
          <section class="pila pila--chica">
            <h2 class="seccion-titulo">Más adelante</h2>
            <div class="lista">${lejanas.map((t) => html`<div class="cb-fila"><a class="cb-fila__enlace" href="#/tarjeta?id=${t.tarjetaId}"><span class="cb-fila__texto"><span class="cb-fila__l1"><span class="cb-fila__titulo">💳 ${textoLejana(t)}</span></span></span></a></div>`)}</div>
          </section>` : ''}
        ${!vencidos.length && !dias.length && !lejanas.length ? listaVacia({ icono: '📅', titulo: 'Agenda libre', texto: 'No tienes cobros ni pagos en los próximos 45 días.' }) : ''}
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
      const clave = btn.dataset.agClave || it?.acciones?.[0]?.clave;
      if (!it || !clave || btn.disabled) return;
      btn.disabled = true;
      try { await ejecutar(it, clave); pintar(cont); } catch (e) { toast('No se pudo completar. Intenta de nuevo.', { tipo: 'error' }); }
      finally { btn.disabled = false; }
    });
  },
});
