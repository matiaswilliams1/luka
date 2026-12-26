// El nombre «Luka$» con trazos propios: en la entrada son tubos de perla en 3D; en el encabezado, los mismos trazos en plano.
const NOM = [ // s: recta x1,y1,x2,y2 · a: arco cx,cy,radio,desde,barrido (grados). Alto 101, base en 92.
  [['s', 8, 8, 8, 70], ['a', 30, 70, 22, 180, -90], ['s', 30, 92, 52, 92]],
  [['s', 80, 40, 80, 69], ['a', 103, 69, 23, 180, -180], ['s', 126, 40, 126, 92]],
  [['s', 154, 8, 154, 92], ['s', 196, 40, 156, 70], ['s', 172, 59, 198, 92]],
  [['a', 252, 66, 25.5, 0, -360], ['s', 277.5, 40, 277.5, 92]],
  [['a', 325, 34.25, 16.25, -25.8, -244.2], ['a', 325, 66.75, 16.25, -90, 244.2], ['s', 325, 18, 325, 6], ['s', 325, 83, 325, 95]],
], nomRad = Math.PI / 180, nomLargo = (t) => (t[0] === 's' ? Math.hypot(t[3] - t[1], t[4] - t[2]) : Math.abs(t[5]) * nomRad * t[3]);
export const NOM_X = [30, 103, 176, 256, 325], NOM_CENTRO = 174.7; // centro de cada letra y del nombre entero

/** Los trazos de cada letra dibujados hasta `p[i]` (0 nada, 1 completa), listos para la tarjeta de video. */
export function nomTrazos(p) {
  const A = new Float32Array(80), B = new Float32Array(80).fill(-1);
  NOM.forEach((letra, i) => {
    let queda = p[i] * letra.reduce((s, t) => s + nomLargo(t), 0);
    letra.forEach((t, j) => {
      const l = nomLargo(t), f = Math.min(1, queda / l), o = (i * 4 + j) * 4; queda -= l; if (f <= 0) return;
      if (t[0] === 's') { A.set([t[1] - NOM_X[i], 50.5 - t[2], t[1] + (t[3] - t[1]) * f - NOM_X[i], 50.5 - t[2] - (t[4] - t[2]) * f], o); B.set([0, 0, 0, 0], o); }
      else { const m = -(t[4] + t[5] * f / 2) * nomRad, h = Math.abs(t[5] * f / 2) * nomRad; A.set([t[1] - NOM_X[i], 50.5 - t[2], Math.cos(m), Math.sin(m)], o); B.set([t[3], Math.sin(h), Math.cos(h), 1], o); }
    });
  });
  return { A, B };
}
/** El mismo nombre como dibujo plano para el encabezado. */
export function nomSvg() {
  const n = (x) => +x.toFixed(2), pt = (t, a) => `${n(t[1] + t[3] * Math.cos(a * nomRad))} ${n(t[2] + t[3] * Math.sin(a * nomRad))}`;
  const d = (letra) => letra.map((t) => (t[0] === 's' ? `M${t[1]} ${t[2]}L${t[3]} ${t[4]}` : `M${pt(t, t[4])}` + [.5, 1].map((f) => `A${t[3]} ${t[3]} 0 0 ${t[5] > 0 ? 1 : 0} ${pt(t, t[4] + t[5] * f)}`).join(''))).join('');
  return `<svg viewBox="0 0 349.4 101" fill="none" stroke-width="19" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path stroke="currentColor" d="${NOM.slice(0, 4).map(d).join('')}"/><path stroke="#edb665" d="${d(NOM[4])}"/></svg>`;
}

