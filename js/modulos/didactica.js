// Luka$ — módulo oculto de didáctica (pieza E): bloque «Consejo del día» y enlace a Reportes.
import { registrarModulo, transacciones, consejosModulos } from './registro.js';
import { html } from '../ui/ui.js';
import { consejosBase, consejoDelDia } from '../core/consejos.js';
import { sumarMeses } from '../core/fechas.js';
import { tarjetaConsejo } from '../screens/reportes.js';

function todosLosConsejos(datos, hoy, activos) {
  const trans = transacciones(datos, sumarMeses(`${hoy.slice(0, 7)}-01`, -1), hoy);
  let extra = [];
  try { extra = consejosModulos(datos, hoy); } catch (e) { console.error('consejosModulos', e?.message); }
  return [...consejosBase(datos, hoy, { transacciones: trans, activos }), ...extra];
}

registrarModulo({
  id: 'didactica',
  nombre: 'Didáctica',
  emoji: '💡',
  descripcion: 'Explicaciones sencillas, consejos y reportes.',
  orden: 85,
  siempre: true,
  oculto: true,
  enlaces: [{ texto: 'Reportes', emoji: '📊', ruta: 'reportes' }],
  bloques: [{
    id: 'consejo',
    orden: 60,
    pintar: (ctx) => {
      const c = consejoDelDia(todosLosConsejos(ctx.datos, ctx.hoy, ctx.activos), ctx.hoy, { datos: ctx.datos, activos: ctx.activos });
      return html`<section class="pila pila--chica" aria-label="Consejo del día">
        <div class="seccion-titulo">Consejo del día</div>
        ${tarjetaConsejo(c)}
      </section>`;
    },
  }],
});
