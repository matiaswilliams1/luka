// Módulo «Motivación» (pieza M): resumen del lunes y enlace a «Mi racha». Siempre activo y oculto.
import { registrarModulo } from './registro.js';
import { html } from '../ui/ui.js';
import { hoy, diaSemana, sumarDias } from '../core/fechas.js';
import { semanaDe } from '../core/resumen.js';
import { resumenDeSemana, tarjetaResumen } from '../screens/resumen.js';
import '../screens/logros.js'; // registra «Mi racha»

registrarModulo({
  id: 'motivacion',
  nombre: 'Motivación',
  emoji: '🔥',
  descripcion: 'Racha y resumen semanal',
  orden: 80,
  siempre: true,
  oculto: true,
  enlaces: [
    { texto: 'Mi racha', emoji: '🔥', ruta: 'logros' },
    { texto: 'Resumen semanal', emoji: '🗓️', ruta: 'resumen' },
  ],
  bloques: [
    {
      id: 'resumen-lunes', orden: 5,
      pintar: ({ datos, hoy: h }) => {
        if (diaSemana(h) !== 1) return null; // solo los lunes
        const semana = semanaDe(sumarDias(h, -7));
        const r = resumenDeSemana(datos, semana.desde);
        if (!r.entro && !r.salio) return null;
        return html`
          <section class="pila pila--chica" aria-label="Resumen de la semana pasada">
            <h2 class="seccion-titulo">Tu semana pasada</h2>
            ${tarjetaResumen(r, semana, datos.categorias || [])}
            <a class="btn btn--secundario btn--bloque" href="#/resumen?semana=${semana.desde}">Ver resumen</a>
          </section>`;
      },
    },
  ],
});
