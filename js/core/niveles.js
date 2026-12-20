// XP y niveles (pieza M). Módulo puro.
export const NIVELES = [ // [desde XP, nombre, emoji]
  [0, 'Alcancía', '🐷'], [100, 'Monedita', '🪙'], [300, 'Billetico', '💵'], [600, 'Ahorrador juicioso', '📒'], [1000, 'Ahorro experto', '💎'],
  [1600, 'Tendero de barrio', '🏪'], [2500, 'Negociante de plaza', '🤝'], [4000, 'Duro de las finanzas', '💪'], [6000, 'Capitán de las lucas', '🦾'], [9000, 'Leyenda Luka$', '👑'],
];

export const COLECCIONES_XP = ['cuentas', 'clientes', 'prestamos', 'pagos', 'movimientos', 'recurrentes', 'productos', 'movInventario', 'serviciosPrestados', 'comisiones', 'deudas', 'pagosDeuda', 'tarjetas', 'comprasTarjeta', 'pagosTarjeta', 'metas', 'aportesMeta'];

const vivos = (l) => (l || []).filter((x) => !x.deleted).length;

// 10 por día con actividad + 2 por registro + 50 por logro.
export function calcularXP(datos) {
  let registros = 0;
  for (const c of COLECCIONES_XP) registros += vivos(datos[c]);
  return 10 * vivos(datos.actividad) + 2 * registros + 50 * vivos(datos.logros);
}

export function nivelDe(xp) {
  const x = Math.max(0, Number(xp) || 0);
  let i = 0;
  while (i + 1 < NIVELES.length && x >= NIVELES[i + 1][0]) i++;
  const desde = NIVELES[i][0];
  const hasta = i + 1 < NIVELES.length ? NIVELES[i + 1][0] : null;
  return {
    nivel: i + 1, nombre: NIVELES[i][1], emoji: NIVELES[i][2], desde, hasta,
    progreso: hasta === null ? 1 : (x - desde) / (hasta - desde),
  };
}
