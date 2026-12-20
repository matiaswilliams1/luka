// PURO. Eventos de Google Calendar: ids estables, cuerpo del evento y plan de sincronización.
import { formatoPesos } from './dinero.js';
import { sumarDias, compararFechas } from './fechas.js';

// Id de Google: solo 0-9 a-v (base32hex). El hex de los bytes UTF-8 de la clave cumple y es determinista.
export function idEvento(clave) {
  let h = '';
  for (const b of new TextEncoder().encode(String(clave))) h += b.toString(16).padStart(2, '0');
  return 'lk' + h;
}

// FNV-1a de 32 bits en hex (8 caracteres).
export function hashTexto(s) {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(String(s))) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function generarEventos(items, hoy, dias = 60) {
  const limite = sumarDias(hoy, dias);
  const vistos = new Map();
  for (const it of items || []) {
    if (!it || !it.enCalendario) continue;
    if (compararFechas(it.fecha, hoy) < 0 || compararFechas(it.fecha, limite) > 0) continue;
    const titulo = `${it.titulo} ${formatoPesos(it.monto)}`;
    const id = idEvento(it.clave);
    vistos.set(id, { id, clave: it.clave, fecha: it.fecha, titulo, hash: hashTexto(it.fecha + '|' + titulo) });
  }
  return [...vistos.values()];
}

// Evento de 8:00 a 8:15 (Bogotá) con aviso emergente al empezar. Sin cédula, teléfono ni notas.
export function cuerpoEvento(ev) {
  return {
    id: ev.id,
    summary: ev.titulo,
    description: 'Creado por Luka$.',
    start: { dateTime: `${ev.fecha}T08:00:00-05:00`, timeZone: 'America/Bogota' },
    end: { dateTime: `${ev.fecha}T08:15:00-05:00`, timeZone: 'America/Bogota' },
    transparency: 'transparent',
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] },
    extendedProperties: { private: { luka: '1', h: ev.hash } },
  };
}

export function planSincronizacion(deseados, existentes) {
  const hay = new Map((existentes || []).map((e) => [e.id, e.h]));
  const quiero = new Set();
  const crear = [];
  const actualizar = [];
  for (const ev of deseados || []) {
    quiero.add(ev.id);
    if (!hay.has(ev.id)) crear.push(ev);
    else if (hay.get(ev.id) !== ev.hash) actualizar.push(ev);
  }
  const borrar = [...hay.keys()].filter((id) => !quiero.has(id));
  return { crear, actualizar, borrar };
}
