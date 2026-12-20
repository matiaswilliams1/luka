// Google Calendar: calendario propio «Luka$», sincronización idempotente (solo va de Luka$ a Calendar).
// Permiso mínimo: calendar.app.created (solo ve y toca el calendario que Luka$ crea).
import * as store from './store.js';
import * as auth from './auth.js';
import * as sync from './sync.js';
import { itemsFecha } from '../modulos/registro.js';
import { generarEventos, cuerpoEvento, planSincronizacion } from '../core/eventos.js';
import { hoy as hoyBogota, sumarDias } from '../core/fechas.js';

const BASE = 'https://www.googleapis.com/calendar/v3';
const DIAS = 60;
const ESPERA_CAMBIO = 20000; // 20 s después del último cambio
const ESPERA_MIN = 120000;   // máximo una vez cada 2 min
const CLAVE_ULTIMA = 'luka.calendario.ultima'; // solo de este celular o computador

let est = { tipo: 'apagado', ultima: null };
const oyentes = new Set();
let corriendo = null;
let repetir = false;
let temporizador = null;
let ultimaEjecucion = 0;
let iniciado = false;

try { est.ultima = localStorage.getItem(CLAVE_ULTIMA); } catch { /* sin almacenamiento */ }

const esGoogle = () => { try { return localStorage.getItem('luka.modo') === 'google'; } catch { return false; } };
const config = () => store.ajustes()?.calendario || { activo: false, calendarioId: null };

function fijarEstado(tipo, extra = {}) {
  est = { ...est, ...extra, tipo };
  for (const fn of [...oyentes]) {
    try { fn({ ...est }); } catch { /* un oyente roto no frena a los demás */ }
  }
}
export const estadoCalendario = () => ({ ...est });
export function suscribir(fn) { oyentes.add(fn); return () => oyentes.delete(fn); }

const errSinPermiso = () => Object.assign(new Error('Sin permiso de Calendar'), { tipo: 'sin-permiso' });
const errRed = () => Object.assign(new Error('Sin conexión con Google'), { status: 0 });

// Token vigente con permiso de Calendar, sin abrir ventanas (la renovación silenciosa conserva ambos permisos).
async function tokenCalendario() {
  if (!auth.tieneCalendario()) {
    let t = null;
    try { t = await auth.renovar({ interactivo: false }); } catch (e) { if (e?.status === 0) throw errRed(); }
    if (!t || !auth.tieneCalendario()) throw errSinPermiso();
  }
  return auth.token();
}

// Una llamada a Calendar. Devuelve la Response si es 2xx o si su estado está en `tolerar`; si no, lanza con .status.
async function llamar(metodo, ruta, cuerpo, tolerar = []) {
  let t = await tokenCalendario();
  for (let intento = 0; ; intento++) {
    let r;
    try {
      r = await fetch(BASE + ruta, {
        method: metodo,
        headers: { Authorization: 'Bearer ' + t, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
        body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      });
    } catch { throw errRed(); }
    if (r.ok || tolerar.includes(r.status)) return r;
    if (r.status === 401 && intento === 0) {
      let n = null;
      try { n = await auth.renovar({ interactivo: false }); } catch { /* se trata abajo */ }
      if (!n || !auth.tieneCalendario()) throw errSinPermiso();
      t = n;
      continue;
    }
    if (r.status === 401 || r.status === 403) {
      const motivo = await r.json().then((j) => j?.error?.errors?.[0]?.reason || '').catch(() => '');
      if (/rateLimit|quota/i.test(motivo)) throw Object.assign(new Error('Calendar pide esperar'), { status: 429 });
      throw errSinPermiso();
    }
    throw Object.assign(new Error('Calendar respondió ' + r.status), { status: r.status });
  }
}

function aMotivo(e) {
  if (e?.tipo === 'sin-permiso' || e?.tipo === 'sin_permiso_calendario' || e?.tipo === 'access_denied' || e?.tipo === 'popup_closed' || e?.tipo === 'popup_failed_to_open') return 'sin-permiso';
  if (e?.status === 0 || e?.tipo === 'timeout') return 'sin-conexion';
  return 'error';
}

async function existeCalendario(id) {
  const r = await llamar('GET', `/calendars/${encodeURIComponent(id)}`, null, [404, 410]);
  return r.ok;
}

async function crearCalendario() {
  const r = await llamar('POST', '/calendars', { summary: 'Luka$', description: 'Cobros y pagos de Luka$', timeZone: 'America/Bogota' });
  return (await r.json()).id;
}

// Toque del usuario: pide el permiso extra, crea el calendario y sincroniza.
export async function activar() {
  if (!esGoogle()) return { ok: false, motivo: 'local' };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, motivo: 'sin-conexion' };
  try {
    await auth.pedirPermisoCalendario();
    let id = config().calendarioId;
    if (!id || !(await existeCalendario(id))) id = await crearCalendario();
    await store.guardarAjustes({ calendario: { activo: true, calendarioId: id } });
  } catch (e) {
    if (e?.tipo !== 'sin-permiso' && e?.tipo !== 'sin_permiso_calendario') console.error('Activar Calendar:', e?.tipo || e?.status || 'error');
    return { ok: false, motivo: aMotivo(e) };
  }
  sincronizarCalendario();
  return { ok: true };
}

