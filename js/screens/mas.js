// «Más»: todo lo que no cabe en la barra de abajo (cuadrícula de enlaces de los módulos activos y de la app).
import * as store from '../data/store.js';
import { enlaces, usaClientes, pestanas, bloquesInicio, activos } from '../modulos/registro.js';
import { hoy } from '../core/fechas.js';
import { palabraClientes } from '../core/perfil.js';
import { registrarPantalla } from '../ui/router.js';
import { html, montar } from '../ui/ui.js';

registrarPantalla('mas', {
  titulo: 'Más',
  pestaña: 'mas',
  render(cont) {
    const d = store.datos();
    const lista = [
      // En el celular la barra solo deja la primera pestaña (ver itemsNav en app.js): el resto vive aquí.
      ...pestanas(d).slice(1).map((p) => ({ texto: p.texto, emoji: p.emoji || '📁', ruta: p.ruta })),
      { texto: 'Gastos e ingresos fijos', emoji: '🔁', ruta: 'recurrentes' },
      { texto: 'Agenda', emoji: '📅', ruta: 'agenda' },
      ...(usaClientes(d) ? [{ texto: 'Quién me debe', emoji: '📋', ruta: 'quien-debe' }] : []),
      ...enlaces(d),
      ...(usaClientes(d) ? [{ texto: palabraClientes(d), emoji: '🙋', ruta: 'clientes' }] : []),
      { texto: 'Mis módulos', emoji: '🧩', ruta: 'modulos' },
      { texto: 'Guía de inicio', emoji: '🧭', ruta: 'guia' },
      { texto: 'Ajustes', emoji: '⚙️', ruta: 'ajustes' },
    ];
    const vistas = new Set();
    const unicas = lista.filter((e) => !vistas.has(e.ruta) && vistas.add(e.ruta));
    let consejo = '';
    try {
      const h = hoy();
      consejo = bloquesInicio(d).find((b) => b.id === 'consejo')?.pintar({ datos: d, hoy: h, ajustes: store.ajustes(), activos: activos(d) }) || '';
    } catch (e) { console.error('Consejo del día:', e?.message); }
    montar(cont, html`
      ${consejo}
      <div class="n-mas">
        ${unicas.map((e) => html`
          <a class="n-mas__item" href="#/${e.ruta}">
            <span class="n-mas__emoji" aria-hidden="true">${e.emoji}</span>
            <span>${e.texto}</span>
          </a>`)}
      </div>`);
  },
});
