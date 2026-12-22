// Luka$ — consejos y alertas automáticas (pieza E). Módulo puro.
import { diasEntre, sumarDias, sumarMeses } from './fechas.js';
import { estadoPrestamo } from './prestamos.js';
import { formatoPesos } from './dinero.js';

export const TIPS = [
  'Anota cada gasto el mismo día: lo que no se anota se olvida y es justo lo que más se escapa.',
  'Antes de comprar algo que no necesitas, espera 24 horas. Muchas veces las ganas se pasan solas.',
  'Separa primero tu ahorro y gasta lo que sobra, no al revés. Ahorrar al final casi nunca funciona.',
  'Un fondo de emergencia de tres meses de gastos te evita endeudarte cuando llega una sorpresa.',
  'Paga primero la deuda que cobra más interés: es la que más plata te quita cada mes.',
  'Pagar solo el mínimo de la tarjeta es la forma más cara de financiarte. Paga el total cuando puedas.',
  'Revisa tus suscripciones cada tres meses. Cancela las que no usaste en el último mes.',
  'Los gastos pequeños y diarios (el tinto, el domicilio) sumados pesan más que una compra grande.',
  'Si un cliente se atrasa, escríbele pronto y con cordialidad. Entre más tarde, más difícil cobrar.',
  'Pon una fecha a cada meta. Una meta sin fecha es solo un deseo.',
  'Separa tu plata personal de la del negocio. Así sabes de verdad cuánto gana cada uno.',
  'Cobra el mismo día en que prometes cobrar: la constancia crea buena fama de pagador y de cobrador.',
  'No mezcles préstamos a amigos con tu dinero de emergencia: presta solo lo que podrías perder.',
  'Revisa tu patrimonio una vez al mes. Si sube, vas bien; si baja, mira en qué se fue.',
  'Cuando recibas un ingreso extra, destina una parte a deudas y otra a ahorro antes de gastarlo.',
  'Compara el precio por unidad, no el precio total: lo grande no siempre es lo más barato.',
  'Un presupuesto no te quita libertad: te dice cuánto puedes gastar sin culpa.',
  'Si vendes productos, revisa tu inventario seguido: la mercancía parada es plata dormida.',
  'Pon precio a tu tiempo. Si tu servicio no cubre tus gastos y tu ganancia, súbele el precio.',
  'Paga tus cuotas unos días antes de la fecha límite: evitas mora y sustos por demoras del banco.',
  'Cuando uses la tarjeta, piensa si pagarías esa compra con efectivo hoy. Si no, mejor espera.',
  'Anota también las comisiones y los pagos pendientes: lo que no se cobra no cuenta como ganancia.',
  'Una racha de registro de 30 días forma el hábito. Un minuto al día es suficiente.',
  'Antes de pedir un crédito, calcula la cuota y mira si tu flujo mensual la aguanta con holgura.',
  'Tasa baja no siempre es mejor crédito: mira también cuotas de manejo, seguros y el total a pagar.',
  'Revisa el extracto de la tarjeta cada mes: es común encontrar cobros que no reconoces.',
  'Ahorrar poco pero seguido le gana a ahorrar mucho una sola vez. Empieza con lo que puedas.',
  'Los gastos fijos (arriendo, servicios) son tu piso: conoce su total y cúbrelo primero cada mes.',
  'Si te cuesta ahorrar, programa un recordatorio el día que te pagan. Mover plata ese día ayuda mucho.',
  'Celebra tus logros pequeños: saldar una deuda o cumplir una meta es motivo para seguir.',
  'Ten siempre algo de efectivo y una cuenta digital: así no dependes de una sola forma de pago.',
  'Anota cada abono el mismo día que te lo hacen: así siempre sabes cuánto te deben de verdad.',
  'Deja claro desde el principio cuánto se presta, cuándo se paga y cuánto es la cuota. Lo claro no se discute.',
  'Un recordatorio amable un día antes de la cuota evita muchos atrasos.',
  'Si alguien no puede pagar hoy, pregunta cuándo sí puede y anótalo: una nueva fecha clara vale más que una molestia.',
  'Presta solo a quien conoces o puedes ubicar, y nunca más de lo que podrías perder.',
];

// Cada tip se muestra solo a quien le sirve: por posición en TIPS.
const T_DEUDA = new Set([4, 5, 14, 19, 20, 23, 24, 25]); // hablan de deudas o tarjetas
const T_TARJETA = new Set([5, 20, 25]);
const T_NEGOCIO = new Set([10, 17, 18, 21]); // negocio, inventario, servicios, comisiones
const T_COBRO = new Set([8, 11, 12, 31, 32, 33, 34, 35]);

/** Tips que le sirven a esta persona. Sin datos, todos. */
export function tipsParaPerfil(datos, activos) {
  if (!datos || !activos) return TIPS.map((t, i) => i);
  const vivo = (l) => (l || []).some((x) => !x.deleted && x.estado !== 'cerrada' && x.estado !== 'pagada');
  const deudas = vivo(datos.deudas), tarjetas = (datos.tarjetas || []).some((x) => !x.deleted);
  const cobra = activos.has('prestamos');
  const negocio = ['compraventa', 'servicios', 'comisiones'].some((m) => activos.has(m));
  const solo = cobra && !negocio && !deudas && !tarjetas; // prestamista: solo consejos de cobro
  return TIPS.map((t, i) => i).filter((i) => {
    if (solo) return T_COBRO.has(i);
    if (T_COBRO.has(i) && !cobra) return false;
    if (T_TARJETA.has(i) && !tarjetas) return false;
    if (T_DEUDA.has(i) && !deudas && !tarjetas) return false;
    if (T_NEGOCIO.has(i) && !negocio) return false;
    return true;
  });
}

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
  const trans = (transacciones || []).filter((t) => t.origen !== 'pagosDeuda' && t.origen !== 'tarjetas'); // X18: los intereses no son un gasto que se elija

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

export function consejoDelDia(consejos, hoy, { datos, activos } = {}) {
  const dia = diasEntre(`${hoy.slice(0, 4)}-01-01`, hoy) + 1;
  const lista = consejos || [];
  if (lista.length) {
    const max = Math.max(...lista.map((c) => c.prioridad || 1));
    const top = lista.filter((c) => (c.prioridad || 1) === max);
    return top[dia % top.length];
  }
  const ok = tipsParaPerfil(datos, activos);
  const i = ok[dia % ok.length];
  return { id: `tip-${i}`, tono: 'info', emoji: '💡', texto: TIPS[i], ruta: null, prioridad: 1 };
}
