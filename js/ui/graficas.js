// Luka$ — gráficas SVG hechas a mano (pieza E). Colores por clases .gr-* (css/didactica.css).
import { html } from './ui.js';
import { formatoPesos } from '../core/dinero.js';

const VACIO = html`<p class="gr-vacio">Aún no hay datos para esta gráfica</p>`;
const W = 360;

const corto = (t, n = 26) => { const s = String(t ?? ''); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

// $1,2 M · $450 mil · $900
export function compacto(v) {
  const a = Math.abs(v); const s = v < 0 ? '-' : '';
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace('.', ',')} M`;
  if (a >= 1e3) return `${s}$${Math.round(a / 1e3)} mil`;
  return `${s}$${a}`;
}

const sinDatos = (vals) => !vals.length || vals.every((v) => !v);

export function barrasHorizontales(filas, { formato = formatoPesos } = {}) {
  const f = (filas || []).filter((x) => x && Number.isFinite(x.valor));
  if (sinDatos(f.map((x) => x.valor))) return VACIO;
  const min = Math.min(0, ...f.map((x) => x.valor));
  const max = Math.max(0, ...f.map((x) => x.valor));
  const ancho = W - 16;
  const x0 = 8 + (min < 0 ? (-min / (max - min)) * ancho : 0);
  const esc = ancho / (max - min);
  const alto = 46;
  const resumen = f.map((x) => `${x.etiqueta}: ${formato(x.valor)}`).join('; ');
  return html`<svg class="gr gr--barras" viewBox="0 0 ${W} ${f.length * alto + 4}" role="img" aria-label="${resumen}">
    <title>${resumen}</title>
    ${f.map((x, i) => {
      const y = i * alto; const w = Math.max(Math.abs(x.valor) * esc, x.valor ? 3 : 0);
      const xb = x.valor < 0 ? x0 - w : x0;
      return html`<g>
        <text class="gr-texto" x="8" y="${y + 16}">${x.emoji ? `${x.emoji} ` : ''}${corto(x.etiqueta, 22)}</text>
        <text class="gr-texto gr-texto--valor" x="${W - 8}" y="${y + 16}" text-anchor="end">${formato(x.valor)}</text>
        <rect class="gr-pista" x="8" y="${y + 22}" width="${ancho}" height="12" rx="6"/>
        <rect class="${x.valor < 0 ? 'gr-barra gr-barra--neg' : 'gr-barra'}" x="${xb}" y="${y + 22}" width="${w}" height="12" rx="6"/>
      </g>`;
    })}
    ${min < 0 ? html`<line class="gr-eje" x1="${x0}" x2="${x0}" y1="0" y2="${f.length * alto}"/>` : ''}
  </svg>`;
}

export function linea(puntos, { formato = formatoPesos } = {}) {
  const p = (puntos || []).filter((x) => x && Number.isFinite(x.valor));
  if (!p.length || (p.length === 1 && !p[0].valor)) return VACIO;
  const H = 200; const ix = 16; const sup = 28; const inf = 30;
  let min = Math.min(...p.map((x) => x.valor)); let max = Math.max(...p.map((x) => x.valor));
  if (min === max) { min -= 1; max += 1; }
  const px = (i) => (p.length === 1 ? W / 2 : ix + (i * (W - 2 * ix)) / (p.length - 1));
  const py = (v) => sup + ((max - v) / (max - min)) * (H - sup - inf);
  const pts = p.map((x, i) => [px(i), py(x.valor)]);
  const trazo = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const base = H - inf;
  const area = `${trazo} L${pts[pts.length - 1][0].toFixed(1)} ${base} L${pts[0][0].toFixed(1)} ${base} Z`;
  const paso = Math.ceil(p.length / 6);
  const resumen = p.map((x) => `${x.etiqueta}: ${formato(x.valor)}`).join('; ');
  const ult = p[p.length - 1]; const [ux, uy] = pts[pts.length - 1];
  return html`<svg class="gr gr--linea" viewBox="0 0 ${W} ${H}" role="img" aria-label="${resumen}">
    <title>${resumen}</title>
    ${min < 0 && max > 0 ? html`<line class="gr-eje gr-eje--cero" x1="${ix}" x2="${W - ix}" y1="${py(0)}" y2="${py(0)}"/>` : ''}
    ${p.length > 1 ? html`<path class="gr-area" d="${area}"/><path class="gr-linea" d="${trazo}"/>` : ''}
    ${pts.map(([x, y]) => html`<circle class="gr-punto" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4"/>`)}
    ${p.map((x, i) => (i % paso === 0 || i === p.length - 1
      ? html`<text class="gr-texto gr-texto--eje" x="${px(i).toFixed(1)}" y="${H - 10}" text-anchor="middle">${corto(x.etiqueta, 7)}</text>` : ''))}
    <text class="gr-texto gr-texto--valor" x="${Math.min(Math.max(ux, 50), W - 50).toFixed(1)}" y="${Math.max(uy - 10, 18).toFixed(1)}" text-anchor="middle">${formato(ult.valor)}</text>
  </svg>`;
}

export function barrasPareadas(filas, { nombres = ['Ingresos', 'Gastos'] } = {}) {
  const f = (filas || []).filter(Boolean);
  if (sinDatos(f.flatMap((x) => [x.a, x.b]))) return VACIO;
  const H = 230; const sup = 22; const inf = 30; const ix = 8;
  const max = Math.max(1, ...f.flatMap((x) => [x.a || 0, x.b || 0]));
  const gw = (W - 2 * ix) / f.length; const bw = Math.min(26, (gw - 8) / 2);
  const h = (v) => ((Math.max(v || 0, 0) / max) * (H - sup - inf));
  const base = H - inf;
  const resumen = f.map((x) => `${x.etiqueta}: ${nombres[0]} ${formatoPesos(x.a || 0)}, ${nombres[1]} ${formatoPesos(x.b || 0)}`).join('; ');
  const etiquetasValor = f.length <= 4;
  return html`<svg class="gr gr--pareadas" viewBox="0 0 ${W} ${H}" role="img" aria-label="${resumen}">
    <title>${resumen}</title>
    <line class="gr-eje" x1="${ix}" x2="${W - ix}" y1="${base}" y2="${base}"/>
    ${f.map((x, i) => {
      const cx = ix + gw * i + gw / 2; const ha = h(x.a); const hb = h(x.b);
      return html`<g>
        <rect class="gr-barra" x="${(cx - bw - 1).toFixed(1)}" y="${(base - ha).toFixed(1)}" width="${bw.toFixed(1)}" height="${ha.toFixed(1)}" rx="4"/>
        <rect class="gr-barra gr-barra--neg" x="${(cx + 1).toFixed(1)}" y="${(base - hb).toFixed(1)}" width="${bw.toFixed(1)}" height="${hb.toFixed(1)}" rx="4"/>
        ${etiquetasValor ? html`
          <text class="gr-texto gr-texto--eje" x="${(cx - bw / 2 - 1).toFixed(1)}" y="${(base - ha - 4).toFixed(1)}" text-anchor="middle">${compacto(x.a || 0)}</text>
          <text class="gr-texto gr-texto--eje" x="${(cx + bw / 2 + 1).toFixed(1)}" y="${(base - hb - 4).toFixed(1)}" text-anchor="middle">${compacto(x.b || 0)}</text>` : ''}
        <text class="gr-texto gr-texto--eje" x="${cx.toFixed(1)}" y="${H - 10}" text-anchor="middle">${corto(x.etiqueta, 7)}</text>
      </g>`;
    })}
  </svg>
  <div class="gr-leyenda" aria-hidden="true"><span><i class="gr-chip"></i>${nombres[0]}</span><span><i class="gr-chip gr-chip--neg"></i>${nombres[1]}</span></div>`;
}

// Máximo "redondo" por encima del valor: 1, 1,5, 2, 2,5, 3, 4, 5, 6, 8 o 10 × potencia de 10.
function maximoRedondo(v) {
  const mag = 10 ** Math.floor(Math.log10(Math.max(v, 1)));
  return mag * ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((k) => k * mag >= v) || 10);
}

// Dos barras por mes (Entró / Salió) con la cifra en cada barra, eje de montos y cada mes tocable (data-gr-mes).
export function barrasMeses(filas, { formato = formatoPesos } = {}) {
  const f = (filas || []).filter((x) => x && x.clave);
  if (sinDatos(f.flatMap((x) => [x.entro, x.salio]))) return VACIO;
  const ix = 8; const ancho = W - 2 * ix; const fila = 78; const sup = 4;
  const tope = maximoRedondo(Math.max(...f.flatMap((x) => [x.entro || 0, x.salio || 0])));
  const esc = ancho / tope;
  const yEje = sup + f.length * fila; const H = yEje + 30;
  const marcas = [0, tope / 2, tope];
  const barra = (v, y, clase) => {
    const w = Math.max((v || 0) * esc, v ? 3 : 0); const txt = compacto(v || 0); const tw = txt.length * 11.8 + 6;
    const dentro = ix + w + tw > W - ix && w >= tw + 6;
    return html`<rect class="${clase}" x="${ix}" y="${y}" width="${w.toFixed(1)}" height="24" rx="6"/>
      ${v ? html`<text class="gr-texto gr-texto--valor${dentro ? ' gr-texto--blanco' : ''}" x="${dentro ? (ix + w - 6).toFixed(1) : Math.min(ix + w + 6, W - ix - tw + 6).toFixed(1)}" y="${y + 18}" ${dentro ? 'text-anchor="end"' : ''}>${txt}</text>` : ''}`;
  };
  return html`<svg class="gr gr--meses" viewBox="0 0 ${W} ${H}" role="group" aria-label="Entró y salió por mes">
    ${marcas.map((m, i) => html`<line class="gr-guia" x1="${(ix + m * esc).toFixed(1)}" x2="${(ix + m * esc).toFixed(1)}" y1="${sup}" y2="${yEje}"/>
      <text class="gr-texto gr-texto--eje" x="${(ix + m * esc).toFixed(1)}" y="${yEje + 22}" text-anchor="${i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}">${compacto(m)}</text>`)}
    ${f.map((x, i) => {
      const y = sup + i * fila;
      const etiqueta = `${x.largo || x.nombre}: entró ${formato(x.entro || 0)}, salió ${formato(x.salio || 0)}`;
      return html`<g class="gr-mes" tabindex="0" role="button" data-gr-mes="${x.clave}" data-entro="${x.entro || 0}" data-salio="${x.salio || 0}" aria-label="${etiqueta}">
        <rect class="gr-mes__fondo" x="0" y="${y}" width="${W}" height="${fila - 2}" rx="8"/>
        <text class="gr-texto" x="${ix}" y="${y + 17}">${corto(x.nombre, 14)}</text>
        ${barra(x.entro, y + 22, 'gr-barra')}
        ${barra(x.salio, y + 48, 'gr-barra gr-barra--salio')}
      </g>`;
    })}
    <line class="gr-eje" x1="${ix}" x2="${W - ix}" y1="${yEje}" y2="${yEje}"/>
  </svg>
  <div class="gr-leyenda" aria-hidden="true"><span><i class="gr-chip"></i>Entró</span><span><i class="gr-chip gr-chip--salio"></i>Salió</span></div>`;
}
