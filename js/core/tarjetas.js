// Tarjetas de crédito estilo Colombia (valores estimados). Módulo puro: recibe `hoy` como parámetro.
// NUNCA hay número completo ni CVV: solo los últimos 4 dígitos, opcionales.
import { esFechaValida, diasEntre, sumarDias, formatoCorto } from './fechas.js';
import { formatoPesos } from './dinero.js';
import * as anotar from './anotar.js';

// V1/V6: toda pantalla proyecta igual de lejos, así el mínimo y la fecha son los mismos en Pagar, Inicio y Agenda.
export const HORIZONTE_DIAS = 400;
export const AVISO_MINIMO_36 = 'Calculamos el mínimo como si pagaras esta deuda en 36 cuotas. Si tu extracto dice otra cifra, toca «Ajustar al extracto».';

const esEntero = (n) => Number.isInteger(n);
const vivos = (l) => (l || []).filter((x) => x && !x.deleted);
const pad = (n) => String(n).padStart(2, '0');
const ultimoDiaMes = (anio, mes) => new Date(Date.UTC(anio, mes, 0)).getUTCDate();

// ---------- fechas del ciclo ----------
// Lo de extractos anteriores que sigue sin pagar: nunca más que el mínimo pendiente (los pagos cubren primero lo viejo).
export function anteriorSinPagar(u, e) {
  if (!u) return 0;
  return Math.min(Math.max(0, (u.vencidoAnterior || 0) - (u.pagado || 0)), e.pendienteMinimo || 0);
}

export function fechaCorte(anio, mes, diaCorte) {
  return `${anio}-${pad(mes)}-${pad(Math.min(diaCorte, ultimoDiaMes(anio, mes)))}`;
}

export function fechaLimite(tarjeta, corte) {
  let [a, m] = corte.split('-').map(Number);
  if (!(tarjeta.diaPago > tarjeta.diaCorte)) { m += 1; if (m > 12) { m = 1; a += 1; } }
  return `${a}-${pad(m)}-${pad(Math.min(tarjeta.diaPago, ultimoDiaMes(a, m)))}`;
}

// Una compra cae en el primer corte que sea igual o posterior a su fecha.
export function corteDeCompra(tarjeta, fecha) {
  const [a, m] = fecha.split('-').map(Number);
  const c = fechaCorte(a, m, tarjeta.diaCorte);
  if (fecha <= c) return c;
  return m === 12 ? fechaCorte(a + 1, 1, tarjeta.diaCorte) : fechaCorte(a, m + 1, tarjeta.diaCorte);
}

const siguienteCorte = (tarjeta, corte) => {
  const [a, m] = corte.split('-').map(Number);
  return m === 12 ? fechaCorte(a + 1, 1, tarjeta.diaCorte) : fechaCorte(a, m + 1, tarjeta.diaCorte);
};

// ---------- validaciones ----------
export function validarTarjeta(t) {
  const e = {};
  if (!String(t.nombre || '').trim()) e.nombre = 'Ponle un nombre a la tarjeta';
  if (!esEntero(t.cupo) || t.cupo < 1) e.cupo = 'Escribe el cupo de la tarjeta';
  if (!esEntero(t.diaCorte) || t.diaCorte < 1 || t.diaCorte > 31) e.diaCorte = 'Un día entre 1 y 31';
  if (!esEntero(t.diaPago) || t.diaPago < 1 || t.diaPago > 31) e.diaPago = 'Un día entre 1 y 31';
  if (t.ultimos4 !== undefined && t.ultimos4 !== null && t.ultimos4 !== '' && !/^\d{4}$/.test(String(t.ultimos4))) e.ultimos4 = 'Solo los últimos 4 dígitos';
  if (t.tasaMensual != null && !(typeof t.tasaMensual === 'number' && t.tasaMensual >= 0 && t.tasaMensual <= 10)) e.tasaMensual = 'La tasa mensual va entre 0 y 10';
  if (t.cuotaManejo != null && (!esEntero(t.cuotaManejo) || t.cuotaManejo < 0)) e.cuotaManejo = 'Escribe 0 si no te cobran manejo';
  return { ok: Object.keys(e).length === 0, errores: e };
}

