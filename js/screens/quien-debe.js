// «Pendientes › Me deben»: todo lo que te deben (préstamos, ventas a crédito, servicios y comisiones), la más atrasada primero.
import * as store from '../data/store.js';
import { html, icono, montar, cifra, etiqueta, listaVacia } from '../ui/ui.js';
import { registrarPantalla } from '../ui/router.js';
import { modulo } from '../modulos/registro.js';
import { pintarFechas } from './agenda.js';
import { formatoPesos } from '../core/dinero.js';
import { hoy, formatoCorto } from '../core/fechas.js';
import { accionAbono } from '../core/prestamos.js';
import { abrirPagar } from './prestamo-acciones.js';
import { textoPromesa } from '../core/promesa.js';
import { abrirAbonoFiado } from './fiado.js';
import { lineaVence } from '../core/servicios.js';
import { quienMeDebe, textoCobroPersona, enlaceWhatsAppLibre, formatoTelefono, lineaAlDia, SOLO_ABREN } from '../core/clientes.js';

registrarPantalla('quien-debe', { titulo: 'Me deben', pestaña: 'quien-debe', render: renderQuienDebe });

function filaPersona(p, hoyF) {
  const ruta = p.clienteId ? `cliente?id=${p.clienteId}` : p.items[0]?.ruta || 'comisiones';
  const wa = enlaceWhatsAppLibre(p.tel, textoCobroPersona(p, hoyF));
  const sub = p.diasAtraso > 0
    ? html`<span>${etiqueta(`Vencido hace ${p.diasAtraso} día${p.diasAtraso === 1 ? '' : 's'}`, 'peligro')}</span>`
    : lineaVence(p, hoyF);
  const abono = accionCobro(p) ? html`<button type="button" class="btn btn--cobra btn--chico cb-abono" data-abono="${p.clave}">${diceCobro(p)}</button>` : '';
  const deCredito = p.items.filter((i) => ['prestamo', 'venta', 'fiado'].includes(i.tipo));
  const promesa = deCredito.find((i) => i.promesa)?.promesa;
  return html`<div class="cb-debe-fila">
    <a class="cb-debe-fila__cab" href="#/${ruta}">
      <span class="cb-debe-fila__l1"><span class="cb-debe-fila__nombre">${p.nombre}</span>${cifra(p.total, { tam: 's' })}</span>
      <span class="texto-2">${sub}</span>${promesa ? html`<span class="texto-2">${textoPromesa(promesa, hoyF)}</span>` : ''}
    </a>
    <div class="cb-contacto">${abono}<a class="btn btn--secundario btn--chico" href="${wa}" target="_blank" rel="noopener" aria-label="Abrir WhatsApp de ${p.nombre}">WhatsApp</a>${p.tel ? html`<a class="btn btn--secundario btn--chico cb-llamar" href="tel:${p.tel}" aria-label="Llamar a ${p.nombre} al ${formatoTelefono(p.tel)}">${icono('telefono', { tam: 20 })}</a>` : ''}${!p.tel && p.clienteId ? html`<a class="btn btn--texto btn--chico" href="#/cliente?id=${p.clienteId}">Agregar teléfono</a>` : ''}</div>
  </div>`;
}

/** Un sueldo o una pensión no tienen una persona detrás. */
export const diceCobro = (p) => (/^fijo:/.test(p.clave) ? 'Ya me pagaron' : 'Me pagó');

/** «Me pagó» para lo más urgente que debe la persona. null si no hay una acción clara. */
export function accionCobro(p) {
  const it = p.items[0];
  if (it?.tipo === 'servicio') return async () => (await import('./servicios.js')).cobrarServicio(it.id);
  if (it?.tipo === 'comision') return async () => (await import('./comisiones.js')).cobrarUna(it.id);
  if (it?.tipo === 'fijo') { // lo mismo que hace su botón en Inicio
    const mensual = store.obtener('recurrentes', it.id)?.tipo === 'servicio';
    return () => modulo(mensual ? 'servicios' : 'personal').ejecutar(mensual ? 'recibido' : 'hecho', { fecha: it.fecha, extra: { recId: it.id, recurrenteId: it.id } });
  }
  const ab = accionAbono(p);
  return ab && (() => (ab.tipo === 'pago' ? abrirPagar(ab.prestamoId) : abrirAbonoFiado(ab.clienteId)));
}

let fechasAbiertas = false; // el pliegue «Por fechas» sigue como lo dejó la persona

function renderQuienDebe(cont) {
  const hoyF = hoy();
  const r = quienMeDebe(store.datos(), hoyF);
  montar(cont, html`<div class="pila pila--grande">
    ${r.personas.length ? html`<div class="tarjeta pila pila--chica">
      <div class="texto-2">Te deben en total</div>
      ${cifra(r.total, { tam: 'xl' })}
      ${r.vencido > 0 ? html`<div class="cb-rojo">Vencido ${formatoPesos(r.vencido)} (${r.nVencidos} vencido${r.nVencidos === 1 ? '' : 's'})</div>` : ''}
    </div>
    <p class="texto-3">${SOLO_ABREN}</p>
    <div class="lista">${r.personas.map((p) => filaPersona(p, hoyF))}</div>` : listaVacia({ icono: '🎉', titulo: 'Nadie te debe', texto: '¡Todo cobrado!' })}
    <details class="in-hecho" ${fechasAbiertas || !r.personas.length ? 'open' : ''}><summary>Ver por fechas lo que te van a pagar ›</summary><div data-fechas></div></details>
  </div>`);
  const pliegue = cont.querySelector('details');
  if (!pintarFechas(pliegue.querySelector('[data-fechas]'), 'cobro')) pliegue.hidden = true;
  pliegue.addEventListener('toggle', () => { fechasAbiertas = pliegue.open; });
  // Se repinta sola al guardar: el almacén avisa y el router vuelve a pintar; por si acaso, también al cerrar la hoja.
  cont.querySelectorAll('[data-abono]').forEach((b) => b.addEventListener('click', async () => {
    try {
      await accionCobro(r.personas.find((p) => p.clave === b.dataset.abono))();
    } finally { if (cont.isConnected) renderQuienDebe(cont); }
  }));
}
