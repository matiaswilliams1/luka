// Fechas de negocio ('AAAA-MM-DD', hora de Bogotá). Módulo puro.
export const ZONA = 'America/Bogota';
export const NOMBRES_DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const FMT_DIA = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' });
const FMT_HORA = new Intl.DateTimeFormat('en-GB', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

const aUTC = (f) => { const [y, m, d] = f.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const deUTC = (ms) => new Date(ms).toISOString().slice(0, 10);

export function hoy(ahora = new Date()) { return FMT_DIA.format(ahora); }
export function horaBogota(ahora = new Date()) { return FMT_HORA.format(ahora); }
/** '20:00' → '8:00 p. m.' */
export function formatoHora(h) { const n = Number(h.slice(0, 2)); return `${n % 12 || 12}${h.slice(2)} ${n < 12 ? 'a' : 'p'}. m.`; }

export function esFechaValida(f) {
  if (typeof f !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(f)) return false;
  return deUTC(aUTC(f)) === f;
}

export function sumarDias(f, n) { return deUTC(aUTC(f) + n * 86400000); }

export function sumarMeses(f, n) {
  const [y, m, d] = f.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  const ya = Math.floor(total / 12), ma = total % 12;
  const ultimo = new Date(Date.UTC(ya, ma + 1, 0)).getUTCDate();
  return deUTC(Date.UTC(ya, ma, Math.min(d, ultimo)));
}

export function diasEntre(a, b) { return Math.round((aUTC(b) - aUTC(a)) / 86400000); }
export function diaSemana(f) { return new Date(aUTC(f)).getUTCDay(); }
export function compararFechas(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

// En pantalla: «hoy», «mañana» o la fecha completa «29 dic 2026».
export function formatoCorto(f, ref = hoy()) {
  const d = diasEntre(ref, f);
  if (d === 0) return 'hoy';
  if (d === 1) return 'mañana';
  const [a, m, dia] = f.split('-');
  return `${Number(dia)} ${MESES_CORTOS[Number(m) - 1]} ${a}`;
}
export const formatoFecha = formatoCorto;
export const mayus = (t) => t.charAt(0).toUpperCase() + t.slice(1);
// Con la preposición: «el 29 dic 2026», pero «hoy» a secas; «de hoy», «a mañana».
const conPreposicion = (prep, ante) => (f, ref) => { const t = formatoCorto(f, ref); return /^\d/.test(t) ? `${prep} ${t}` : `${ante}${t}`; };
export const conEl = conPreposicion('el', '');
export const conDel = conPreposicion('del', 'de ');
export const conAl = conPreposicion('al', 'a ');

export const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** La de los mensajes: «29 de diciembre de 2026». Al enviar, alEnviar() la vuelve «hoy» o «mañana» si toca. */
export function fechaLarga(f) { const [a, m, d] = f.split('-'); return `${Number(d)} de ${MESES_LARGOS[Number(m) - 1]} de ${a}`; }

/** Saludo según la hora de Colombia. */
export function saludo(ahora = new Date()) {
  const h = Number(horaBogota(ahora).slice(0, 2));
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
}

const FECHA_EN_TEXTO = new RegExp(`(?<![\\p{L}\\d])(?:(el|del|al) )?(\\d{1,2}) de (${MESES_LARGOS.join('|')}) de (\\d{4})`, 'giu');
const HOY_CON = { el: '', del: 'de ', al: 'a ' };
/** Pone un mensaje al día del momento en que se envía: el saludo y «hoy» o «mañana». */
export function alEnviar(texto, ahora = new Date()) {
  const ref = hoy(ahora);
  return String(texto)
    .replace(/^(Hola|Buenos días|Buenas tardes|Buenas noches)(?=[,\s]|$)/, saludo(ahora))
    .replace(FECHA_EN_TEXTO, (todo, prep, d, mes, a) => {
      const f = `${a}-${String(MESES_LARGOS.indexOf(mes.toLowerCase()) + 1).padStart(2, '0')}-${d.padStart(2, '0')}`;
      const n = diasEntre(ref, f);
      if (n !== 0 && n !== 1) return todo;
      const t = (prep ? HOY_CON[prep.toLowerCase()] : '') + (n === 0 ? 'hoy' : 'mañana');
      return prep && prep[0] !== prep[0].toLowerCase() ? t[0].toUpperCase() + t.slice(1) : t;
    });
}

export function formatoRelativo(f, hoyF) {
  const d = diasEntre(hoyF, f);
  return d === -1 ? 'ayer' : conEl(f, hoyF);
}
