// Luka$ — archivo .ics del recordatorio diario (puro, sin imports).
// Bogotá = UTC−5 fijo (sin horario de verano).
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
