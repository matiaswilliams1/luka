// Agenda: lo vencido y lo que viene en los próximos 45 días, agrupado por día.
import * as store from '../data/store.js';
import { itemsFecha } from '../modulos/registro.js';
import { registrarPantalla } from '../ui/router.js';
import { html, montar, fila, cifra, etiqueta, listaVacia } from '../ui/ui.js';
import { hoy, sumarDias, formatoCorto, formatoRelativo, diaSemana, NOMBRES_DIAS } from '../core/fechas.js';

const filaItem = (it, h) => fila({
  avatar: it.tipo === 'cobro' ? '💰' : '💸',
  titulo: it.titulo,
  subtitulo: [it.detalle, it.vencido ? `Venció ${formatoRelativo(it.fecha, h)}` : ''].filter(Boolean).join(' · '),
  derecha: html`${cifra(it.monto, { tam: 's' })}${it.marca ? etiqueta(it.marca.texto, it.marca.tono === 'ok' ? 'ok' : 'neutro') : it.vencido ? etiqueta('Atrasado', 'peligro') : ''}`,
  ruta: it.ruta || undefined,
});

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
    montar(cont, html`
      <div class="pila pila--grande n-agenda">
        ${vencidos.length ? html`
          <section class="pila pila--chica">
            <h2 class="seccion-titulo">Atrasado · ${vencidos.length}</h2>
            <div class="lista">${vencidos.map((i) => filaItem(i, h))}</div>
          </section>` : ''}
        ${dias.map((f) => html`
          <section class="pila pila--chica">
            <h2 class="seccion-titulo">${f === h ? 'Hoy' : `${NOMBRES_DIAS[diaSemana(f)]} ${formatoCorto(f)}`}</h2>
            <div class="lista">${proximos.filter((i) => i.fecha === f).map((i) => filaItem(i, h))}</div>
          </section>`)}
        ${!vencidos.length && !dias.length ? listaVacia({ icono: '📅', titulo: 'Agenda libre', texto: 'No tienes cobros ni pagos en los próximos 45 días.' }) : ''}
      </div>`);
  },
});