export function validarCompraTarjeta({ tarjeta, estado, compra }) {
  const e = {};
  if (!esEntero(compra.valor) || compra.valor < 1) e.valor = 'Escribe un valor mayor que cero';
  if (!esEntero(compra.cuotas) || compra.cuotas < 1 || compra.cuotas > 36) e.cuotas = 'Las cuotas van de 1 a 36';
  if (!esFechaValida(compra.fecha)) e.fecha = 'Fecha no válida';
  if (!e.valor && estado && compra.valor > estado.cupoDisponible) e.valor = `Supera tu cupo disponible de ${formatoPesos(estado.cupoDisponible)}`;
  return { ok: Object.keys(e).length === 0, errores: e };
}

export function validarPagoTarjeta({ estado, pago, hoy }) {
  const e = {};
  if (!esEntero(pago.valor) || pago.valor < 1) e.valor = 'Escribe un valor mayor que cero';
  else if (estado && pago.valor > estado.saldo) e.valor = `El pago supera el saldo de ${formatoPesos(estado.saldo)}`;
  if (!esFechaValida(pago.fecha)) e.fecha = 'Fecha no válida';
  else if (pago.fecha > hoy) e.fecha = 'La fecha no puede ser futura';
  if (!pago.cuentaId) e.cuentaId = 'Elige la cuenta de donde salió la plata';
  return { ok: Object.keys(e).length === 0, errores: e };
}

// ---------- simulación de extractos ----------
const ORDEN = { compra: 0, pago: 1, corte: 2 };

// Cuota de capital de un corte: la última toma lo que falte; con prepago se acorta el plazo.
// formaPago 'minimo' (saldo que ya debías pagado con el mínimo): se difiere a 36 cuotas. Sin formaPago, igual que siempre.
const CUOTAS_MINIMO = 36;
function cuotaCapital(c) {
  const n = c.formaPago === 'minimo' ? CUOTAS_MINIMO : c.cuotas;
  return c.cuotasFact + 1 >= n ? c.restante : Math.min(Math.round(c.valor / n), c.restante);
}

