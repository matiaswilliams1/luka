// El nombre «Luka$» con trazos propios: en la entrada de bóveda y en el encabezado.
const NOM = [ // s: recta x1,y1,x2,y2 · a: arco cx,cy,radio,desde,barrido (grados). Alto 101, base en 92.
  [['s', 8, 8, 8, 70], ['a', 30, 70, 22, 180, -90], ['s', 30, 92, 52, 92]],
  [['s', 80, 40, 80, 69], ['a', 103, 69, 23, 180, -180], ['s', 126, 40, 126, 92]],
  [['s', 154, 8, 154, 92], ['s', 196, 40, 156, 70], ['s', 172, 59, 198, 92]],
  [['a', 252, 66, 25.5, 0, -360], ['s', 277.5, 40, 277.5, 92]],
  [['a', 325, 34.25, 16.25, -25.8, -244.2], ['a', 325, 66.75, 16.25, -90, 244.2], ['s', 325, 18, 325, 6], ['s', 325, 83, 325, 95]],
], nomRad = Math.PI / 180;
/** El mismo nombre como dibujo plano para el encabezado. */
export function nomSvg() {
  const n = (x) => +x.toFixed(2), pt = (t, a) => `${n(t[1] + t[3] * Math.cos(a * nomRad))} ${n(t[2] + t[3] * Math.sin(a * nomRad))}`;
  const d = (letra) => letra.map((t) => (t[0] === 's' ? `M${t[1]} ${t[2]}L${t[3]} ${t[4]}` : `M${pt(t, t[4])}` + [.5, 1].map((f) => `A${t[3]} ${t[3]} 0 0 ${t[5] > 0 ? 1 : 0} ${pt(t, t[4] + t[5] * f)}`).join(''))).join('');
  return `<svg viewBox="0 0 349.4 101" fill="none" stroke-width="19" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path stroke="currentColor" d="${NOM.slice(0, 4).map(d).join('')}"/><path stroke="#9fe3cb" d="${d(NOM[4])}"/></svg>`;
}
