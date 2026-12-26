// Luka$ — avisos al calendario del celular, sin servidor: los del día para anotar, y los pagos y cobros de los próximos 90 días.
import * as store from '../data/store.js';
import { abrirHoja, html, boton, campoTexto, toast, $ } from './ui.js';
import { itemsFecha } from '../modulos/registro.js';
import { hoy, sumarDias } from '../core/fechas.js';
import { generarICS, generarRecordatoriosICS, horasDeAviso, cambiarAviso } from '../core/ics.js';

const MIME = 'text/calendar;charset=utf-8';
const EN_WEB = 'entra a calendar.google.com › Configuración › Importar y elige el archivo.';
const COMO_ABRIR = /iPhone|iPad/.test(navigator.userAgent) ? 'Ábrelo desde Descargas o Archivos y toca «Agregar todo».'
  : /Android/.test(navigator.userAgent) ? `Ábrelo con Google Calendar y toca «Importar». Si no se abre, hazlo en un computador: ${EN_WEB}`
    : `Para ponerlo en Google Calendar, ${EN_WEB}`;

export function descargarArchivo(nombre, contenido, mime) {
  if (globalThis.LukaAndroid) { globalThis.LukaAndroid.guardar(nombre, mime, contenido); return; } // en el APK lo guarda o lo abre el celular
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
      titulo: 'Pagos y cobros en tu calendario',
      contenido: html`<form class="pila" novalidate>
        <p class="texto-2">Un aviso por cada pago, cuota, cobro y tarjeta de los próximos 90 días (${items.length} en total). El último te recuerda pasarlos otra vez.</p>
        ${campoTexto({ nombre: 'hora', etiqueta: '¿A qué hora te aviso el día antes?', tipo: 'time', valor: store.ajustes().horaIcs || store.ajustes().horaRecordatorio || '19:00', requerido: true })}
        <div class="rc-ayuda">
          <p>${COMO_ABRIR}</p>
          <p>Si lo vuelves a descargar e importar en el mismo calendario, los avisos se actualizan.</p>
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
            const otraVez = { clave: 'otra-vez', fecha: sumarDias(h, 90), titulo: 'Pasa otra vez tus pagos y cobros desde Luka$', detalle: 'En Luka$: Menú › Avisos › «Pasar pagos y cobros a mi calendario».' };
            descargarArchivo('luka-recordatorios.ics', generarRecordatoriosICS([...items, otraVez], { hora, hoy: h }), MIME);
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

// El archivo con los avisos del día que hay en esos ajustes.
function bajarAvisos(aj) {
  try {
    descargarArchivo('luka-avisos.ics', generarICS(horasDeAviso(aj), hoy(), aj.horaRecordatorio), MIME);
    toast('Abre el archivo para agregarlo a tu calendario', { tipo: 'ok' });
    return true;
  } catch (e) { console.error('Avisos:', e?.message); toast('No se pudo crear el archivo. Intenta de nuevo', { tipo: 'error' }); return false; }
}

/** Ajustes › Avisos: pasa los avisos del día al calendario del celular. */
export function pasarAvisos() {
  abrirHoja({
    titulo: 'Avisos en tu calendario',
    contenido: html`<div class="pila">
      <p class="texto-2">Se descarga un archivo con tus avisos. Cuando lo abras, tu calendario los hará sonar todos los días.</p>
      <p class="texto-2">${COMO_ABRIR}</p>
      <p class="texto-2">Si después cambias tus avisos, pásalos otra vez y borra en tu calendario los que ya no quieras.</p>
      ${boton('Descargar', { bloque: true, attrs: { 'data-bajar': true } })}
    </div>`,
    alAbrir: (el, cerrar) => $('[data-bajar]', el).addEventListener('click', () => { if (bajarAvisos(store.ajustes())) cerrar(); }),
  });
}

/** Al terminar la guía: el aviso diario para anotar, en el calendario del celular. */
export async function ofrecerRecordatorio() {
  const { cerrada } = abrirHoja({
    titulo: '¿Te recordamos anotar?',
    contenido: html`<form class="pila" novalidate>
      <p class="texto-2">Un aviso cada día en el calendario de tu celular. Después puedes agregar más o quitarlo en Menú › Avisos.</p>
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
        const aj = store.ajustes(), nuevos = cambiarAviso(aj, aj.horaRecordatorio, hora); // la hora escogida reemplaza la de fábrica
        if (!bajarAvisos(nuevos)) return;
        try { await store.guardarAjustes(nuevos); } catch (e) { console.error('Avisos:', e?.message); toast('No se pudo guardar la hora', { tipo: 'error' }); }
        cerrar();
      });
    },
  });
  await cerrada;
}
