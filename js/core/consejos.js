// Luka$ — alertas automáticas para Reportes (pieza E). Módulo puro.
import { sumarDias, sumarMeses } from './fechas.js';
import { estadoPrestamo } from './prestamos.js';
import { formatoPesos } from './dinero.js';

const nCliente = (n) => `${n} ${n === 1 ? 'cliente atrasado' : 'clientes atrasados'}`;

function finDeMes(primeroDeMes) { return sumarDias(sumarMeses(primeroDeMes, 1), -1); }

function gastoPorCategoria(trans, desde, hasta) {
  const m = new Map();
  for (const t of trans) {
    if (t.tipo === 'gasto' && t.categoriaId && t.fecha >= desde && t.fecha <= hasta) m.set(t.categoriaId, (m.get(t.categoriaId) || 0) + t.valor);
  }
  return m;
}

export function consejosBase(datos, hoy, { transacciones = [], activos = new Set() } = {}) {
  const res = [];
  const trans = (transacciones || []).filter((t) => t.origen !== 'pagosDeuda' && t.origen !== 'tarjetas' && t.origen !== 'equipo'); // X18: ni los intereses ni la parte del equipo son un gasto que se elija

  // Gasto que sube vs el mes pasado a esta misma fecha
  const primero = `${hoy.slice(0, 7)}-01`;
  const primeroPrev = sumarMeses(primero, -1);
  const diaHoy = Number(hoy.slice(8, 10));
  const topePrev = Math.min(diaHoy, Number(finDeMes(primeroPrev).slice(8, 10)));
  const hastaPrev = `${primeroPrev.slice(0, 8)}${String(topePrev).padStart(2, '0')}`;
  const actual = gastoPorCategoria(trans, primero, hoy);
  const previo = gastoPorCategoria(trans, primeroPrev, hastaPrev);
  const cats = new Map((datos?.categorias || []).map((c) => [c.id, c]));
  for (const [id, val] of actual) {
    const prev = previo.get(id) || 0;
    if (prev >= 50000 && val >= prev * 1.3) {
      const c = cats.get(id);
      const pct = Math.round((val / prev - 1) * 100);
      res.push({
        id: `gasto-sube-${id}`, tono: 'alerta', emoji: '📈',
        texto: `Este mes llevas ${pct} % más en ${c ? `${c.emoji} ${c.nombre}` : 'una categoría'} que el mes pasado a esta fecha`,
        ruta: 'reportes', prioridad: 2,
      });
    }
  }

  // Clientes atrasados
  if (activos.has('prestamos')) {
    const clientes = new Set();
    for (const p of datos?.prestamos || []) {
      if (p.deleted || p.estado !== 'activo') continue;
      if (p.origen === 'venta' && !activos.has('compraventa')) continue;
      const est = estadoPrestamo(p, datos.pagos || [], hoy);
      if (est.vencido > 0 || est.estado === 'en-mora') clientes.add(p.clienteId);
    }
    if (clientes.size > 0) {
      res.push({ id: 'clientes-atrasados', tono: 'peligro', emoji: '⏰', texto: `Tienes ${nCliente(clientes.size)}`, ruta: 'prestamos', prioridad: 3 });
    }
  }

  // Gastos hormiga de los últimos 7 días
  const desde7 = sumarDias(hoy, -6);
  const hormiga = trans.filter((t) => t.tipo === 'gasto' && t.valor <= 15000 && t.fecha >= desde7 && t.fecha <= hoy)
    .reduce((s, t) => s + t.valor, 0);
  if (hormiga >= 100000) {
    res.push({ id: 'hormiga-semana', tono: 'info', emoji: '🐜', texto: `Esta semana se te fueron ${formatoPesos(hormiga)} en gastos pequeños`, ruta: 'reportes', prioridad: 1 });
  }
  return res;
}
