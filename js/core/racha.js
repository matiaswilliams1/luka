// Racha de días registrando. Módulo puro.
import { sumarDias, esFechaValida } from './fechas.js';

export function calcularRacha(fechas, hoy) {
  const set = new Set((fechas || []).filter(esFechaValida));
  const orden = [...set].sort();
  let record = 0, run = 0, previa = null;
  for (const f of orden) {
    run = previa && sumarDias(previa, 1) === f ? run + 1 : 1;
    if (run > record) record = run;
    previa = f;
  }
  const hoyRegistrado = set.has(hoy);
  let fin = hoyRegistrado ? hoy : (set.has(sumarDias(hoy, -1)) ? sumarDias(hoy, -1) : null);
  let actual = 0;
  while (fin && set.has(fin)) { actual++; fin = sumarDias(fin, -1); }
  return { actual, record: Math.max(record, actual), hoyRegistrado };
}
