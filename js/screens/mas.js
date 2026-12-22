// «Más»: todo lo que no cabe en la barra de abajo (cuadrícula de enlaces de los módulos activos y de la app).
import * as store from '../data/store.js';
import { enlaces, usaClientes, pestanas, bloquesInicio, activos } from '../modulos/registro.js';
import { hoy } from '../core/fechas.js';
import { palabraClientes } from '../core/perfil.js';
import { registrarPantalla } from '../ui/router.js';
import { html, montar } from '../ui/ui.js';

const REVISAR = new Set(['reportes', 'resumen', 'logros']);
const AJUSTES = new Set(['modulos', 'guia', 'ajustes']);

/** Quita repetidos (por ruta o por nombre) y reparte los cuadros en grupos con título. Sin duplicados, sin grupos vacíos. */
export function agruparMas(lista, { prestamista = false } = {}) {
  const rutas = new Set(), textos = new Set();
  const unicas = lista.filter((e) => {
    const t = e.texto.trim().toLowerCase();
    if (rutas.has(e.ruta) || textos.has(t)) return false;
    rutas.add(e.ruta); textos.add(t); return true;
  });
  const diarios = unicas.filter((e) => !REVISAR.has(e.ruta) && !AJUSTES.has(e.ruta));
  if (prestamista) diarios.sort((a, b) => (b.ruta === 'quien-debe') - (a.ruta === 'quien-debe'));
  return [
    { titulo: 'Lo de todos los días', items: diarios },
    { titulo: 'Para revisar', items: unicas.filter((e) => REVISAR.has(e.ruta)) },
    { titulo: 'Ajustes', items: unicas.filter((e) => AJUSTES.has(e.ruta)) },
  ].filter((g) => g.items.length);
}

registrarPantalla('mas', {
  titulo: 'Más',
  pestaña: 'mas',
  render(cont) {
    const d = store.datos();
    const lista = [
      { texto: 'Movimientos', emoji: '🧾', ruta: 'movimientos' },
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
    const grupos = agruparMas(lista, { prestamista: activos(d).has('prestamos') });
    let consejo = '';
    try {
      const h = hoy();
      consejo = bloquesInicio(d).find((b) => b.id === 'consejo')?.pintar({ datos: d, hoy: h, ajustes: store.ajustes(), activos: activos(d) }) || '';
    } catch (e) { console.error('Consejo del día:', e?.message); }
    montar(cont, html`
      ${consejo}
      ${grupos.map((g) => html`<section class="pila pila--chica" aria-label="${g.titulo}">
        <div class="seccion-titulo">${g.titulo}</div>
        <div class="n-mas">
          ${g.items.map((e) => html`
            <a class="n-mas__item" href="#/${e.ruta}">
              <span class="n-mas__emoji" aria-hidden="true">${e.emoji}</span>
              <span>${e.texto}</span>
            </a>`)}
        </div>
      </section>`)}`);
  },
});
