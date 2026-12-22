// «Más»: lo que no está en los cinco botones de abajo (ajustes, guía, secciones y herramientas).
import * as store from '../data/store.js';
import { enlaces, pestanas, secciones } from '../modulos/registro.js';
import { registrarPantalla } from '../ui/router.js';
import { html, montar } from '../ui/ui.js';

const REVISAR = new Set(['resumen', 'logros']);
const AJUSTES = new Set(['modulos', 'guia', 'ajustes']);

/** Quita repetidos (por ruta o por nombre) y reparte los cuadros en grupos con título. Sin duplicados, sin grupos vacíos. */
export function agruparMas(lista) {
  const rutas = new Set(), textos = new Set();
  const unicas = lista.filter((e) => {
    const t = e.texto.trim().toLowerCase();
    if (rutas.has(e.ruta) || textos.has(t)) return false;
    rutas.add(e.ruta); textos.add(t); return true;
  });
  return [
    { titulo: 'Organizar', items: unicas.filter((e) => !REVISAR.has(e.ruta) && !AJUSTES.has(e.ruta)) },
    { titulo: 'Para revisar', items: unicas.filter((e) => REVISAR.has(e.ruta)) },
    { titulo: 'Ajustes', items: unicas.filter((e) => AJUSTES.has(e.ruta)) },
  ].filter((g) => g.items.length);
}

registrarPantalla('mas', {
  titulo: 'Más',
  pestaña: 'mas',
  atras: 'inicio',
  render(cont) {
    const d = store.datos();
    const abajo = new Set(secciones(d).flatMap((s) => [s.ruta, ...s.tabs.map((t) => t.ruta)]));
    const grupos = agruparMas([
      ...pestanas(d).map((p) => ({ texto: p.texto, emoji: p.emoji || '📁', ruta: p.ruta })),
      { texto: 'Gastos e ingresos fijos', emoji: '🔁', ruta: 'recurrentes' },
      ...enlaces(d),
      { texto: 'Mis módulos', emoji: '🧩', ruta: 'modulos' },
      { texto: 'Guía de inicio', emoji: '🧭', ruta: 'guia' },
      { texto: 'Ajustes', emoji: '⚙️', ruta: 'ajustes' },
    ].filter((e) => !abajo.has(e.ruta)));
    montar(cont, html`<div class="pila pila--grande">${grupos.map((g) => html`<section class="pila pila--chica" aria-label="${g.titulo}">
        <div class="seccion-titulo">${g.titulo}</div>
        <div class="n-mas">
          ${g.items.map((e) => html`
            <a class="n-mas__item" href="#/${e.ruta}">
              <span class="n-mas__emoji" aria-hidden="true">${e.emoji}</span>
              <span>${e.texto}</span>
            </a>`)}
        </div>
      </section>`)}</div>`);
  },
});
