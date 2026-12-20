// Dinero y porcentajes. Módulo puro.

function conPuntos(entero) {
  return String(entero).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function formatoMiles(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return '0';
  return (v < 0 ? '-' : '') + conPuntos(Math.abs(v));
}

export function formatoPesos(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return '$0';
  return (v < 0 ? '-$' : '$') + conPuntos(Math.abs(v));
}

// 0.28791 → '28,79 %'; 19.8278 → '1.982,78 %'
export function formatoPorcentaje(fraccion, decimales = 2) {
  const x = Number(fraccion);
  if (!Number.isFinite(x)) return '—';
  const [ent, dec] = Math.abs(x * 100).toFixed(decimales).split('.');
  const neg = x < 0 && Number(`${ent}.${dec || 0}`) !== 0;
  return `${neg ? '-' : ''}${conPuntos(ent)}${dec ? ',' + dec : ''} %`;
}

// '$1.060.000'→1060000; '50k'→50000; '50 mil'→50000; '1,5M'→1500000; 'abc'→null.
// Sin sufijo, puntos/comas/espacios son separadores de miles; con sufijo son decimales.
export function leerPesos(texto) {
  if (typeof texto === 'number') return Number.isFinite(texto) ? Math.round(texto) : null;
  if (typeof texto !== 'string') return null;
  const t = texto.toLowerCase().replace(/\$/g, '').trim();
  const m = t.match(/^(-)?\s*([\d.,\s]*\d)\s*(k|mil|millones|millón|millon|m)?$/);
  if (!m) return null;
  const signo = m[1] ? -1 : 1;
  const suf = m[3];
  let valor;
  if (!suf) {
    valor = Number(m[2].replace(/[.,\s]/g, ''));
  } else {
    // Con sufijo: un solo separador es decimal ('1,5'); '1.234,5' → los puntos son miles.
    let num = m[2].replace(/\s/g, '');
    if (num.includes(',')) num = num.replace(/\./g, '').replace(',', '.');
    else if ((num.match(/\./g) || []).length > 1) num = num.replace(/\./g, '');
    valor = Number(num) * (suf === 'k' || suf === 'mil' ? 1e3 : 1e6);
  }
  return Number.isFinite(valor) ? signo * Math.round(valor) : null;
}