export function estadoTarjeta(tarjeta, comprasTodas, pagosTodos, ajustesTodos, hoy, { proyectarHasta = null, sinPagosNuevos = null } = {}) {
  const tasa = tarjeta.tasaMensual || 0;
  const manejo = tarjeta.cuotaManejo || 0;
  const compras = vivos(comprasTodas).filter((c) => c.tarjetaId === tarjeta.id && c.fecha <= hoy)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  const pagos = vivos(pagosTodos).filter((p) => p.tarjetaId === tarjeta.id && p.fecha <= hoy)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  const ajustes = new Map(vivos(ajustesTodos).filter((a) => a.tarjetaId === tarjeta.id).map((a) => [a.fechaCorte, a]));

  // Próximo corte (el primero después de hoy), exista o no historia.
  const [ay, am] = hoy.split('-').map(Number);
  const cHoy = fechaCorte(ay, am, tarjeta.diaCorte);
  const proximoCorte = cHoy > hoy ? cHoy : siguienteCorte(tarjeta, cHoy);

  const vacio = {
    saldo: 0, capitalPendiente: 0, cargosPendientes: 0, cupoDisponible: tarjeta.cupo,
    extractos: [], ultimo: null, proximoCorte, pendienteMinimo: 0, costoSoloMinimo: 0,
  };
  if (!compras.length) return vacio;

  // Lista de cortes desde el de la primera compra hasta el límite pedido.
  const limite = proyectarHasta && proyectarHasta > hoy ? proyectarHasta : hoy;
  const cortes = [];
  for (let f = corteDeCompra(tarjeta, compras[0].fecha); f <= limite && cortes.length < 400; f = siguienteCorte(tarjeta, f)) cortes.push(f);

  const eventos = [
    ...compras.map((c) => ({ f: c.fecha, o: ORDEN.compra, c })),
    ...pagos.map((p) => ({ f: p.fecha, o: ORDEN.pago, p })),
    ...cortes.map((f) => ({ f, o: ORDEN.corte })),
  ].sort((a, b) => a.f.localeCompare(b.f) || a.o - b.o);

  const lista = []; // compras con su estado de facturación
  let cargos = 0;   // intereses, manejo y ajustes facturados sin pagar
  let enPeriodo = false;
  const extractos = [];
  let foto = null;

  const sumaRestante = () => lista.reduce((s, c) => s + c.restante, 0);
  const sumaFact = () => lista.reduce((s, c) => s + c.fact, 0);
  const tomarFoto = () => {
    if (foto) return;
    foto = { capital: sumaRestante() + sumaFact(), cargos, compras: lista.map((c) => ({ ...c })) };
  };

  // Un pago cubre cargos, luego capital facturado (más viejo primero) y lo que sobre adelanta capital.
  const aplicarPago = (valor) => {
    let v = valor;
    const x = Math.min(v, cargos); cargos -= x; v -= x;
    for (const c of lista) { const y = Math.min(v, c.fact); c.fact -= y; v -= y; }
    for (const c of lista) { const y = Math.min(v, c.restante); c.restante -= y; v -= y; }
  };
  // Un ajuste negativo reduce cargos, luego capital facturado y luego no facturado.
  const reducir = (valor) => aplicarPago(valor);

  for (const ev of eventos) {
    if (ev.c) { lista.push({ id: ev.c.id, valor: ev.c.valor, cuotas: ev.c.cuotas, formaPago: ev.c.formaPago, restante: ev.c.valor, cuotasFact: 0, fact: 0 }); enPeriodo = true; continue; }
    if (ev.p) { aplicarPago(ev.p.valor); continue; }

    // ----- corte -----
    const proy = ev.f > hoy;
    if (proy) tomarFoto();
    const usado = enPeriodo || sumaRestante() + sumaFact() + cargos > 0;
    const vencidoAnterior = sumaFact() + cargos;
    let capital = 0, intereses = 0;
    const detalle = [];
    for (const c of lista) {
      if (c.restante <= 0) continue;
      const interes = (c.cuotas > 1 || c.formaPago === 'minimo') && tasa > 0 ? Math.round(((c.restante + c.fact) * tasa) / 100) : 0;
      const cap = cuotaCapital(c);
      c.restante -= cap; c.fact += cap; c.cuotasFact += 1;
      capital += cap; intereses += interes;
      detalle.push({ compraId: c.id, cuotaN: c.cuotasFact, capital: cap, interes });
    }
    const man = usado ? manejo : 0;
    cargos += intereses + man;
    let pagoMinimo = vencidoAnterior + capital + intereses + man;
    let pagoTotal = sumaRestante() + sumaFact() + cargos;
    let ajuste = 0, estimado = true;
    const aj = ajustes.get(ev.f);
    if (aj) {
      ajuste = aj.pagoTotal - pagoTotal;
      if (ajuste > 0) cargos += ajuste; else if (ajuste < 0) reducir(-ajuste);
      pagoMinimo = aj.pagoMinimo; pagoTotal = aj.pagoTotal; estimado = false;
    }
    enPeriodo = false;
    extractos.push({
      fechaCorte: ev.f, fechaLimite: fechaLimite(tarjeta, ev.f), capital, intereses, manejo: man, ajuste,
      vencidoAnterior, pagoMinimo, pagoTotal, pagado: 0, estado: 'pendiente', estimado, proyectado: proy, detalle,
    });
  }
  tomarFoto();

  // Cuenta lo pagado desde el corte hasta el siguiente corte: un pago tardío también cubre el extracto.
  // Una sola regla a los dos lados del corte: lo pagado antes del corte, por encima del mínimo del extracto anterior, ya cuenta para este.
  extractos.forEach((x, i) => {
    if (x.proyectado) return;
    const tope = siguienteCorte(tarjeta, x.fechaCorte);
    const ant = i > 0 ? extractos[i - 1] : null;
    x.adelanto = Math.max(0, pagos.filter((p) => p.fecha <= x.fechaCorte && (!ant || p.fecha > ant.fechaCorte)).reduce((s, p) => s + p.valor, 0) - (ant ? ant.pagoMinimo : 0));
    x.pagado = x.adelanto + pagos.filter((p) => p.fecha > x.fechaCorte && p.fecha <= tope).reduce((s, p) => s + p.valor, 0);
    x.estado = x.pagado >= x.pagoTotal ? 'pagado-total'
      : x.pagado >= x.pagoMinimo ? 'pagado-minimo'
      : hoy > x.fechaLimite ? 'vencido' : 'pendiente';
  });

  // Mínimo propio de cada extracto proyectado (sin volver a sumar lo atrasado, que ya se cuenta en el anterior).
  // El primero, si no hay un mínimo real pendiente, descuenta lo pagado desde el último corte (sinPagosNuevos evita repetir la simulación).
  const ult0 = extractos.filter((x) => !x.proyectado).pop() || null;
  const hayPrevio = !!ult0 && ult0.pagado < ult0.pagoMinimo;
  let primero = true;
  for (const x of extractos) {
    if (!x.proyectado) continue;
    x.minimoPropio = x.pagoMinimo - x.vencidoAnterior;
    if (primero && !hayPrevio) {
      // Lo que el último extracto real cubrió por adelantado ya no se pide otra vez como atrasado.
      x.minimoPropio = x.pagoMinimo - Math.min(x.vencidoAnterior, ult0?.adelanto || 0);
      const base = ult0 ? ult0.fechaCorte : '';
      const pagadoDesde = pagos.filter((p) => p.fecha > base).reduce((s, p) => s + p.valor, 0);
      x.pagadoDesde = pagadoDesde;
      if (pagadoDesde > 0 && sinPagosNuevos === null) {
        const sin = estadoTarjeta(tarjeta, comprasTodas, vivos(pagosTodos).filter((p) => p.tarjetaId !== tarjeta.id || p.fecha <= base), ajustesTodos, hoy, { proyectarHasta, sinPagosNuevos: true });
        const x0 = sin.extractos.find((y) => y.fechaCorte === x.fechaCorte);
        if (x0) x.minimoPropio = Math.max(0, x0.pagoMinimo - Math.min(x0.vencidoAnterior, ult0?.adelanto || 0) - pagadoDesde);
      }
    }
    primero = false;
  }

  // Costo de pagar solo el mínimo: intereses de lo que aún se debe (restante + facturado); el mínimo paga lo facturado.
  let costoSoloMinimo = 0;
  if (tasa > 0) {
    const sim = foto.compras.map((c) => ({ ...c }));
    for (let i = 0; i < 80; i++) {
      const vivas = sim.filter((c) => c.restante + c.fact > 0);
      if (!vivas.length) break;
      for (const c of vivas) {
        if (c.cuotas > 1 || c.formaPago === 'minimo') costoSoloMinimo += Math.round(((c.restante + c.fact) * tasa) / 100);
        c.fact = 0;
        if (c.restante > 0) {
          const cap = cuotaCapital(c);
          c.restante -= cap; c.cuotasFact += 1;
        }
      }
    }
  }

  const reales = extractos.filter((x) => !x.proyectado);
  const ultimo = reales.length ? reales[reales.length - 1] : null;
  const saldo = foto.capital + foto.cargos;
  return {
    saldo, capitalPendiente: foto.capital, cargosPendientes: foto.cargos,
    cupoDisponible: Math.max(0, tarjeta.cupo - saldo),
    extractos, ultimo, proximoCorte,
    pendienteMinimo: ultimo ? Math.max(0, Math.min(ultimo.pagoMinimo - ultimo.pagado, saldo)) : 0,
    costoSoloMinimo,
    // V1: solo la proyección larga (la de Pagar, Inicio y Agenda) muestra «mínimo cubierto».
    proyeccionLarga: !!proyectarHasta && proyectarHasta >= sumarDias(hoy, HORIZONTE_DIAS),
  };
}

