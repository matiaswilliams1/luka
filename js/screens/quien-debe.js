// «Pendientes › Me deben»: todo lo que te deben (préstamos, ventas a crédito, servicios y comisiones), la más atrasada primero.
import * as store from '../data/store.js';
import { html, montar, cifra, listaVacia } from '../ui/ui.js';
import { registrarPantalla } from '../ui/router.js';
import { pintarFechas } from './agenda.js';
import { formatoPesos } from '../core/dinero.js';
import { hoy, formatoCorto } from '../core/fechas.js';
import { accionAbono } from '../core/prestamos.js';
import { abrirPagar, abrirPromesa } from './prestamo-acciones.js';
import { textoPromesa } from '../core/promesa.js';
import { abrirAbonoFiado } from './fiado.js';
import { lineaVence } from '../core/servicios.js';
import { quienMeDebe, textoCobroPersona, enlaceWhatsAppLibre, formatoTelefono, lineaAlDia } from '../core/clientes.js';

registrarPantalla('quien-debe', { titulo: 'Me deben', pestaña: 'quien-debe', render: renderQuienDebe });

function filaPersona(p, hoyF) {
  const ruta = p.clienteId ? `cliente?id=${p.clienteId}` : p.items[0]?.ruta || 'comisiones';
  const wa = enlaceWhatsAppLibre(p.tel, textoCobroPersona(p, hoyF));
  const sub = p.diasAtraso > 0
    ? html`<span class="cb-rojo">${p.diasAtraso} día${p.diasAtraso === 1 ? '' : 's'} de atraso</span>`
    : lineaVence(p, hoyF);
  const ab = accionAbono(p);
  const abono = ab ? html`<button type="button" class="btn btn--secundario btn--chico cb-abono" data-abono="${ab.tipo === 'pago' ? ab.prestamoId : ab.clienteId}" data-tipo="${ab.tipo}">Me abonó</button>` : '';
  const deCredito = p.items.filter((i) => ['prestamo', 'venta', 'fiado'].includes(i.tipo));
  const promesa = deCredito.find((i) => i.promesa)?.promesa;
  return html`<div class="cb-debe-fila">
    <a class="cb-debe-fila__cab" href="#/${ruta}">
      <span><span class="cb-debe-fila__nombre">${p.nombre}</span><span class="texto-2" style="display:block">${sub}</span>${promesa ? html`<span class="texto-2" style="display:block">${textoPromesa(promesa, hoyF)}</span>` : ''}</span>
      ${cifra(p.total, { tam: 's' })}
    </a>
    <div class="cb-contacto">${abono}${deCredito.length ? html`<button type="button" class="btn btn--secundario btn--chico" data-quedo="${deCredito.map((i) => i.id).join(',')}">Quedó de pagar</button>` : ''}${p.tel ? html`<span class="texto-3">${formatoTelefono(p.tel)}</span><a class="btn btn--secundario btn--chico" href="tel:${p.tel}" aria-label="Llamar a ${p.nombre} al ${formatoTelefono(p.tel)}">Llamar</a>` : ''}<a class="btn btn--secundario btn--chico" href="${wa}" target="_blank" rel="noopener" aria-label="Cobrar por WhatsApp a ${p.nombre}">WhatsApp</a>${!p.tel && p.clienteId ? html`<a class="btn btn--texto btn--chico" href="#/cliente?id=${p.clienteId}">Agregar teléfono</a>` : ''}</div>
  </div>`;
}

let fechasAbiertas = false; // el pliegue «Por fechas» sigue como lo dejó la persona

function renderQuienDebe(cont) {
  const hoyF = hoy();
  const r = quienMeDebe(store.datos(), hoyF);
  montar(cont, html`<div class="pila pila--grande">
    ${r.personas.length ? html`<div class="tarjeta pila">
      <div class="texto-2">Te deben en total</div>
      ${cifra(r.total, { tam: 'xl' })}
      ${r.vencido > 0 ? html`<div class="cb-rojo">Vencido ${formatoPesos(r.vencido)} (${r.nVencidos} vencido${r.nVencidos === 1 ? '' : 's'})</div>` : ''}
    </div>
    <div class="lista">${r.personas.map((p) => filaPersona(p, hoyF))}</div>` : listaVacia({ icono: '🎉', titulo: 'Nadie te debe', texto: '¡Todo cobrado!' })}
    <details class="in-hecho" ${fechasAbiertas ? 'open' : ''}><summary>Ver por fechas lo que te van a pagar ›</summary><div data-fechas></div></details>
  </div>`);
  const pliegue = cont.querySelector('details');
  if (!pintarFechas(pliegue.querySelector('[data-fechas]'), 'cobro')) pliegue.hidden = true;
  pliegue.addEventListener('toggle', () => { fechasAbiertas = pliegue.open; });
  // Se repinta sola al guardar: el almacén avisa y el router vuelve a pintar; por si acaso, también al cerrar la hoja.
  cont.querySelectorAll('[data-quedo]').forEach((b) => b.addEventListener('click', () => abrirPromesa(b.dataset.quedo.split(','))));
  cont.querySelectorAll('[data-abono]').forEach((b) => b.addEventListener('click', async () => {
    try {
      if (b.dataset.tipo === 'pago') await abrirPagar(b.dataset.abono);
      else await abrirAbonoFiado(b.dataset.abono);
    } finally { if (cont.isConnected) renderQuienDebe(cont); }
  }));
}
