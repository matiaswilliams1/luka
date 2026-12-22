// Hoja «Anotar»: lo que se recuerda de los últimos registros. Módulo puro.
import { sumarDias } from './fechas.js';

const vivos = (movs) => (movs || []).filter((m) => m && !m.deleted);

// Cuenta, negocio y categoría del registro más reciente (por createdAt) de ese tipo.
export function ultimosUsados(movimientos, tipo) {
  const m = vivos(movimientos).filter((x) => x.tipo === tipo && !x.recurrenteId) // V17: el pago de un fijo no manda la categoría
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0];
  if (!m) return null;
  return { cuentaId: m.cuentaId || null, negocioId: m.negocioId || null, categoriaId: m.categoriaId || null, cuentaDestinoId: m.cuentaDestinoId || null };
}

// Gastos/ingresos que la persona repite (misma categoría, valor y cuenta) en los últimos `dias`.
export function atajosFrecuentes(movimientos, { hoy, dias = 60, max = 6 } = {}) {
  const desde = sumarDias(hoy, -dias);
  const grupos = new Map();
  for (const m of vivos(movimientos)) {
    if ((m.tipo !== 'gasto' && m.tipo !== 'ingreso') || m.recurrenteId || !(m.fecha >= desde) || !(m.valor > 0)) continue;
    const k = [m.tipo, m.categoriaId, m.valor, m.cuentaId].join('|');
    const g = grupos.get(k) || { tipo: m.tipo, categoriaId: m.categoriaId || null, valor: m.valor, cuentaId: m.cuentaId, negocioId: m.negocioId || null, veces: 0, ultimo: '' };
    g.veces++;
    if (String(m.createdAt || m.fecha) >= g.ultimo) { g.ultimo = String(m.createdAt || m.fecha); g.negocioId = m.negocioId || g.negocioId; }
    grupos.set(k, g);
  }
  return [...grupos.values()].filter((g) => g.veces >= 2)
    .sort((a, b) => b.veces - a.veces || b.ultimo.localeCompare(a.ultimo))
    .slice(0, max)
    .map(({ ultimo, ...g }) => g);
}

// Efecto en cada cuenta de pasar de `anterior` (guardado o null) a `nuevo`.
export function cambiosDeSaldo(anterior, nuevo) {
  const out = {};
  const sumar = (m, signo) => {
    if (!m || m.yaEnSaldo) return; // X37: ya estaba en el saldo, no lo mueve
    const v = Number(m.valor) || 0;
    if (m.tipo === 'ingreso') out[m.cuentaId] = (out[m.cuentaId] || 0) + signo * v;
    else if (m.tipo === 'gasto') out[m.cuentaId] = (out[m.cuentaId] || 0) - signo * v;
    else if (m.tipo === 'transferencia') {
      out[m.cuentaId] = (out[m.cuentaId] || 0) - signo * v;
      if (m.cuentaDestinoId) out[m.cuentaDestinoId] = (out[m.cuentaDestinoId] || 0) + signo * v;
    }
  };
  sumar(anterior, -1);
  sumar(nuevo, 1);
  for (const k of Object.keys(out)) if (out[k] === 0) delete out[k];
  return out;
}

// Último gasto o ingreso vivo (por createdAt); ignora transferencias y borrados.
export function ultimoMovimiento(movs) {
  return vivos(movs).filter((m) => (m.tipo === 'gasto' || m.tipo === 'ingreso') && !m.recurrenteId)
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0] || null;
}

// Copia con los ids de idsPrimero al inicio (en ese orden) y el resto en su orden.
export function ordenarCategorias(categorias, idsPrimero = []) {
  const lista = categorias || [];
  const primeros = (idsPrimero || []).map((id) => lista.find((c) => c.id === id)).filter(Boolean);
  return [...new Set(primeros)].concat(lista.filter((c) => !primeros.includes(c)));
}