// Intereses que cuesta una compra a cuotas, ella sola, pagando cada extracto a tiempo.
// Usa el mismo estadoTarjeta (misma fórmula y redondeo): se proyecta un corte a la vez y se paga ese extracto.
export function interesCompraCuotas({ valor, cuotas, tarjeta }) {
  const n = Number(cuotas);
  if (!(valor > 0) || !(n > 1) || !(tarjeta?.tasaMensual > 0)) return 0;
  const f0 = '2026-01-01'; // la fecha no cambia el resultado: solo el ciclo de cortes
  const compras = [{ id: 'sim', tarjetaId: tarjeta.id, valor, cuotas: n, fecha: f0, deleted: false }];
  const pagos = [];
  const t = { ...tarjeta, cuotaManejo: 0 };
  let corte = corteDeCompra(t, f0);
  let total = 0;
  for (let k = 0; k < n; k++) {
    const x = estadoTarjeta(t, compras, pagos, [], corte).extractos[k];
    if (!x) break;
    total += x.intereses;
    pagos.push({ id: `p${k}`, tarjetaId: tarjeta.id, valor: x.pagoMinimo, fecha: sumarDias(corte, 1), deleted: false });
    corte = siguienteCorte(t, corte);
  }
  return total;
}

// Un solo «próximo pago mínimo» para la hoja de pago, el detalle, la Agenda y los avisos.
// Con mínimo pendiente del último extracto: ese. Si no, el primer extracto proyectado (estimado). Para ver proyectados, `est` debe calcularse con proyectarHasta.
export function proximoPagoMinimo(est, { saltarCubierto = false } = {}) {
  const u = est?.ultimo;
  if (u && est.pendienteMinimo > 0) {
    return { valor: est.pendienteMinimo, fechaLimite: u.fechaLimite, fechaCorte: u.fechaCorte, estimado: false, anteriores: anteriorSinPagar(u, est), cubierto: false };
  }
  const proy = (est?.extractos || []).filter((y) => y.proyectado);
  const p0 = proy[0];
  // V1: si los pagos ya cubrieron el mínimo del primer extracto, se muestra «cubierto» y no se salta al mes siguiente.
  if (!saltarCubierto && est.proyeccionLarga && p0 && p0.pagoMinimo > 0 && p0.minimoPropio === 0 && p0.pagadoDesde > 0) {
    return { valor: 0, fechaLimite: p0.fechaLimite, fechaCorte: p0.fechaCorte, estimado: true, anteriores: 0, cubierto: true, pagado: p0.pagadoDesde };
  }
  const x = proy.find((y) => (y.minimoPropio ?? y.pagoMinimo) > 0);
  if (x) return { valor: x.minimoPropio ?? x.pagoMinimo, fechaLimite: x.fechaLimite, fechaCorte: x.fechaCorte, estimado: true, anteriores: 0, cubierto: false };
  return { valor: 0, fechaLimite: null, fechaCorte: null, estimado: false, anteriores: 0, cubierto: false };
}

