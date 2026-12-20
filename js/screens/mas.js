// «Más»: todo lo que no cabe en la barra de abajo (cuadrícula de enlaces de los módulos activos y de la app).
import * as store from '../data/store.js';
import { enlaces, usaClientes, pestanas } from '../modulos/registro.js';
import { registrarPantalla } from '../ui/router.js';
import { html, montar } from '../ui/ui.js';

registrarPantalla('mas', {
  titulo: 'Más',
  pestaña: 'mas',
  render(cont) {
    const d = store.datos();
    const lista = [
      // En el celular la barra solo muestra las 2 primeras pestañas (ver itemsNav en app.js): el resto vive aquí.
      ...pestanas(d).slice(2).map((p) => ({ texto: p.texto, emoji: p.emoji || '📁', ruta: p.ruta })),
      { texto: 'Gastos e ingresos fijos', emoji: '🔁', ruta: 'recurrentes' },
      { texto: 'Agenda', emoji: '📅', ruta: 'agenda' },
      ...enlaces(d),
      ...(usaClientes(d) ? [{ texto: 'Clientes', emoji: '🙋', ruta: 'clientes' }] : []),
      { texto: 'Mis módulos', emoji: '🧩', ruta: 'modulos' },
      { texto: 'Guía de inicio', emoji: '🧭', ruta: 'guia' },
      { texto: 'Ajustes', emoji: '⚙️', ruta: 'ajustes' },
    ];
    const vistas = new Set();
    const unicas = lista.filter((e) => !vistas.has(e.ruta) && vistas.add(e.ruta));
    montar(cont, html`
      <div class="n-mas">
        ${unicas.map((e) => html`
          <a class="n-mas__item" href="#/${e.ruta}">
            <span class="n-mas__emoji" aria-hidden="true">${e.emoji}</span>
            <span>${e.texto}</span>
          </a>`)}
      </div>`);
  },
});