// «= $1.000.000» mientras se escribe; vacío si no hay valor válido.
export function textoEco(valor) {
  const n = Number(valor);
  if (!Number.isFinite(n) || n <= 0) return '';
  return '= $' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

// Otras cuentas vivas que alcanzan para `valor`, de mayor a menor saldo.
// `excluir`: más cuentas que no se ofrecen (ej. el destino de una transferencia).
export function opcionesPago({ cuentas, saldos, valor, cuentaId, excluir = [] }) {
  // X33: una inversión (CDT) no se saca así no más: nunca se ofrece para pagar.
  return (cuentas || []).filter((c) => c && !c.deleted && !c.archivada && c.tipo !== 'inversion' && c.id !== cuentaId && !excluir.includes(c.id))
    .map((c) => ({ id: c.id, nombre: c.nombre, saldo: Number(saldos?.[c.id]) || 0 }))
    .filter((c) => c.saldo >= valor)
    .sort((a, b) => b.saldo - a.saldo);
}

// X33: para elegir por defecto, las inversiones solo si no hay otra cuenta.
export function cuentasDeDiario(cuentas) {
  const vivas = (cuentas || []).filter((c) => c && !c.deleted && !c.archivada);
  const otras = vivas.filter((c) => c.tipo !== 'inversion');
  return otras.length ? otras : vivas;
}

// V12: última cuenta usada para pagar ('sale') o para cobrar ('entra'); respaldo efectivo, primera viva, ''.
export function cuentaReciente(datos, sentido, { sinRespaldo = false } = {}) {
  const d = datos || {};
  const vivas = cuentasDeDiario(d.cuentas);
  const candidatos = [];
  const sale = sentido === 'sale';
  const sumar = (lista, ok) => { for (const x of vivos(lista)) if (x.cuentaId && ok(x)) candidatos.push(x); };
  if (sale) {
    sumar(d.movimientos, (m) => m.tipo === 'gasto');
    sumar(d.pagosDeuda, () => true);
    sumar(d.pagosTarjeta, () => true);
    sumar(d.movInventario, (m) => m.tipo === 'compra');
  } else {
    sumar(d.movimientos, (m) => m.tipo === 'ingreso');
    sumar(d.pagos, (p) => p.tipo === 'pago');
    sumar(d.serviciosPrestados, (s) => s.estado === 'cobrado');
    sumar(d.movInventario, (m) => m.tipo === 'venta');
    sumar(d.comisiones, (c) => c.estado === 'cobrada');
  }
  candidatos.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const hallada = candidatos.find((x) => vivas.some((c) => c.id === x.cuentaId));
  if (hallada) return hallada.cuentaId;
  if (sinRespaldo) return '';
  return (vivas.find((c) => c.tipo === 'efectivo') || vivas[0])?.id || '';
}

// V3: último negocio usado; sin historial, el único negocio de trabajo si el oficio vende, da servicios o cobra comisiones.
export function negocioPorDefecto({ ultimoNegocioId, negocios, explicitos }) {
  const lista = (negocios || []).filter((n) => n && !n.deleted);
  if (ultimoNegocioId && lista.some((n) => n.id === ultimoNegocioId)) return ultimoNegocioId;
  const ex = explicitos instanceof Set ? explicitos : new Set(explicitos || []);
  if (ex.has('compraventa') || ex.has('servicios') || ex.has('comisiones')) {
    const trabajo = lista.filter((n) => n.id !== 'neg-personal' && (n.id !== 'neg-prestamos' || ex.has('prestamos')));
    if (trabajo.length === 1) return trabajo[0].id;
  }
  return 'neg-personal';
}

const CATS_DE_TRABAJO = ['cat-gasolina', 'cat-transporte', 'cat-celular', 'cat-papeleria', 'cat-lavado', 'cat-peajes', 'cat-mantenimiento', 'cat-soat', 'cat-carreras'];

// W3: negocio de un registro. Gasto con categoría: el último negocio usado con esa categoría; si no hay,
// quien tiene UN solo negocio además de Personal lo recibe en gastos de trabajo; si no, Personal. Lo demás: V3.
export function negocioDeCategoria({ movimientos, negocios, categoriaId, tipo, ultimoNegocioId, explicitos }) {
  if (tipo !== 'gasto' || !categoriaId) return negocioPorDefecto({ ultimoNegocioId, negocios, explicitos });
  if (categoriaId === 'cat-otros-gasto') return 'neg-personal'; // X31: «Otros» es de todo; no hereda el negocio del anterior
  const lista = (negocios || []).filter((n) => n && !n.deleted);
  const m = vivos(movimientos).filter((x) => x.tipo === 'gasto' && x.categoriaId === categoriaId && !x.recurrenteId && lista.some((n) => n.id === x.negocioId))
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0];
  if (m) return m.negocioId;
  const otros = lista.filter((n) => n.id !== 'neg-personal');
  return otros.length === 1 && CATS_DE_TRABAJO.includes(categoriaId) ? otros[0].id : 'neg-personal';
}

// V17: la última categoría usada; si no, la primera del oficio que exista en ese tipo; si no «Otros».
// R6 #23: `excluir` = categorías de gastos/ingresos fijos; nunca son la de un registro suelto por defecto.
export function categoriaPorDefecto({ ultimaCategoriaId, categorias, tipo, delOficio = [], excluir = [] }) {
  const cats = (categorias || []).filter((c) => c && !c.deleted && c.tipo === tipo && !excluir.includes(c.id));
  if (cats.some((c) => c.id === ultimaCategoriaId)) return ultimaCategoriaId;
  const o = (delOficio || []).find((id) => cats.some((c) => c.id === id));
  if (o) return o;
  const otros = tipo === 'gasto' ? 'cat-otros-gasto' : 'cat-otros-ingreso';
  return (cats.find((c) => c.id === otros) || cats[0])?.id || null;
}