// V6: cuota de una compra a cuotas con la misma fórmula del motor (capital fijo, cuota que baja cada mes).
export function cuotaCompra({ valor, cuotas, tarjeta }) {
  const n = Number(cuotas);
  const tasa = tarjeta?.tasaMensual || 0;
  const primera = Math.round(valor / n) + (tasa > 0 && n > 1 ? Math.round((valor * tasa) / 100) : 0);
  const promedio = Math.round((valor + interesCompraCuotas({ valor, cuotas: n, tarjeta })) / n);
  return { primera, promedio };
}

export function textoPagoMinimo(m) {
  return `Pago mínimo ${formatoPesos(m.valor)}${m.anteriores > 0 ? ` · incluye ${formatoPesos(m.anteriores)} de extractos anteriores` : ''}${m.estimado ? ' (estimado)' : ''}`;
}

// ---------- conexión con el resto de la app ----------
const tarjetasActivas = (datos) => vivos(datos.tarjetas).filter((t) => !t.archivada);
const estadoDe = (datos, t, hoy, opciones) =>
  estadoTarjeta(t, datos.comprasTarjeta, datos.pagosTarjeta, datos.ajustesExtracto, hoy, opciones);

// Cuenta de la que se paga: la del último pago de deuda o tarjeta, si no la última usada, con respaldo a efectivo o la primera viva.
export function cuentaDePago(datos) {
  const vivas = (datos.cuentas || []).filter((c) => c && !c.deleted && !c.archivada);
  // Primero la del último pago a una deuda o tarjeta; el tinto de la mañana no cambia de dónde se pagan las cuotas.
  const ult = [...vivos(datos.pagosDeuda), ...vivos(datos.pagosTarjeta)].filter((x) => x.cuentaId && vivas.some((c) => c.id === x.cuentaId))
    .sort((a, b) => String(b.createdAt || b.fecha || '').localeCompare(String(a.createdAt || a.fecha || '')))[0];
  const id = ult?.cuentaId || anotar.cuentaReciente?.(datos, 'sale') || (vivas.find((c) => c.tipo === 'efectivo') || vivas[0])?.id || '';
  return { id, nombre: vivas.find((c) => c.id === id)?.nombre || '' };
}

