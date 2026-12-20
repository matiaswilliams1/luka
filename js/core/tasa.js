// Tasa real por TIR. Módulo puro.
import { diasEntre } from './fechas.js';
import { cronograma, DIAS_PERIODO } from './prestamos.js';

// flujos: [{ dias, valor }] → tasa diaria (fracción) o null si no converge.
export function tir(flujos) {
  if (!Array.isArray(flujos) || flujos.length < 2) return null;
  const vpn = (r) => flujos.reduce((s, f) => s + f.valor * Math.pow(1 + r, -f.dias), 0);
  let lo = -0.99, hi = 1, flo = vpn(lo), fhi = vpn(hi);
  for (let i = 0; i < 60 && Number.isFinite(fhi) && flo * fhi > 0; i++) { hi *= 2; fhi = vpn(hi); }
  if (!Number.isFinite(flo) && flo !== Infinity && flo !== -Infinity) return null;
  if (Number.isNaN(flo) || Number.isNaN(fhi) || flo * fhi > 0) return null;
  for (let i = 0; i < 300 && hi - lo > 1e-15; i++) {
    const mid = (lo + hi) / 2, fm = vpn(mid);
    if (Number.isNaN(fm)) return null;
    if (fm === 0) return mid;
    if (flo * fm < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
  }
  return (lo + hi) / 2;
}

export function tasaReal(p) {
  const base = (p.entregado || 0) + (p.arrastre || 0);
  if (base <= 0 || p.porCompletar) return null;
  const cr = cronograma(p);
  if (!cr.length) return null;
  const flujos = [{ dias: 0, valor: -base }, ...cr.map((c) => ({ dias: diasEntre(p.fechaInicio, c.fecha), valor: c.monto }))];
  const d = tir(flujos);
  if (d === null) return null;
  return {
    diaria: d,
    porPeriodo: p.frecuencia === 'diaria' ? d : Math.pow(1 + d, DIAS_PERIODO[p.frecuencia] || 1) - 1,
    mensual: Math.pow(1 + d, 365 / 12) - 1,
    anual: Math.pow(1 + d, 365) - 1,
  };
}