// La pantalla confirma antes. Borra el calendario «Luka$» en Google; los datos de Luka$ no se tocan.
export async function desactivar() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false };
  const id = config().calendarioId;
  let manual = false;
  try {
    if (id) {
      try {
        await llamar('DELETE', `/calendars/${encodeURIComponent(id)}`, null, [404, 410]);
      } catch (e) {
        if (aMotivo(e) !== 'sin-permiso') throw e;
        // El permiso se perdió: se intenta pedir de nuevo; si Google no lo da, se apaga igual y el calendario se borra a mano.
        try {
          await auth.pedirPermisoCalendario();
          await llamar('DELETE', `/calendars/${encodeURIComponent(id)}`, null, [404, 410]);
        } catch (e2) {
          if (aMotivo(e2) !== 'sin-permiso') throw e2;
          manual = true;
        }
      }
    }
    await store.guardarAjustes({ calendario: { activo: false, calendarioId: null } });
  } catch (e) {
    console.error('Apagar Calendar:', e?.tipo || e?.status || 'error');
    return { ok: false };
  }
  fijarEstado('apagado');
  return { ok: true, manual };
}

async function listarExistentes(id, hoy) {
  const desde = `${hoy}T00:00:00-05:00`;
  const hasta = `${sumarDias(hoy, DIAS + 1)}T00:00:00-05:00`;
  const out = [];
  let pagina = '';
  do {
    const q = new URLSearchParams({
      privateExtendedProperty: 'luka=1', timeMin: desde, timeMax: hasta, singleEvents: 'true', maxResults: '2500',
      fields: 'items(id,extendedProperties),nextPageToken',
    });
    if (pagina) q.set('pageToken', pagina);
    const j = await (await llamar('GET', `/calendars/${encodeURIComponent(id)}/events?${q}`)).json();
    for (const it of j.items || []) out.push({ id: it.id, h: it.extendedProperties?.private?.h || '' });
    pagina = j.nextPageToken || '';
  } while (pagina);
  return out;
}

async function escribir(id, ev, existe) {
  const ruta = `/calendars/${encodeURIComponent(id)}/events`;
  const cuerpo = cuerpoEvento(ev);
  if (existe) {
    const r = await llamar('PUT', `${ruta}/${ev.id}`, { ...cuerpo, status: 'confirmed' }, [404]);
    if (r.ok) return;
  }
  const r = await llamar('POST', ruta, cuerpo, [409]);
  if (r.status === 409) await llamar('PUT', `${ruta}/${ev.id}`, { ...cuerpo, status: 'confirmed' }); // existía borrado
}

