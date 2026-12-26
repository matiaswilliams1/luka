// Ajustes › «Pasar mis fechas a Google Calendar». Ajustes la inserta con seccionCalendario().
import { html, delegar, confirmar, toast } from '../ui/ui.js';
import * as store from '../data/store.js';
import * as cal from '../data/calendario.js';

let ocupado = false;
let aviso = ''; // mensaje que queda visible en la sección (ej. permiso negado)

const AVISO_PERMISO = 'Sin ese permiso no podemos crear tus avisos en Google Calendar. Luka$ sigue funcionando igual.';

function haceCuanto(iso) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (!(min >= 0)) return 'hace un momento';
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} ${h === 1 ? 'hora' : 'horas'}`;
  const d = Math.round(h / 24);
  return `hace ${d} ${d === 1 ? 'día' : 'días'}`;
}

function estadoTexto(e) {
  if (e.tipo === 'sincronizando') return html`<span class="cal-estado">Pasando tus fechas…</span>`;
  if (e.tipo === 'sin-permiso') return html`<button type="button" class="btn btn--texto btn--chico cal-reconectar" data-cal="reconectar">Toca para reconectar el calendario</button>`;
  if (e.tipo === 'sin-conexion') return html`<span class="cal-estado">Sin señal: se pondrá al día cuando vuelva la conexión.</span>`;
  if (e.tipo === 'error') return html`<span class="cal-estado cal-estado--error">No se pudieron pasar tus fechas. Intenta de nuevo.</span>`;
  return html`<span class="cal-estado">${e.ultima ? `Última vez: ${haceCuanto(e.ultima)}` : 'Todavía no se han pasado.'}</span>`;
}

export function seccionCalendario() {
  const esGoogle = localStorage.getItem('luka.modo') === 'google';
  const activo = !!store.ajustes()?.calendario?.activo;
  const e = cal.estadoCalendario();
  const cuerpo = !esGoogle
    ? html`<div class="cal-fila">
        <div class="cal-fila__texto"><strong>Pasar mis fechas a Google Calendar</strong>
          <span class="campo__ayuda">Disponible al entrar con Google.</span></div>
        <button type="button" class="cal-switch" role="switch" aria-checked="false" aria-label="Pasar mis fechas a Google Calendar" disabled></button>
      </div>`
    : html`<div class="cal-fila">
        <div class="cal-fila__texto"><strong>Pasar mis fechas a Google Calendar</strong>
          <span class="campo__ayuda">Cobros, cuotas, tarjetas y pagos fijos de los próximos 60 días, con aviso a las 8 a. m. Se crea un calendario aparte llamado «Luka$» y Luka$ solo toca ese: no lee el resto de tu calendario.</span></div>
        <button type="button" class="cal-switch${activo ? ' cal-switch--on' : ''}" role="switch" aria-checked="${activo}" aria-label="Pasar mis fechas a Google Calendar" data-cal="interruptor"${ocupado ? ' disabled' : ''}></button>
      </div>
      ${aviso ? html`<p class="banner banner--alerta cal-aviso" role="status">${aviso}</p>` : ''}
      ${activo ? html`<div class="cal-estado-fila">${estadoTexto(e)}
        <button type="button" class="btn btn--secundario btn--chico" data-cal="ahora"${ocupado || e.tipo === 'sincronizando' ? ' disabled' : ''}>Pasar ahora</button></div>` : ''}`;
  return {
    html: html`<section class="cal-seccion"><h2 class="seccion-titulo">Google Calendar</h2><div class="tarjeta pila">${cuerpo}</div></section>`,
    alMontar(raiz, repintar) {
      const pintar = () => { try { repintar(); } catch { /* la pantalla ya no está */ } };
      const quitarClic = delegar(raiz, 'click', '[data-cal]', async (_ev, el) => {
        const accion = el.dataset.cal;
        if (ocupado) return;
        if (accion === 'ahora') {
          const r = await cal.sincronizarCalendario();
          if (r.tipo === 'ok') toast('Calendario al día', { tipo: 'ok' });
          return;
        }
        const prender = accion === 'reconectar' || !store.ajustes()?.calendario?.activo;
        if (!prender) {
          const si = await confirmar({
            titulo: '¿Apagar Google Calendar?',
            mensaje: 'Se borrará el calendario «Luka$» de tu Google Calendar con todos sus avisos. Tus datos de Luka$ no se tocan.',
            aceptar: 'Apagar y borrar', peligro: true,
          });
          if (!si) return;
        }
        ocupado = true; aviso = ''; pintar();
        const r = prender ? await cal.activar() : await cal.desactivar();
        ocupado = false;
        if (prender && !r.ok) {
          aviso = r.motivo === 'sin-permiso' ? AVISO_PERMISO
            : r.motivo === 'sin-conexion' ? 'Sin señal: intenta de nuevo cuando tengas conexión.'
            : r.motivo === 'local' ? 'Disponible al entrar con Google.'
            : 'No se pudo conectar con Google Calendar. Intenta de nuevo.';
        } else if (!prender && !r.ok) {
          aviso = 'Para apagarlo necesitas conexión. Intenta de nuevo cuando tengas señal.';
        } else if (!prender && r.manual) toast('Apagado. Google ya no nos deja borrarlo: quita el calendario «Luka$» a mano desde Google Calendar.', { tipo: 'info', duracion: 8000 });
        else if (!prender) toast('Calendario «Luka$» borrado', { tipo: 'ok' });
        else toast('Listo: tus fechas van a Google Calendar', { tipo: 'ok' });
        pintar();
      });
      const quitarEstado = cal.suscribir(pintar);
      return () => { quitarClic(); quitarEstado(); };
    },
  };
}
