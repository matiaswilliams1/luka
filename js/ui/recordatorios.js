// Luka$ — «Descargar recordatorios (.ics)»: pagos y cobros de los próximos 90 días, sin servidor.
import * as store from '../data/store.js';
import { abrirHoja, html, boton, campoTexto, toast, $ } from './ui.js';
import { itemsFecha } from '../modulos/registro.js';
import { hoy, sumarDias } from '../core/fechas.js';
import { generarICS, generarRecordatoriosICS, horasDeAviso } from '../core/ics.js';

export function descargarArchivo(nombre, contenido, mime) {
  const url = URL.createObjectURL(new Blob([contenido], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = nombre;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function descargarRecordatorios() {
  try {
    const h = hoy();
    const items = itemsFecha(store.datos(), { desde: h, hasta: sumarDias(h, 90), hoy: h }).filter((it) => !it.marca);
    if (!items.length) { toast('No tienes pagos ni cobros en los próximos 90 días'); return; }
    const { cerrada } = abrirHoja({
      titulo: 'Recordatorios en tu calendario',
      contenido: html`<form class="pila" novalidate>
        <p class="texto-2">Un evento por cada pago, cuota, cobro y tarjeta de los próximos 90 días (${items.length} en total).</p>
        ${campoTexto({ nombre: 'hora', etiqueta: '¿A qué hora te aviso el día antes?', tipo: 'time', valor: store.ajustes().horaIcs || store.ajustes().horaRecordatorio || '19:00', requerido: true })}
        <div class="rc-ayuda">
          <p>En iPhone: abre el archivo desde Descargas o Archivos y toca «Agregar todo».</p>
          <p>En Android: ábrelo con Google Calendar y toca «Importar». Si no se abre, entra a calendar.google.com › Configuración › Importar y elige el archivo.</p>
          <p>Si lo vuelves a descargar e importar en el mismo calendario, los eventos se actualizan.</p>
        </div>
        ${boton('Descargar', { tipo: 'submit', bloque: true })}
      </form>`,
      alAbrir: (el, cerrar) => {
        const form = $('form', el);
        form.addEventListener('submit', (ev) => {
          ev.preventDefault();
          try {
            const hora = form.elements.hora.value;
            if (!hora) { toast('Elige la hora del aviso', { tipo: 'error' }); return; }
            store.guardarAjustes({ horaIcs: hora }).catch(() => {}); // se recuerda para la próxima vez; si falla, igual se descarga
            descargarArchivo('luka-recordatorios.ics', generarRecordatoriosICS(items, { hora, hoy: h }), 'text/calendar;charset=utf-8');
            toast('Abre el archivo para agregarlo a tu calendario', { tipo: 'ok' });
            cerrar();
          } catch (e) { console.error('Recordatorios:', e?.message); toast('No se pudo crear el archivo. Intenta de nuevo', { tipo: 'error' }); }
        });
      },
    });
    await cerrada;
  } catch (e) {
    console.error('Recordatorios:', e?.message);
    toast('No se pudo preparar los recordatorios', { tipo: 'error' });
  }
}

/** Al terminar la guía: el aviso diario para anotar, en el calendario del celular. */
export async function ofrecerRecordatorio() {
  const { cerrada } = abrirHoja({
    titulo: '¿Te recordamos anotar?',
    contenido: html`<form class="pila" novalidate>
      <p class="texto-2">Un aviso cada día en el calendario de tu celular.</p>
      ${campoTexto({ nombre: 'hora', etiqueta: '¿A qué hora?', tipo: 'time', valor: store.ajustes().horaRecordatorio || '20:00' })}
      <div class="rc-botones">
        ${boton('Agregar a mi calendario', { tipo: 'submit', bloque: true })}
        ${boton('Ahora no', { variante: 'texto', bloque: true, attrs: { 'data-cerrar': true } })}
      </div>
    </form>`,
    alAbrir: (el, cerrar) => {
      const form = $('form', el);
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const hora = form.elements.hora.value;
        if (!hora) { toast('Elige la hora del aviso', { tipo: 'error' }); return; }
        try {
          const horas = [hora, ...horasDeAviso(store.ajustes()).filter((x) => x !== hora)];
          descargarArchivo('luka-recordatorio.ics', generarICS(horas, hoy()), 'text/calendar;charset=utf-8');
          await store.guardarAjustes({ horaRecordatorio: hora });
          toast('Abre el archivo para agregarlo a tu calendario', { tipo: 'ok' });
          cerrar();
        } catch (e) { console.error('Recordatorios:', e?.message); toast('No se pudo crear el archivo. Intenta de nuevo', { tipo: 'error' }); }
      });
    },
  });
  await cerrada;
}
