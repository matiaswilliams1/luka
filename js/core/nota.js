// Analizador de la nota pegada (pieza 3). PURO y SIN IMPORTS: se prueba solo en Node.
// Contrato: docs/ARQUITECTURA.md sección 3.14.

const DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const FRECUENCIAS = [
  [/^diarios?$/, 'diaria'],
  [/^semanal(es)?$/, 'semanal'],
  [/^quincenal(es)?$/, 'quincenal'],
  [/^mensual(es)?$/, 'mensual']
];
const RE_EMOJI = /[\p{Extended_Pictographic}\uFE0F\u200D\u20E3]/gu;

// ---- ayudantes mínimos de texto, dinero y fecha ----
function sinEmojis(s) { return String(s).replace(RE_EMOJI, ''); }
function quitarTildes(s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function norm(s) { return quitarTildes(sinEmojis(s)).toLowerCase().replace(/\s+/g, ' ').trim(); }

export function normalizarNombre(s) { return norm(s); }

const dos = (n) => String(n).padStart(2, '0');
const aTexto = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${dos(d.getUTCMonth() + 1)}-${dos(d.getUTCDate())}`; };
const aMs = (f) => { const [a, m, d] = f.split('-').map(Number); return Date.UTC(a, m - 1, d); };
function sumarDias(f, n) { return aTexto(aMs(f) + n * 86400000); }
function sumarMeses(f, n) {
  const [a, m, d] = f.split('-').map(Number);
  const t = m - 1 + n;
  const anio = a + Math.floor(t / 12);
  const mes = ((t % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return `${anio}-${dos(mes + 1)}-${dos(Math.min(d, ultimo))}`;
}
const diaSemana = (f) => new Date(aMs(f)).getUTCDay();
function fechaReal(a, m, d) { // m: 1..12; null si no existe (31 feb)
  const t = new Date(Date.UTC(a, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? aTexto(t.getTime()) : null;
}

// Primer monto "$..." de un texto. Devuelve { valor, fin } o null. "$50k" = 50.000; "$ 436.000" = 436000.
function leerMonto(texto) {
  const m = /\$\s*(\d{1,3}(?:[.,\s]\d{3})+|\d[\d.,]*)\s*(k\b)?/i.exec(texto);
  if (!m) return null;
  let valor;
  if (m[2]) valor = Math.round(parseFloat(m[1].replace(/\s/g, '').replace(/\./g, '').replace(',', '.')) * 1000); // shortcut: "1.5k" = 1500
  else valor = parseInt(m[1].replace(/[.,\s]/g, ''), 10);
  if (!Number.isFinite(valor)) return null;
  return { valor, fin: m.index + m[0].length };
}

// Quita "Préstamo", "Prestam", "Présta", "Préstm", "Prés"... solo si va pegado a una mayúscula/dígito o separado.
function quitarPrefijo(nombre) {
  const m = /^pr[eé]s(?:t(?:a(?:m(?:o)?)?|m)?)?/i.exec(nombre);
  if (!m) return nombre;
  const sig = nombre[m[0].length];
  const ok = sig === undefined || /\s/.test(sig) || /\d/.test(sig) || (sig !== sig.toLowerCase());
  if (!ok) return nombre;
  return nombre.slice(m[0].length).replace(/^[\s\-.:]+/, '') || nombre;
}
const tienePrefijo = (nombre) => quitarPrefijo(nombre) !== nombre;

function tipoCuenta(n) { // n ya normalizado
  if (n.startsWith('inversion')) return 'inversion';
  if (n === 'efectivo') return 'efectivo';
  if (n === 'nequi') return 'nequi';
  if (n === 'nubank') return 'nubank';
  if (n.startsWith('banco') || /bancolombia|davivienda|bbva/.test(n)) return 'banco';
  return 'otra';
}
const NOMBRE_FIJO = { efectivo: 'Efectivo', nequi: 'Nequi', nubank: 'Nubank' };
const esCuentaConocida = (n) => n in NOMBRE_FIJO || n.startsWith('inversion') || n.startsWith('banco') ||
  /bancolombia|davivienda|bbva|daviplata/.test(n);

function fechaDeTexto(rest, hoy, pagadoHoy) {
  const r = norm(rest);
  const out = { diaSemana: null, fechaProxima: null, aviso: null };
  const d = new RegExp(`\\b(${DIAS.join('|')})\\b`).exec(r);
  if (d) {
    out.diaSemana = DIAS.indexOf(d[1]);
    let falta = (out.diaSemana - diaSemana(hoy) + 7) % 7;
    if (falta === 0 && pagadoHoy) falta = 7;
    out.fechaProxima = sumarDias(hoy, falta);
    return out;
  }
  const f = /\b(\d{1,2})\s*(?:de\s+)?([a-z]{3,10})\b/.exec(r);
  const mes = f ? MESES.indexOf(f[2].slice(0, 3)) : -1;
  if (f && mes >= 0) {
    const ini = sumarDias(hoy, -31), fin = sumarDias(hoy, 334);
    const anioHoy = Number(hoy.slice(0, 4));
    for (const a of [anioHoy - 1, anioHoy, anioHoy + 1]) {
      const t = fechaReal(a, mes + 1, Number(f[1]));
      if (t && t >= ini && t <= fin) { out.fechaProxima = t; return out; }
    }
    out.aviso = 'Fecha no reconocida';
  }
  return out;
}

// ---- analizador ----
export function analizarNota(texto, { hoy }) {
  const res = {
    cuentas: [], prestamos: [], ignoradas: [],
    verificacion: { clientesNota: null, sumaPrestamos: 0, cuadraClientes: null, totalNota: null, sumaTotal: 0, cuadraTotal: null }
  };
  let zona = 'cuentas';
  let frecuencia = null;
  const lineas = String(texto ?? '').split(/\r?\n/);

  lineas.forEach((crudo, i) => {
    const linea = i + 1;
    const t = crudo.trim();
    if (!t) return;
    const ignorar = () => res.ignoradas.push({ linea, texto: t });

    if (/^[\s\-_=*~.•]{3,}$/.test(t)) return ignorar();
    if (/^["“”'«]/.test(sinEmojis(t).trim()) || /[🧠💡]/u.test(t)) return ignorar();

    const n = norm(t);
    const soloLetras = n.replace(/[^a-z\s]/g, '').replace(/\s+/g, ' ').trim();

    // Encabezados
    if (soloLetras === 'capital general') return;
    if (soloLetras.startsWith('detallado')) { zona = 'prestamos'; return; }
    const sec = FRECUENCIAS.find(([re]) => re.test(soloLetras));
    if (sec && !/\$/.test(t)) { frecuencia = sec[1]; zona = 'prestamos'; return; }

    // Línea con monto
    const dp = t.indexOf(':');
    const monto = dp >= 0 ? leerMonto(t.slice(dp + 1)) : null;
    if (!monto) return ignorar();
    const nombreCrudo = sinEmojis(t.slice(0, dp)).replace(/^[\s\-•*]+/, '').trim();
    const nn = norm(nombreCrudo);

    if (nn === 'clientes') { res.verificacion.clientesNota = monto.valor; return; }
    if (nn === 'total' || nn.startsWith('total ')) { res.verificacion.totalNota = monto.valor; return; }

    const resto = t.slice(dp + 1);
    const esPrestamo = zona === 'prestamos' ||
      (!esCuentaConocida(nn) && (tienePrefijo(nombreCrudo) || /📅|⬅/u.test(resto)));

    if (!esPrestamo) {
      res.cuentas.push({ nombre: NOMBRE_FIJO[nn] || nombreCrudo, tipo: tipoCuenta(nn), saldo: monto.valor, linea, texto: t });
      return;
    }

    const pagadoHoy = /⬅/u.test(t);
    const tras = resto.includes('📅') ? resto.slice(resto.indexOf('📅') + 2) : resto.slice(monto.fin);
    const cuotaM = leerMonto(tras);
    const f = fechaDeTexto(tras, hoy, pagadoHoy);
    const avisos = [];
    if (!frecuencia) avisos.push('Sin frecuencia');
    if (monto.valor > 0 && !cuotaM) avisos.push('Falta la cuota');
    if (f.aviso) avisos.push(f.aviso);
    if (monto.valor === 0) avisos.push('Saldo en $0: revisa si ya terminó');
    res.prestamos.push({
      nombreCliente: quitarPrefijo(nombreCrudo), saldo: monto.valor, frecuencia,
      cuota: cuotaM ? cuotaM.valor : null, diaSemana: f.diaSemana, fechaProxima: f.fechaProxima,
      pagadoHoy, linea, texto: t, avisos, incluir: monto.valor > 0
    });
  });

  const v = res.verificacion;
  v.sumaPrestamos = res.prestamos.reduce((s, p) => s + p.saldo, 0);
  v.sumaTotal = res.cuentas.reduce((s, c) => s + c.saldo, 0) + v.sumaPrestamos;
  v.cuadraClientes = v.clientesNota === null ? null : v.sumaPrestamos === v.clientesNota;
  v.cuadraTotal = v.totalNota === null ? null : v.sumaTotal === v.totalNota;
  return res;
}

export function prestamoDesdeFila(fila, { hoy, clienteId, ajustes = {} }) {
  const frecuencia = fila.frecuencia || 'mensual';
  const valorCuota = fila.cuota || fila.saldo;
  let primera = fila.fechaProxima;
  if (!primera) {
    primera = hoy;
    if (fila.pagadoHoy) primera = frecuencia === 'mensual' ? sumarMeses(hoy, 1) : sumarDias(hoy, { diaria: 1, semanal: 7, quincenal: 15 }[frecuencia]);
  }
  // Una fecha ya pasada se corre al siguiente periodo futuro: si no, nace vencido y con mora el día de la importación.
  // Con ⬅️ (ya pagó hoy) la cuota de hoy tampoco se cobra: se corre al siguiente periodo.
  for (let k = 1; (primera < hoy || (fila.pagadoHoy && primera === hoy)) && k < 2000; k++) {
    const base = fila.fechaProxima || primera;
    primera = frecuencia === 'mensual' ? sumarMeses(base, k) : sumarDias(base, k * { diaria: 1, semanal: 7, quincenal: 15 }[frecuencia]);
  }
  const fechaInicio = hoy;
  const mora = ajustes.moraDefecto || { porcentaje: 5, base: 'saldo', periodicidad: 'mensual' };
  return {
    clienteId, entregado: 0, arrastre: 0,
    totalDevolver: fila.saldo, numCuotas: fila.saldo > 0 ? Math.ceil(fila.saldo / valorCuota) : 0, valorCuota,
    frecuencia, fechaInicio, fechaPrimeraCuota: primera, cuentaId: null,
    saltar: ajustes.saltarDefecto || 'ninguno', mora: { ...mora },
    parcial: ajustes.parcialDefecto || 'pendiente', exceso: ajustes.excesoDefecto || 'adelanta',
    estado: 'activo', fechaEstado: null, motivoPerdida: '', renovadoDe: null, renovadoEn: null,
    porCompletar: true,
    importado: { saldoNota: fila.saldo, pagadoHoy: !!fila.pagadoHoy, textoOriginal: fila.texto },
    nota: ''
  };
}

export function cuentaDesdeFila(fila) {
  return { nombre: fila.nombre, tipo: fila.tipo, saldoInicial: fila.saldo, archivada: false };
}