export function fechasTarjetas(datos, { desde = null, hasta, hoy }) {
  const dentro = (f) => f <= hasta && (desde === null || f >= desde);
  const items = [];
  const cuenta = cuentaDePago(datos);
  const cuentaTexto = cuenta.nombre ? `de ${cuenta.nombre}` : undefined;
  for (const t of tarjetasActivas(datos)) {
    const est = estadoDe(datos, t, hoy, { proyectarHasta: sumarDias(hoy, HORIZONTE_DIAS) });
    const base = { modulo: 'tarjetas', tipo: 'pago', titulo: `Pagar tarjeta: ${t.nombre}`, ruta: `tarjeta?id=${t.id}`, enCalendario: true, marca: null, cuentaTexto };
    const pagar = (monto) => [{ clave: 'pagar', texto: `Pagar ${formatoPesos(monto)}`, variante: 'primario' }];
    const u = est.ultimo;
    const minimo = proximoPagoMinimo(est);
    if (u && est.pendienteMinimo > 0 && dentro(u.fechaLimite)) {
      items.push({ ...base, clave: `tarjeta:${t.id}:${u.fechaCorte}`, fecha: u.fechaLimite, detalle: `Pago total ${formatoPesos(u.pagoTotal - u.pagado)}${minimo.anteriores > 0 ? ` · incluye ${formatoPesos(minimo.anteriores)} de extractos anteriores` : ''}`, monto: minimo.valor, acciones: pagar(minimo.valor), vencido: u.fechaLimite < hoy, extra: { tarjetaId: t.id, fechaCorte: u.fechaCorte } });
    }
    for (const x of est.extractos) {
      if (!x.proyectado || !dentro(x.fechaLimite)) continue;
      const propio = x.minimoPropio ?? x.pagoMinimo;
      if (propio <= 0) {
        if (x.pagoMinimo > 0 && x.minimoPropio === 0 && x.pagadoDesde > 0) {
          const falta = Math.max(0, x.pagoTotal - x.pagadoDesde); // W24: lo que falta para el total, no lo ya pagado
          items.push({ ...base, clave: `tarjeta:${t.id}:${x.fechaCorte}`, fecha: x.fechaLimite, detalle: falta > 0 ? `Ya pagaste el mínimo (${formatoPesos(x.pagadoDesde)}). Si quieres no pagar intereses, faltan ${formatoPesos(falta)} para el total` : 'Tarjeta al día', monto: falta, marca: { texto: falta > 0 ? `Ya pagaste el mínimo del ${formatoCorto(x.fechaLimite)}` : 'Tarjeta al día', tono: 'ok' }, acciones: [], cuentaTexto: undefined, vencido: false, extra: { tarjetaId: t.id, fechaCorte: x.fechaCorte, cubierto: true } });
        }
        continue;
      }
      items.push({ ...base, clave: `tarjeta:${t.id}:${x.fechaCorte}`, fecha: x.fechaLimite, detalle: `Pago total ${formatoPesos(x.pagoTotal)}`, monto: propio, acciones: pagar(propio), vencido: false, extra: { tarjetaId: t.id, fechaCorte: x.fechaCorte } });
    }
  }
  return items.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.titulo.localeCompare(b.titulo, 'es'));
}

// Próximo pago de cada tarjeta con saldo, sin límite de ventana: el extracto pendiente más viejo o el próximo que cortará.
export function proximoPagoTarjetas(datos, hoy) {
  const out = [];
  for (const t of tarjetasActivas(datos)) {
    const base = estadoDe(datos, t, hoy);
    if (!(base.saldo > 0)) continue;
    const est = estadoDe(datos, t, hoy, { proyectarHasta: sumarDias(hoy, HORIZONTE_DIAS) });
    const m = proximoPagoMinimo(est);
    if (!m.fechaLimite || !(m.valor > 0 || m.cubierto)) continue;
    const x = est.extractos.find((y) => y.fechaCorte === m.fechaCorte);
    const total = x ? (m.estimado ? x.pagoTotal : x.pagoTotal - x.pagado) : m.valor;
    out.push({ tarjetaId: t.id, nombre: t.nombre, fecha: m.fechaLimite, minimo: m.cubierto ? 0 : m.valor, total, pagaTotal: vivos(datos.comprasTarjeta).some((c) => c.tarjetaId === t.id && c.saldoInicial && c.formaPago === 'total'), estimado: m.estimado, cubierto: !!m.cubierto, ...(m.cubierto ? { pagado: m.pagado } : {}) });
  }
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.nombre.localeCompare(b.nombre, 'es'));
}

