// Hoja «Anotar»: lo que se recuerda de los últimos registros. Módulo puro.
import { sumarDias } from './fechas.js';

const vivos = (movs) => (movs || []).filter((m) => m && !m.deleted);

// Cuenta, negocio y categoría del registro más reciente (por createdAt) de ese tipo.
export function ultimosUsados(movimientos, tipo) {
  const m = vivos(movimientos).filter((x) => x.tipo === tipo)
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
    if (!m) return;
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
export function opcionesPago({ cuentas, saldos, valor, cuentaId }) {
  return (cuentas || []).filter((c) => c && !c.deleted && !c.archivada && c.id !== cuentaId)
    .map((c) => ({ id: c.id, nombre: c.nombre, saldo: Number(saldos?.[c.id]) || 0 }))
    .filter((c) => c.saldo >= valor)
    .sort((a, b) => b.saldo - a.saldo);
}
