// Luka$ — archivos .ics: recordatorio diario y recordatorios de pagos/cobros (puro).
// Bogotá = UTC−5 fijo (sin horario de verano).
import { formatoPesos } from './dinero.js';
import { sumarDias } from './fechas.js';
const dos = (n) => String(n).padStart(2, '0');

export function generarICS(hora, hoyF) {
  const h = /^(\d{2}):(\d{2})$/.exec(hora || '');
  const f = /^(\d{4})-(\d{2})-(\d{2})$/.exec(hoyF || '');
  if (!h || !f || Number(h[1]) > 23 || Number(h[2]) > 59) throw new Error('Hora o fecha inválida para el recordatorio');
  const u = new Date(Date.UTC(Number(f[1]), Number(f[2]) - 1, Number(f[3]), Number(h[1]) + 5, Number(h[2])));
  const inicio = `${u.getUTCFullYear()}${dos(u.getUTCMonth() + 1)}${dos(u.getUTCDate())}T${dos(u.getUTCHours())}${dos(u.getUTCMinutes())}00Z`;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Luka//ES',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:luka-recordatorio@luka',
    `DTSTAMP:${inicio}`,
    `DTSTART:${inicio}`,
    'DURATION:PT5M',
    'RRULE:FREQ=DAILY',
    'SUMMARY:Luka: ¿ya registraste lo de hoy?',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Luka: ¿ya registraste lo de hoy?',
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

const esc = (t) => String(t ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const enc = new TextEncoder();

// Dobla a máximo 75 bytes UTF-8 por línea (sin partir caracteres); las siguientes empiezan con un espacio.
function doblar(linea) {
  const partes = [];
  let actual = '';
  let bytes = 0;
  for (const ch of linea) {
    const b = enc.encode(ch).length;
    const tope = partes.length ? 74 : 75; // la continuación gasta 1 byte en el espacio
    if (bytes + b > tope) { partes.push(actual); actual = ''; bytes = 0; }
    actual += ch; bytes += b;
  }
  partes.push(actual);
  return partes.map((p, i) => (i ? ' ' + p : p));
}

const sinGuiones = (f) => f.replace(/-/g, '');

// items: ItemFecha[] ({ clave, fecha, titulo, monto, detalle }). Eventos de día completo con alarma el día antes a `hora`.
export function generarRecordatoriosICS(items, { hora, hoy } = {}) {
  const h = /^(\d{2}):(\d{2})$/.exec(hora || '');
  const f = /^(\d{4})-(\d{2})-(\d{2})$/.exec(hoy || '');
  if (!h || !f || Number(h[1]) > 23 || Number(h[2]) > 59) throw new Error('Hora o fecha inválida para el recordatorio');
  const minutos = 1440 - (Number(h[1]) * 60 + Number(h[2]));
  const lineas = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Luka//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Luka$ pagos y cobros'];
  for (const it of items || []) {
    const resumen = `${it.titulo}${Number.isFinite(it.monto) ? ` · ${formatoPesos(it.monto)}` : ''}`;
    lineas.push(
      'BEGIN:VEVENT',
      `UID:luka-${String(it.clave).replace(/[^A-Za-z0-9-]/g, '-')}@luka`,
      `DTSTAMP:${sinGuiones(hoy)}T120000Z`,
      `DTSTART;VALUE=DATE:${sinGuiones(it.fecha)}`,
      `DTEND;VALUE=DATE:${sinGuiones(sumarDias(it.fecha, 1))}`,
      `SUMMARY:${esc(resumen)}`,
    );
    if (it.detalle) lineas.push(`DESCRIPTION:${esc(it.detalle)}`);
    lineas.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(resumen)}`, `TRIGGER:-PT${minutos}M`, 'END:VALARM', 'END:VEVENT');
  }
  lineas.push('END:VCALENDAR');
  return lineas.flatMap(doblar).join('\r\n') + '\r\n';
}
