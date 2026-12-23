// El reloj de Inicio: qué bolitas van en el aro, dónde y de qué tamaño. Puro: no toca la pantalla ni los datos.
import { diasEntre } from './fechas.js';

const VUELTA = 30, MAXIMO = 16, SEPARA = 17; // días de una vuelta, bolitas que caben y grados mínimos entre dos: que el dedo no toque la vecina

/** Lo del mismo día y el mismo tipo va en una sola bolita. Lo vencido y lo de hoy queda arriba, a las doce. */
export function bolitas(cosas, hoy) {
  const dia = (x) => Math.min(VUELTA - 1, Math.max(0, diasEntre(hoy, x.fecha)));
  let grupos;
  for (let paso = 1; ; paso++) { // si no caben, se juntan días vecinos
    const m = new Map();
    for (const x of cosas) { const k = `${Math.floor(dia(x) / paso)} ${x.tipo}`; if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
    grupos = [...m.values()];
    if (grupos.length <= MAXIMO) break;
  }
  const mayor = Math.max(1, ...grupos.map((g) => g.reduce((s, x) => s + x.monto, 0)));
  const b = grupos.map((cs) => {
    const monto = cs.reduce((s, x) => s + x.monto, 0);
    return { tipo: cs[0].tipo, cosas: cs, monto, angulo: cs.reduce((s, x) => s + dia(x), 0) / cs.length * 360 / VUELTA, tam: Math.round(20 + 24 * Math.sqrt(Math.max(0, monto) / mayor)) };
  }).sort((x, y) => x.angulo - y.angulo);
  for (let vez = 0; vez < 90 && b.length > 1; vez++) {
    b.forEach((x, i) => {
      const y = b[(i + 1) % b.length], falta = SEPARA - (y.angulo - x.angulo + (i + 1 === b.length ? 360 : 0));
      if (falta > 0) { x.angulo -= falta / 2; y.angulo += falta / 2; }
    });
  }
  return b;
}
