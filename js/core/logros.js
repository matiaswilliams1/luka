// Motor de logros y logros base (pieza M). Módulo puro: ninguna regla lanza hacia afuera.
import { calcularRacha } from './racha.js';
import { estadoPrestamo } from './prestamos.js';
import { sumarDias } from './fechas.js';

export const UMBRAL_HORMIGA = 15000; // gasto «hormiga» <= $15.000 (mismo valor en consejos.js)

const vivos = (l) => (l || []).filter((x) => !x.deleted);

// Último mes calendario completo: { desde, hasta } (hoy 2026-12-20 → 2026-11-01..2026-11-30)
function mesPasado(hoy) {
  const hasta = sumarDias(`${hoy.slice(0, 7)}-01`, -1);
  return { desde: `${hasta.slice(0, 7)}-01`, hasta };
}

// Préstamos activos a esa fecha, con su estado calculado a esa fecha.
function activosA(datos, fecha) {
  const pagos = vivos(datos.pagos);
  return vivos(datos.prestamos)
    .filter((p) => p.estado === 'activo' && !p.porCompletar && p.fechaInicio <= fecha)
    .map((p) => estadoPrestamo(p, pagos, fecha))
    .filter((e) => e.saldo > 0);
}

export const LOGROS_BASE = [
  { id: 'primer-paso', emoji: '👣', nombre: 'Primer paso', descripcion: 'Registra tu primera actividad en Luka$.',
    cumple: (d) => vivos(d.actividad).length > 0 },
  { id: 'racha-7', emoji: '🔥', nombre: 'Una semana en llamas', descripcion: 'Registra algo 7 días seguidos.',
    cumple: (d, hoy) => calcularRacha(vivos(d.actividad).map((a) => a.id), hoy).record >= 7 },
  { id: 'racha-30', emoji: '🏆', nombre: 'Constancia de campeón', descripcion: 'Registra algo 30 días seguidos.',
    cumple: (d, hoy) => calcularRacha(vivos(d.actividad).map((a) => a.id), hoy).record >= 30 },
  { id: 'sin-hormiga', emoji: '🐜', nombre: 'Mes sin gastos hormiga', descripcion: 'Un mes completo, con al menos 10 gastos, sin ninguno de $15.000 o menos.',
    cumple: (d, hoy) => {
      const { desde, hasta } = mesPasado(hoy);
      const g = vivos(d.movimientos).filter((m) => m.tipo === 'gasto' && m.fecha >= desde && m.fecha <= hasta);
      return g.length >= 10 && g.every((m) => m.valor > UMBRAL_HORMIGA);
    } },
  { id: 'cartera-al-dia', emoji: '💯', nombre: 'Cartera al día', modulo: 'prestamos', descripcion: 'Terminar un mes con 3 o más préstamos activos y ninguno atrasado.',
    cumple: (d, hoy) => {
      const a = activosA(d, mesPasado(hoy).hasta);
      return a.length >= 3 && a.every((e) => e.vencido === 0);
    } },
  { id: 'cero-mora', emoji: '😇', nombre: 'Cero mora', modulo: 'prestamos', descripcion: 'Terminar un mes con 3 o más préstamos activos y ninguno en mora.',
    cumple: (d, hoy) => {
      const a = activosA(d, mesPasado(hoy).hasta);
      return a.length >= 3 && a.every((e) => e.moraCausada === 0 && e.estado !== 'en-mora');
    } },
  { id: 'prestamo-cobrado', emoji: '🤝', nombre: 'Préstamo cobrado', modulo: 'prestamos', descripcion: 'Cobra completo un préstamo.',
    cumple: (d, hoy) => {
      const pagos = vivos(d.pagos);
      return vivos(d.prestamos).some((p) => !p.porCompletar && p.totalDevolver > 0 && p.estado === 'activo' && estadoPrestamo(p, pagos, hoy).estado === 'pagado');
    } },
  { id: 'primera-meta', emoji: '🎯', nombre: 'Meta cumplida', modulo: 'metas', descripcion: 'Cumple tu primera meta de ahorro.',
    cumple: (d) => vivos(d.metas).some((m) => m.estado === 'cumplida') },
];

// ids que cumplen y aún no están desbloqueados.
export function evaluarLogros(defs, datos, hoy) {
  const ya = new Set(vivos(datos.logros).map((l) => l.id));
  const nuevos = [];
  for (const def of defs || []) {
    if (!def || ya.has(def.id) || nuevos.includes(def.id)) continue;
    try { if (def.cumple(datos, hoy)) nuevos.push(def.id); } catch { /* una regla rota no frena a las demás */ }
  }
  return nuevos;
}