// De a pocos a la vez para no pasar el límite de Calendar.
async function enLotes(lista, fn) {
  for (let i = 0; i < lista.length; i += 5) await Promise.all(lista.slice(i, i + 5).map(fn));
}

async function pasada() {
  const cal = config();
  if (!cal.activo || !cal.calendarioId) { fijarEstado('apagado'); return { tipo: 'apagado', creados: 0, actualizados: 0, borrados: 0 }; }
  const vacio = { creados: 0, actualizados: 0, borrados: 0 };
  if (!esGoogle()) { fijarEstado('local'); return { tipo: 'local', ...vacio }; }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { fijarEstado('sin-conexion'); return { tipo: 'sin-conexion', ...vacio }; }
  // Con Drive sin sincronizar, los datos de este celular o computador pueden estar atrasados y Calendar borraría avisos buenos.
  if (!['sincronizado', 'pendiente'].includes(sync.estado().tipo)) return { tipo: 'espera', ...vacio };
  fijarEstado('sincronizando');
  try {
    const hoy = hoyBogota();
    const datos = store.datos();
    const deseados = generarEventos(itemsFecha(datos, { desde: hoy, hasta: sumarDias(hoy, DIAS), hoy }), hoy, DIAS);
    let id = cal.calendarioId;
    let existentes;
    try {
      existentes = await listarExistentes(id, hoy);
    } catch (e) {
      if (e?.status !== 404 && e?.status !== 410) throw e;
      // Borraron el calendario «Luka$» a mano en Google: se crea de nuevo.
      id = await crearCalendario();
      await store.guardarAjustes({ calendario: { activo: true, calendarioId: id } });
      existentes = [];
    }
    const plan = planSincronizacion(deseados, existentes);
    await enLotes(plan.crear, (ev) => escribir(id, ev, false));
    await enLotes(plan.actualizar, (ev) => escribir(id, ev, true));
    await enLotes(plan.borrar, (eid) => llamar('DELETE', `/calendars/${encodeURIComponent(id)}/events/${eid}`, null, [404, 410]));
    const ultima = new Date().toISOString();
    try { localStorage.setItem(CLAVE_ULTIMA, ultima); } catch { /* sin almacenamiento */ }
    fijarEstado('ok', { ultima });
    return { tipo: 'ok', creados: plan.crear.length, actualizados: plan.actualizar.length, borrados: plan.borrar.length };
  } catch (e) {
    const tipo = aMotivo(e);
    console.error('Sincronizar Calendar:', e?.tipo || e?.status || 'error');
    fijarEstado(tipo);
    return { tipo, ...vacio };
  }
}

// Nunca dos a la vez: si llega otra mientras corre, se encadena una sola más.
export async function sincronizarCalendario() {
  if (corriendo) { repetir = true; return corriendo; }
  ultimaEjecucion = Date.now();
  corriendo = (async () => {
    try {
      let r = await pasada();
      while (repetir) { repetir = false; r = await pasada(); }
      return r;
    } finally { corriendo = null; }
  })();
  return corriendo;
}

function programar() {
  if (!esGoogle() || !config().activo) return;
  clearTimeout(temporizador);
  const espera = Math.max(ESPERA_CAMBIO, ultimaEjecucion + ESPERA_MIN - Date.now());
  temporizador = setTimeout(() => { sincronizarCalendario(); }, espera);
}

export function iniciar() {
  if (iniciado || typeof window === 'undefined') return;
  iniciado = true;
  store.suscribir(({ tipo }) => { if (tipo !== 'carga') programar(); });
  window.addEventListener('online', programar);
  let anterior = sync.estado().tipo;
  sync.suscribir((s) => {
    if (s.tipo === 'sincronizado' && anterior !== 'sincronizado') programar();
    anterior = s.tipo;
  });
  programar();
}