export const NOM_V = `in vec2 v; uniform vec2 R; uniform vec4 LT[5]; out vec2 q; flat out int i; void main(){ i=gl_InstanceID; q=v*vec2(76.,92.); gl_Position=vec4((LT[i].xy+q*LT[i].z)/R*2.-1.,0.,1.); }`; // LT: centro, tamaño y visibilidad
export const NOM_F = `in vec2 q; flat in int i; uniform vec4 LT[5], ES[5], TA[20], TB[20]; out vec4 o; // ES: grueso, neón, brillo que pasa, plano
vec3 tra(vec2 p, vec4 a, vec4 b){ // distancia al trazo y cuál es su punto más cercano
  if(b.w<0.) return vec3(1e3); vec2 q; if(b.w<.5){ vec2 d=a.zw-a.xy; q=a.xy+d*clamp(dot(p-a.xy,d)/max(dot(d,d),1e-4),0.,1.); }
  else { vec2 r=p-a.xy; float s=a.w*r.x-a.z*r.y; r=vec2(abs(s),dot(a.zw,r)); r=b.x*(b.z*r.x>b.y*r.y?b.yz:r/max(length(r),1e-4)); q=a.xy+(s<0.?-r.x:r.x)*vec2(a.w,-a.z)+r.y*a.zw; }
  return vec3(length(p-q),q); }
float D(vec2 p){ int j=i*4; vec3 d=tra(p,TA[j],TB[j]); for(int k=1;k<4;k++){ vec3 e=tra(p,TA[j+k],TB[j+k]); vec2 a=p-d.yz, b=p-e.yz; float c=dot(a,b)/max(length(a)*length(b),1e-4); d=vec3(smin(d.x,e.x,max(min(distance(d.yz,e.yz)*.7,4.*smoothstep(.95,.5,c)),.001)),e.x<d.x?e.yz:d.yz); } return d.x; } // las uniones se funden; donde un trazo sigue al otro no engordan
void main(){
  float g=ES[i].x, ne=ES[i].y, d=D(q), px=1./LT[i].z, a=clamp((g-d)/px+.5,0.,1.); bool peso=i==4; vec3 c=vec3(0.);
  if(a>0.){ vec2 e=vec2(.6,0.), gr=vec2(D(q+e)-D(q-e),D(q+e.yx)-D(q-e.yx))/1.2; float u=clamp(d/g,0.,1.); vec3 n=normalize(vec3(gr*u,sqrt(max(1.-u*u,0.))+.06)), r=reflect(vec3(0.,0.,-1.),n), s=estudio(r); float f=pow(max(1.-n.z,0.),3.), l=max(dot(n,LUZ),0.), w=dot(n,LUZ)*.5+.5;
    if(peso){ vec3 t=mix(vec3(1.,.50,.22),vec3(1.,.82,.50),w); s=mix(s,vec3(dot(s,vec3(.3,.5,.2))),.6); c=t*s*(.75+.4*f)+t*(.26+.30*w+l*.36); c=mix(c,vec3(.956,.736,.388),ES[i].w); }
    else { vec3 iris=mix(vec3(.93,.70,.46),vec3(1.,.97,.93),.5+.5*cos(6.2831*(.15+n.z*.85+q.y*.004))), b=mix(vec3(.97,.94,1.),iris,.14+.25*f); c=b*(mix(vec3(.56,.42,.98),vec3(1.),w)*.86+l*.40)+s*(.06+.45*f); c=mix(c,vec3(.988,.987,.984),ES[i].w); }
    float ba=q.x+q.y*.45-ES[i].z; c+=vec3(1.)*exp(-ba*ba*.012)*.55; c=mix(c,mix(vec3(1.3,1.18,1.42),vec3(.74,.40,1.25),pow(max(1.-n.z,0.),2.2)),ne); if(peso) c=mix(c,vec3(1.3,1.02,.74),ne*.7); }
  float fu=max(d-g,0.); vec3 hal=(peso?vec3(1.,.55,.30):vec3(.62,.36,1.))*ne*(.85*exp(-fu*.16)+.35*exp(-fu*.05));
  float so=.34*exp(-cua(max(D(q+vec2(0.,3.5))-g,0.)*.085))*(1.-ne)*(1.-ES[i].w); // sombra suave que lo despega del fondo
  vec2 bo=abs(q)/vec2(76.,92.); float ve=LT[i].w, orl=smoothstep(1.,.62,max(bo.x,bo.y)); hal*=orl; so*=orl; o=vec4(tierra(clamp(c,0.,1.)*a+(vec3(.075,.012,.26)*so+hal)*(1.-a)),max(a,so*(1.-a)))*ve; }`;