// «Visa · paga antes del 10 ene · mínimo $350.667» o «Visa · Ya pagaste el mínimo del 20 ene».
export function textoProximoPago(t) {
  if (t.cubierto) return `${t.nombre} · Ya pagaste el mínimo del ${formatoCorto(t.fecha)}`;
  if (t.pagaTotal && t.total > 0) return `${t.nombre} · paga antes del ${formatoCorto(t.fecha)} · paga el total ${formatoPesos(t.total)}${t.estimado ? ' (aprox.)' : ''}`;
  return `${t.nombre} · paga antes del ${formatoCorto(t.fecha)} · mínimo ${formatoPesos(t.minimo)}${t.estimado ? ' (aprox.)' : ''}`;
}

export function aportePatrimonio(datos, hoy) {
  // Archivada no es pagada: su saldo sigue siendo deuda.
  const valor = vivos(datos.tarjetas).reduce((s, t) => s + estadoDe(datos, t, hoy).saldo, 0);
  return { tienes: [], debes: [{ id: 'tarjetas', emoji: '💳', texto: 'Tarjetas de crédito', valor, ayuda: 'pago-total', ruta: 'deudas' }] };
}

// Compras: gasto en su fecha. Intereses y manejo: gasto en la fecha de cada corte.
export function transaccionesTarjetas(datos, desde, hasta) {
  const out = [];
  for (const t of vivos(datos.tarjetas)) {
    for (const c of vivos(datos.comprasTarjeta)) {
      if (c.tarjetaId !== t.id || c.saldoInicial || c.fecha < desde || c.fecha > hasta) continue;
      out.push({ fecha: c.fecha, tipo: 'gasto', valor: c.valor, categoriaId: c.categoriaId || 'cat-otros-gasto', negocioId: c.negocioId || 'neg-personal', origen: 'comprasTarjeta', ref: { col: 'comprasTarjeta', id: c.id }, texto: c.descripcion || `Compra con ${t.nombre}` });
    }
    const est = estadoDe(datos, t, hasta);
    for (const x of est.extractos) {
      if (x.proyectado || x.fechaCorte < desde || x.fechaCorte > hasta) continue;
      const cargo = Math.max(0, x.intereses + x.manejo + x.ajuste);
      if (cargo > 0) out.push({ fecha: x.fechaCorte, tipo: 'gasto', valor: cargo, categoriaId: 'cat-intereses-pagados', negocioId: 'neg-personal', origen: 'tarjetas', ref: { col: 'tarjetas', id: t.id }, texto: `Intereses y manejo · ${t.nombre}` });
    }
  }
  return out;
}

const cuando = (dias) => (dias <= 0 ? 'hoy' : dias === 1 ? 'mañana' : `en ${dias} días`);

export function alertasTarjetas(datos, hoy) {
  const out = [];
  for (const t of tarjetasActivas(datos)) {
    const est = estadoDe(datos, t, hoy);
    const u = est.ultimo;
    const minimo = proximoPagoMinimo(est);
    if (u && est.pendienteMinimo > 0) {
      const dias = diasEntre(hoy, u.fechaLimite);
      if (dias >= 0 && dias <= 3) {
        out.push({ id: `tarjeta-vence-${t.id}`, tono: 'peligro', emoji: '💳', texto: `Tu tarjeta ${t.nombre} vence ${cuando(dias)}: pago mínimo ${formatoPesos(minimo.valor)}`, ruta: `tarjeta?id=${t.id}`, prioridad: 3 });
      } else if (dias < 0) {
        out.push({ id: `tarjeta-vencida-${t.id}`, tono: 'peligro', emoji: '⏰', texto: `El pago mínimo de tu tarjeta ${t.nombre} ya venció: ${formatoPesos(minimo.valor)}`, ruta: `tarjeta?id=${t.id}`, prioridad: 3 });
      }
    }
    if (est.costoSoloMinimo > 0) {
      out.push({ id: `tarjeta-minimo-${t.id}`, tono: 'info', emoji: '🧮', texto: `Pagando solo el mínimo de ${t.nombre}, los intereses llegan a ${formatoPesos(est.costoSoloMinimo)}`, ruta: `tarjeta?id=${t.id}`, prioridad: 2 });
    }
  }
  return out;
}

// Logro «tarjeta-total»: algún extracto cerrado y pagado por completo.
export function tarjetaPagadaTotal(datos, hoy) {
  return tarjetasActivas(datos).some((t) => estadoDe(datos, t, hoy).extractos.some((x) => !x.proyectado && x.estado === 'pagado-total' && x.pagoTotal > 0));
}
