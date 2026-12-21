// «Quién me debe»: todo lo que te deben (préstamos, ventas a crédito, servicios y comisiones), la más atrasada primero.
import * as store from '../data/store.js';
import { html, montar, cifra, listaVacia } from '../ui/ui.js';
import { registrarPantalla } from '../ui/router.js';
import { formatoPesos } from '../core/dinero.js';
import { hoy, formatoCorto } from '../core/fechas.js';
import { quienMeDebe, textoCobroPersona, enlaceWhatsApp } from '../core/clientes.js';

registrarPantalla('quien-debe', { titulo: 'Quién me debe', pestaña: 'mas', atras: 'mas', render: renderQuienDebe });

function filaPersona(p, hoyF) {
  const ruta = p.clienteId ? `cliente?id=${p.clienteId}` : p.items[0]?.ruta || 'comisiones';
  const wa = p.tel ? enlaceWhatsApp(p.tel, textoCobroPersona(p, hoyF)) : null;
  const sub = p.diasAtraso > 0
    ? html`<span class="cb-rojo">${p.diasAtraso} día${p.diasAtraso === 1 ? '' : 's'} de atraso</span>`
    : p.items.every((i) => i.tipo === 'fiado') ? `Cuenta abierta desde ${p.fechaMasAntigua ? formatoCorto(p.fechaMasAntigua) : 'hace tiempo'}`
    : `Al día · próximo cobro ${p.fechaMasAntigua ? formatoCorto(p.fechaMasAntigua) : 'sin fecha'}`;
  return html`<div class="cb-debe-fila">
    <a class="cb-debe-fila__cab" href="#/${ruta}">
      <span><span class="cb-debe-fila__nombre">${p.nombre}</span><span class="texto-2" style="display:block">${sub}</span></span>
      ${cifra(p.total, { tam: 's' })}
    </a>
    ${p.tel ? html`<div class="cb-contacto"><a class="btn btn--secundario btn--chico" href="tel:${p.tel}" aria-label="Llamar a ${p.nombre}">Llamar</a>${wa ? html`<a class="btn btn--secundario btn--chico" href="${wa}" target="_blank" rel="noopener" aria-label="WhatsApp a ${p.nombre}">WhatsApp</a>` : ''}</div>` : ''}
  </div>`;
}

function renderQuienDebe(cont) {
  const hoyF = hoy();
  const r = quienMeDebe(store.datos(), hoyF);
  if (!r.personas.length) { montar(cont, listaVacia({ icono: '🎉', titulo: 'Nadie te debe', texto: '¡Todo cobrado!' })); return; }
  montar(cont, html`<div class="pila pila--grande">
    <div class="tarjeta pila">
      <div class="texto-2">Te deben en total</div>
      ${cifra(r.total, { tam: 'xl' })}
      ${r.vencido > 0 ? html`<div class="cb-rojo">Vencido ${formatoPesos(r.vencido)}</div>` : ''}
    </div>
    <div class="lista">${r.personas.map((p) => filaPersona(p, hoyF))}</div>
  </div>`);
}
