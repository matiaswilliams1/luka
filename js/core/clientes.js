// Todo lo que debe un cliente: préstamos, ventas a crédito y servicios por cobrar. Puro, sin pantalla.
import { estadoPrestamo } from './prestamos.js';
import { formatoPesos } from './dinero.js';
import { formatoCorto } from './fechas.js';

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

/** 'https://wa.me/57XXXXXXXXXX?text=...' o null si el número no sirve. */
export function enlaceWhatsApp(telefono, texto) {
  const d = String(telefono || '').replace(/\D/g, '');
  let n = null;
  if (d.length === 10 && d.startsWith('3')) n = '57' + d;
  else if (d.length === 12 && d.startsWith('57')) n = d;
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(texto || '')}` : null;
}

export function textoRecordatorio({ nombre, cuota, saldo, fecha, hoy: hoyF }) {
  const primero = nombreSaludo(nombre);
  const cuando = !fecha || !hoyF || fecha === hoyF ? 'de hoy' : fecha < hoyF ? `que venció el ${formatoCorto(fecha)}` : `que vence el ${formatoCorto(fecha)}`;
  return `Hola ${primero}, te recuerdo tu cuota de ${formatoPesos(cuota)} ${cuando}. Saldo pendiente: ${formatoPesos(saldo)}. ¡Gracias!`;
}

/** Fecha de la cuota que se cobra: la más vieja sin pagar, o la próxima. */
export function fechaDeCobro(est, hoyF) {
  return est.cuotas.find((q) => q.estado === 'vencida' || q.estado === 'hoy')?.fecha || est.proximaCuota?.fecha || hoyF;
}

/** Cobros pendientes de un cliente que no son préstamos: servicios por cobrar y servicios mensuales. */
export function cobrosDelCliente(datos, clienteId) {
  const servicios = vivos(datos.serviciosPrestados)
    .filter((s) => s.clienteId === clienteId && s.estado === 'por-cobrar' && s.valor > 0)
    .map((s) => ({ id: s.id, valor: s.valor, descripcion: s.descripcion || 'Servicio' }));
  const recurrentes = vivos(datos.recurrentes)
    .filter((r) => r.tipo === 'servicio' && r.clienteId === clienteId && r.valor > 0 && r.activo !== false)
    .map((r) => ({ id: r.id, nombre: r.nombre || 'Servicio mensual', valor: r.valor }));
  return { servicios, recurrentes, total: suma(servicios, 'valor') + suma(recurrentes, 'valor') };
}
