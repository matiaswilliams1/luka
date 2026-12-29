// «Pendientes › Por pagar»: lo vencido y lo que viene en los próximos 45 días, por día. Los cobros por fecha salen en «Me deben».
import * as store from '../data/store.js';
import { registrarPantalla } from '../ui/router.js';
import { html, montar, delegar, $, icono, toast, toqueRepetido, boton, cifra, etiqueta, listaVacia, signo } from '../ui/ui.js';
import { itemsFecha, ejecutar } from '../modulos/registro.js';
import * as tarjetas from '../core/tarjetas.js';
import { agruparDiarias, nombreItem } from '../core/inicio.js';
import { formatoPesos } from '../core/dinero.js';
import { hoy, sumarDias, diasEntre, formatoCorto, diaSemana, NOMBRES_DIAS, conDel } from '../core/fechas.js';

// T8: dos líneas, el título completo (se parte, no se corta) y el monto a la derecha; el botón de la primera acción va aparte.
const filaItem = (it, h, n) => {
  const accion = !it.marca && it.acciones?.[0];
  const l2 = it.marca ? etiqueta(it.marca.texto, it.marca.tono === 'ok' ? 'ok' : 'neutro')
    : [it.detalle, it.vencido && it.fecha < h ? etiqueta(`Vencido hace ${diasEntre(it.fecha, h)} día${diasEntre(it.fecha, h) === 1 ? '' : 's'}`, 'peligro') : ''].filter(Boolean).map((x, i) => html`${i ? ' · ' : ''}${x}`);
  const cuerpo = html`<span class="fila__avatar" aria-hidden="true">${signo(it.tipo === 'cobro')}</span>
    <span class="cb-fila__texto">
      <span class="cb-fila__l1"><span class="cb-fila__titulo">${nombreItem(it)}</span>${cifra(it.monto, { tam: 's' })}</span>
      ${String(l2) ? html`<span class="cb-fila__l2 texto-2">${l2}</span>` : ''}
    </span>`;
  return html`<div class="cb-fila">
    ${it.ruta ? html`<a class="cb-fila__enlace" href="#/${it.ruta}">${cuerpo}</a>` : html`<div class="cb-fila__enlace">${cuerpo}</div>`}
    <span class="n-ag-accion">${accion ? html`${boton(accion.texto, { variante: it.tipo === 'cobro' ? 'cobra' : 'primario', chico: true, attrs: { 'data-ag-accion': String(n) } })}${it.cuentaTexto ? html`<small class="texto-3">${it.cuentaTexto}</small>` : ''}` : ''}${it.marca?.deshacer ? boton('Deshacer', { variante: 'texto', chico: true, attrs: { 'data-ag-accion': String(n), 'data-ag-clave': 'deshacer' } }) : ''}</span>
  </div>`;
};

const textoLejana = (t, h) => {
  try { const x = tarjetas.textoProximoPago?.(t, h); if (x) return x; } catch (e) { /* respaldo */ }
  return `${t.nombre} · paga antes ${conDel(t.fecha)} · mínimo ${formatoPesos(t.minimo)}${t.estimado ? ' (aprox.)' : ''}`;
};

// Pinta en `caja` lo atrasado y lo que viene de un tipo ('pago' o 'cobro'). Devuelve cuántas filas hay.
export function pintarFechas(caja, tipo) {
  const d = store.datos();
  const h = hoy();
  const deTipo = (l) => l.filter((i) => i.tipo === tipo);
  const vencidos = deTipo(itemsFecha(d, { desde: null, hasta: sumarDias(h, -1), hoy: h })).filter((i) => i.vencido);
  const proximos = agruparDiarias(deTipo(itemsFecha(d, { desde: h, hasta: sumarDias(h, 45), hoy: h })), d, h); // X5: las cuotas diarias, una fila por semana
  const dias = [...new Set(proximos.map((i) => i.fecha))];
  const todos = [...vencidos, ...proximos];
  const fi = (i) => filaItem(i, h, todos.indexOf(i));
  // C6: el próximo pago de cada tarjeta aunque caiga fuera de los 45 días. X23: y la que ya tiene el mínimo pagado.
  let lejanas = [];
  if (tipo === 'pago') {
    try {
      const conItem = new Set(todos.map((i) => i.extra?.tarjetaId).filter(Boolean));
      lejanas = (tarjetas.proximoPagoTarjetas?.(d, h) || []).filter((t) => (t.cubierto || t.fecha > sumarDias(h, 45)) && !conItem.has(t.tarjetaId));
    } catch (e) { console.error('Pendientes: próximo pago de tarjetas:', e?.message); }
  }
  montar(caja, html`
    <div class="pila pila--grande n-agenda">
      ${vencidos.length ? html`
        <section class="pila pila--chica">
          <h2 class="seccion-titulo">Atrasado · ${vencidos.length}</h2>
          <div class="lista">${vencidos.map(fi)}</div>
        </section>` : ''}
      ${dias.map((f) => html`
        <section class="pila pila--chica">
          <h2 class="seccion-titulo">${f === h ? 'Hoy' : f === sumarDias(h, 1) ? 'Mañana' : `${NOMBRES_DIAS[diaSemana(f)]} ${formatoCorto(f, h)}`}</h2>
          <div class="lista">${proximos.filter((i) => i.fecha === f).map(fi)}</div>
        </section>`)}
      ${lejanas.length ? html`
        <section class="pila pila--chica">
          <h2 class="seccion-titulo">Más adelante</h2>
          <div class="lista">${lejanas.map((t) => html`<div class="cb-fila"><a class="cb-fila__enlace" href="#/tarjeta?id=${t.tarjetaId}"><span class="fila__avatar" aria-hidden="true">${icono('tarjeta')}</span><span class="cb-fila__texto"><span class="cb-fila__l1"><span class="cb-fila__titulo">${textoLejana(t, h)}</span></span></span></a></div>`)}</div>
        </section>` : ''}
    </div>`);
  delegar($('.n-agenda', caja), 'click', '[data-ag-accion]', async (ev, btn) => {
    const it = todos[Number(btn.dataset.agAccion)];
    const clave = btn.dataset.agClave || it?.acciones?.[0]?.clave;
    if (!it || !clave || btn.disabled || toqueRepetido(ev)) return;
    btn.disabled = true;
    try { await ejecutar(it, clave); } catch (e) { toast('No se pudo completar. Intenta de nuevo.', { tipo: 'error' }); }
    finally { btn.disabled = false; }
  });
  return todos.length + lejanas.length;
}

registrarPantalla('agenda', {
  titulo: 'Por pagar',
  pestaña: 'agenda',
  render(cont) {
    montar(cont, html`<div class="pila pila--grande">
      <div data-fechas></div>
      <a class="btn btn--secundario btn--bloque" href="#/recurrentes">Gastos e ingresos fijos</a>
      ${boton('Pasar pagos y cobros a mi calendario', { variante: 'texto', icono: 'calendario', bloque: true, attrs: { 'data-ag-ics': '1' } })}
    </div>`);
    const caja = $('[data-fechas]', cont);
    if (!pintarFechas(caja, 'pago')) montar(caja, listaVacia({ icono: 'calendario', titulo: 'Nada por pagar', texto: 'No tienes pagos en los próximos 45 días.' }));
    $('[data-ag-ics]', cont).addEventListener('click', async () => {
      try { await (await import('../ui/recordatorios.js')).descargarRecordatorios(); }
      catch (e) { console.error('Calendario:', e?.message); toast('No se pudo preparar el calendario. Intenta de nuevo', { tipo: 'error' }); }
    });
  },
});
