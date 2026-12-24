// Accesos a un toque (puro): catálogo en orden fijo —para que nada cambie de sitio— y cuáles son los ocho de cada quien.
// Las claves de anotar son las mismas que cada módulo declara en `registrar`.
const c = (clave, tipo, texto, icono) => ({ clave, tipo, texto, icono });
export const CATALOGO = [
  c('servicio', 'anotar', 'Nuevo trabajo', 'trabajo-nuevo'),
  c('compra-tarjeta', 'anotar', 'Compré\u00a0con tarjeta', 'compra-tarjeta'),
  c('pago-tarjeta', 'anotar', 'Pagué tarjeta', 'pago-tarjeta'),
  c('transferencia', 'anotar', 'Pasé plata', 'transferencia'),
  c('pago-deuda', 'anotar', 'Pagué deuda', 'pago-deuda'),
  c('aporte-meta', 'anotar', 'Ahorré', 'ahorro'),
  c('comision', 'anotar', 'Comisión', 'comision'),
  c('venta', 'anotar', 'Vendí', 'venta'),
  c('compra', 'anotar', 'Compré mercancía', 'mercancia'),
  c('fiado-rapido', 'anotar', 'Fié', 'fiado'),
  c('abono-fiado', 'anotar', 'Me abonaron', 'ingreso'),
  c('cobro', 'anotar', 'Cobré cuota', 'cobro'),
  c('prestamo', 'anotar', 'Presté', 'prestamos'),
  c('pago-equipo', 'anotar', 'Pagué al equipo', 'equipo'),
  c('cuadrar', 'anotar', 'Revisar saldos', 'cuadrar'),
  c('tarjetas', 'ver', 'Tarjetas', 'tarjeta'),
  c('movimientos', 'ver', 'Movimientos', 'movimientos'),
  c('clientes', 'ver', 'Clientes', 'clientes'),
  c('metas', 'ver', 'Metas', 'metas'),
  c('fijos', 'ver', 'Gastos fijos', 'fijos'),
  c('reportes', 'ver', 'Reportes', 'reportes'),
  c('agenda', 'ver', 'Por pagar', 'calendario'),
];
export const MAX_ATAJOS = 8;

/** Cuántos registros vivos hay de cada cosa que se anota. */
export function usos(d) {
  const vivos = (col) => (d[col] || []).filter((x) => !x.deleted);
  const prestamos = vivos('prestamos');
  const fiados = new Set(prestamos.filter((p) => p.fiado || p.origen === 'venta').map((p) => p.id));
  const inv = vivos('movInventario');
  return {
    servicio: vivos('serviciosPrestados').length,
    'compra-tarjeta': vivos('comprasTarjeta').length,
    'pago-tarjeta': vivos('pagosTarjeta').length,
    transferencia: vivos('movimientos').filter((m) => m.tipo === 'transferencia').length,
    'pago-deuda': vivos('pagosDeuda').length,
    'aporte-meta': vivos('aportesMeta').length,
    comision: vivos('comisiones').length,
    venta: inv.filter((m) => m.tipo === 'venta').length,
    compra: inv.filter((m) => m.tipo === 'compra').length,
    'fiado-rapido': fiados.size,
    'abono-fiado': vivos('pagos').filter((g) => fiados.has(g.prestamoId)).length,
    cobro: vivos('pagos').filter((g) => !fiados.has(g.prestamoId)).length,
    prestamo: prestamos.length - fiados.size,
    'pago-equipo': vivos('pagosEquipo').length,
    cuadrar: vivos('cierres').length,
  };
}

/** Las `n` cosas de anotar más usadas (si faltan, las primeras del catálogo), en el orden del catálogo. */
export function anotarMasUsados(d, disponibles, n) {
  const cuenta = usos(d);
  const dosCuentas = (d.cuentas || []).filter((x) => !x.deleted && !x.archivada).length > 1; // con una sola no hay a dónde pasar plata
  const hay = CATALOGO.filter((x) => x.tipo === 'anotar' && disponibles.includes(x.clave) && (dosCuentas || x.clave !== 'transferencia'));
  // Se compara por escalones (3, 9, 21, 45…): un registro de más no le cambia a nadie los botones de sitio.
  const peso = (x) => Math.floor(Math.log2((cuenta[x.clave] || 0) / 3 + 1));
  const top = new Set([...hay].sort((a, b) => peso(b) - peso(a)).slice(0, n));
  return hay.filter((x) => top.has(x)).map((x) => x.clave);
}

/** Las claves de los ocho accesos: los que la persona escogió o, si no, cuatro de anotar y cuatro de ver. */
export function atajosDe(d, disponibles) {
  const enOrden = (claves) => CATALOGO.filter((x) => claves.includes(x.clave) && disponibles.includes(x.clave)).map((x) => x.clave);
  const propios = enOrden(d.ajustes?.atajos || []);
  if (propios.length) return propios.slice(0, MAX_ATAJOS);
  return [...anotarMasUsados(d, disponibles, 4), ...enOrden(CATALOGO.filter((x) => x.tipo === 'ver').map((x) => x.clave)).slice(0, 4)];
}
