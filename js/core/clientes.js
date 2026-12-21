// Todo lo que debe un cliente: préstamos, ventas a crédito y servicios por cobrar. Puro, sin pantalla.
import { estadoPrestamo } from './prestamos.js';

const TITULOS = ['don', 'doña', 'dona', 'dr', 'dra', 'sr', 'sra', 'señor', 'señora', 'senor', 'senora'];
/** Palabra para saludar: «Doña Rosa» si empieza por un tratamiento, si no la primera palabra. */
export function nombreSaludo(nombre) {
  const [a = '', b] = String(nombre || '').trim().split(/\s+/);
  return b && TITULOS.includes(a.replace(/\.$/, '').toLowerCase()) ? `${a} ${b}` : a;
}

const vivos = (l) => (l || []).filter((x) => x && !x.deleted);
const suma = (l, k) => l.reduce((s, x) => s + x[k], 0);

/** { prestamos, ventas, servicios, totalPrestamos, totalVentas, totalServicios, total } */
export function loQueDebe(datos, clienteId, hoy) {
  const prestamos = []; const ventas = [];
  const movs = vivos(datos.movInventario); const productos = vivos(datos.productos);
  for (const p of vivos(datos.prestamos)) {
    if (p.clienteId !== clienteId || (p.estado && p.estado !== 'activo')) continue;
    const est = estadoPrestamo(p, datos.pagos || [], hoy);
    if (est.cerrado || !(est.saldo > 0)) continue;
    if (p.origen === 'venta') {
      const m = movs.find((x) => x.id === p.ventaId);
      const prod = m && productos.find((x) => x.id === m.productoId);
      ventas.push({ id: p.id, saldo: est.saldo, texto: prod?.nombre || m?.nota || 'Venta a crédito' });
    } else prestamos.push({ id: p.id, saldo: est.saldo, aCobrarHoy: est.aCobrarHoy });
  }
  const servicios = vivos(datos.serviciosPrestados)
    .filter((s) => s.clienteId === clienteId && s.estado === 'por-cobrar' && s.valor > 0)
    .map((s) => ({ id: s.id, valor: s.valor, descripcion: s.descripcion || 'Servicio', fechaVence: s.fechaVence || null }));
  const totalPrestamos = suma(prestamos, 'saldo'); const totalVentas = suma(ventas, 'saldo'); const totalServicios = suma(servicios, 'valor');
  return { prestamos, ventas, servicios, totalPrestamos, totalVentas, totalServicios, total: totalPrestamos + totalVentas + totalServicios };
}