// R6 #23: ids de categorías que usan los gastos/ingresos fijos vivos de ese tipo.
export function categoriasDeFijos(recurrentes, tipo) {
  return [...new Set((recurrentes || []).filter((r) => r && !r.deleted && r.tipo === tipo && r.categoriaId).map((r) => r.categoriaId))];
}

// Adivina la categoría por lo que la persona escribe en «¿En qué?». Solo propone ids que existan y estén vivos.
const PALABRAS_CATEGORIA = [
  ['cat-gasolina', ['gasolina', 'tanqueo', 'tanquear', 'acpm', 'combustible']],
  ['cat-hormiga', ['galleta', 'tinto', 'cafe', 'snack', 'papas', 'gaseosa', 'dulce', 'chicle', 'helado', 'empanada', 'mecato', 'golosina', 'chocolate', 'agua']],
  ['cat-comida', ['almuerzo', 'desayuno', 'cena', 'comida', 'hotdog', 'perro', 'hamburguesa', 'pizza', 'restaurante', 'corrientazo', 'arepa', 'pollo', 'rappi', 'domicilio']],
  ['cat-mercado', ['mercado', 'supermercado', 'tienda', 'd1', 'ara', 'exito', 'olimpica', 'carulla', 'jumbo', 'verdura', 'fruta', 'huevos', 'leche', 'pan']],
  ['cat-peajes', ['peaje']],
  ['cat-transporte', ['bus', 'taxi', 'uber', 'didi', 'pasaje', 'transmilenio', 'metro', 'sitp', 'parqueadero', 'peaje', 'mototaxi']],
  ['cat-compras', ['ropa', 'zapatos', 'camisa', 'regalo', 'compra', 'tenis', 'pantalon']],
  ['cat-medicamentos', ['farmacia', 'droga', 'drogueria', 'remedio', 'pastilla', 'medicamento']],
  ['cat-colegio', ['colegio', 'utiles', 'matricula', 'uniforme']],
  ['cat-salud', ['medico', 'cita', 'droga', 'drogueria', 'farmacia', 'remedio', 'pastilla', 'medicamento', 'odontologo', 'eps']],
  ['cat-arriendo', ['arriendo']],
  ['cat-servicios', ['luz', 'gas', 'energia', 'acueducto', 'internet']],
  ['cat-diversion', ['cine', 'cerveza', 'trago', 'rumba', 'fiesta', 'concierto', 'paseo']],
  ['cat-celular', ['recarga', 'plan celular', 'minutos', 'datos']],
];
const sinTildes = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ');
export function categoriaPorTexto(texto, categorias) {
  const t = ` ${sinTildes(texto).replace(/\s+/g, ' ').trim()} `;
  if (t.trim().length < 3) return null;
  const vivas = new Set((categorias || []).filter((c) => c && !c.deleted && c.tipo === 'gasto').map((c) => c.id));
  for (const [id, palabras] of PALABRAS_CATEGORIA) {
    if (!vivas.has(id)) continue;
    // La palabra al inicio de una palabra del texto: «galletas» cuenta por «galleta», «hot dog» por «hotdog» abajo.
    // Palabras cortas (pan, ara, d1) solo enteras: «pan» no debe atrapar «pantalón».
    const esta = (p) => (p.length <= 4 ? t.includes(` ${p} `) || t.includes(` ${p}s `) : t.includes(` ${p}`) || (p.length >= 6 && t.replace(/ /g, '').includes(p)));
    if (palabras.some(esta)) return id;
  }
  // Las categorías propias también cuentan: «moto» elige la categoría «Moto».
  const propia = (categorias || []).find((c) => c && !c.deleted && c.tipo === 'gasto' && sinTildes(c.nombre).trim().length >= 3 && t.includes(` ${sinTildes(c.nombre).trim()}`));
  return propia ? propia.id : null;
}

// X31: la categoría que corresponde a lo escrito. Sin texto, la que venía; si no se reconoce, «Otros» (nunca la última usada).
export function categoriaEscrita(texto, categorias, porDefecto) {
  if (sinTildes(texto).trim().length < 3) return porDefecto;
  const otros = (categorias || []).some((c) => c && !c.deleted && c.id === 'cat-otros-gasto') ? 'cat-otros-gasto' : porDefecto;
  return categoriaPorTexto(texto, categorias) || otros;
}
