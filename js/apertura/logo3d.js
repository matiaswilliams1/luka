// La L y la moneda. La L es un tubo sobre tres arcos: con otros ángulos, los mismos tres arcos se cierran en el anillo del reloj.
export const LOG_V = `in vec2 v; uniform vec4 CAJA; void main(){ gl_Position=vec4(mix(CAJA.xy,CAJA.zw,v*.5+.5),0.,1.); }`;
// Estudio de luces que comparten el logo y el nombre: cajas de luz, reflejo de la ciudad encendida y unión suave.
export const LOG_LUZ = `uniform float LUZC; const vec3 LUZ=vec3(-.4767,.6674,.5721);
float smin(float a, float b, float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float caja(vec3 d, vec3 c, vec3 u, vec3 v, vec2 m){ float k=dot(d,c); if(k<=0.) return 0.; vec3 q=d/k-c; vec2 s=abs(vec2(dot(q,u),dot(q,v)))-m; return 1.-smoothstep(-.05,.16,max(s.x,s.y)); }
vec3 estudio(vec3 d){
  vec3 c=mix(vec3(.13,.02,.46),vec3(.56,.42,.98),smoothstep(-.9,.9,d.y));
  c+=vec3(1.7,1.62,1.75)*caja(d,normalize(vec3(-.55,.8,.55)),normalize(vec3(.55,0,.55)),normalize(vec3(-.4,-.6,.45)),vec2(.5,.32));
  c+=vec3(1.25,.72,.62)*caja(d,normalize(vec3(.95,.1,.35)),vec3(0,1,0),normalize(vec3(-.35,0,.95)),vec2(.75,.13));
  c+=vec3(.35,.5,1.2)*caja(d,normalize(vec3(-.9,-.35,.2)),vec3(0,1,0),normalize(vec3(.2,0,.9)),vec2(.5,.12));
  c+=vec3(1.,.50,.34)*LUZC*.42*exp(-cua((d.y+.30)*3.2)); // la ciudad encendida, abajo
  return c; }
`;
export const LOG_F = `uniform vec2 C; uniform float GRAB, P, SL, SC, GR, NEON, ARO, ESM, FIN, BRI, VER, VERM; uniform mat3 ML, MC; uniform vec3 TL, TC; uniform vec4 AA[3]; uniform vec3 AB[3]; out vec4 o;
const float D=7., ANI=.6685;
float tramo(vec2 p, vec4 a, vec3 b){ p-=a.xy; p=vec2(abs(a.w*p.x-a.z*p.y),a.z*p.x+a.w*p.y); return b.z*p.x>b.y*p.y?length(p-b.x*b.yz):abs(length(p)-b.x); }
float eje(vec3 p){ return min(min(tramo(p.xy,AA[0],AB[0]),tramo(p.xy,AA[1],AB[1])),tramo(p.xy,AA[2],AB[2])); }
float ele(vec3 p){ p=ML*(p-TL)/SL; return (length(vec2(eje(p),p.z))-GR)*SL; }
float arco(vec2 p){ vec2 q=p-vec2(0.,.1); float a=atan(q.y,q.x), r=.1;
  return (a>-1.5708&&a<.45)?min(length(q-r*vec2(cos(.45),sin(.45))),length(q-vec2(0.,-r))):abs(length(q)-r); }
float peso(vec2 p){ p/=1.22; float y=abs(p.y); return (min(min(arco(p),arco(-p)),length(vec2(p.x,y-clamp(y,.2,.265))))-.036)*1.22; }
float seg(vec2 p, vec2 a, vec2 b){ p-=a; b-=a; return length(p-b*clamp(dot(p,b)/dot(b,b),0.,1.)); }
float mil(vec2 p){ // «1.000» en relieve
  float x=p.x-.095, k=clamp(floor(x/.158+.5),-1.,1.); x-=.158*k;
  float d=abs(length(vec2(x,p.y-clamp(p.y,-.062,.062)))-.050); d=min(d,min(seg(p,vec2(-.245,-.112),vec2(-.245,.112)),seg(p,vec2(-.245,.112),vec2(-.300,.062)))); return min(d,length(p-vec2(-.168,-.106))-.006)-.0235; }
float moneda(vec3 p){ if(VERM<.01) return 9.; p=MC*(p-TC)/SC; float l=length(p.xy), z=abs(p.z);
  vec2 w=vec2(l,z)-vec2(.455,.055); float d=min(max(w.x,w.y),0.)+length(max(w,0.))-.045; if(d>.12) return d*SC;
  bool re=p.z<0.; float ar=re?ARO:.392; vec2 v=vec2(l-ar,(re&&ESM>.5?.083:.066+.05*(.15-l*l))-z); d=-smin(-d,-smin(-v.x,-v.y,.02),.02);
  if(!(re&&ESM>.5)){ float s=max(re?mil(vec2(p.x,-p.y)):peso(p.xy),z-.1); d=smin(d,max(s,-z),.032); }
  return d*SC; }
vec2 mapa(vec3 p){ float a=VER>.01?ele(p):9., b=moneda(p); return a<b?vec2(a,1.):vec2(b,2.); }
vec4 normal(vec3 p, float d, out float ao){ vec3 n=vec3(0.); float l=1., h; for(int i=min(int(P),0);i<5;i++){ vec3 e=2.*vec3(((i+3)>>1)&1,(i>>1)&1,i&1)-1.; if(i>3){ l=length(n); n/=l; } h=mapa(p+(i<4?e*d:n*.16)).x; if(i<4) n+=e*h; } ao=h; return vec4(n,l/(4.*d)); } // en ciclo: se prepara más rápido; el cuarto valor baja de 1 donde hay un filo más fino que d
vec3 pinta(vec3 p, vec3 n, vec3 rd, float m, vec3 refl, float so, float ao){
  float f=pow(max(0.,1.-max(dot(n,-rd),0.)),4.), l=max(dot(n,LUZ),0.), w=dot(n,LUZ)*.5+.5;
  if(m<1.5){ vec3 iris=mix(vec3(.93,.70,.46),vec3(1.,.97,.93),.5+.5*cos(6.2831*(.15+dot(n,-rd)*.85+p.y*.12))), b=mix(vec3(.95,.91,1.),iris,.20+.30*f);
    vec3 c=b*(mix(vec3(.50,.36,.95),vec3(1.),w)*.80*mix(.55,1.,ao)+l*so*.40)+refl*(.07+.60*f);
    c+=vec3(1.,.50,.36)*LUZC*.34*max(-n.y,0.)*(.6+.4*ao); if(FIN>0.){ vec2 u=p.xy/ANI; float g=clamp((u.x-u.y)*.25+.5,0.,1.); c=mix(c,g<.5?mix(vec3(1.),vec3(.914,.832,.679),g*2.):mix(vec3(.914,.832,.679),vec3(.714,.500,.249),g*2.-1.),FIN); } return mix(c,mix(vec3(1.32,1.20,1.42),vec3(.74,.40,1.25),pow(max(1.-max(dot(n,-rd),0.),0.),2.2)),NEON*.94); }
  vec3 q=MC*(p-TC)/SC, s=vec3(0.); vec2 u=(p-TC).xy/SC+.5; u.y=1.-u.y; float k=1.; // u: el mismo sitio en el disco del reloj
  if(ESM>.5&&q.z<0.){ k=clamp((length(q.xy)-ARO+.004)*P*SC+.5,0.,1.); // reverso de esmalte: idéntico al disco del reloj, con el borde suave
    float g=length(u-vec2(.34,.22))/1.0218;
    vec3 a=vec3(.632,.360,.193), b=vec3(.409,.207,.103), c=vec3(.222,.110,.056); s=(g<.52?mix(a,b,g/.52):mix(b,c,(g-.52)/.48))+refl*(.10+.55*f)*(1.-FIN); if(k<.01) return s; }
  vec3 t=mix(vec3(1.,.55,.25),vec3(1.,.81,.48),w); if(length(q.xy)<.392) t*=mix(vec3(1.),vec3(.66,.42,.28),smoothstep(.010,-.010,q.z>0.?peso(q.xy):mil(vec2(q.x,-q.y)))*(q.z>0.?GRAB:.85)); t=t*refl*(.92+.4*f)*mix(.6,1.,ao)+t*((.19+.24*w)*ao+l*so*.36)+vec3(1.,.8,.7)*f*.3;
  if(FIN>0.){ float g=(u.x+u.y)*.5; vec3 a=vec3(.972,.831,.535), b=vec3(.841,.585,.266); t=mix(t,g<.3?mix(vec3(1.,.975,.852),a,g/.3):g<.62?mix(a,b,(g-.3)/.32):mix(b,vec3(.585,.366,.159),(g-.62)/.38),FIN); } // y termina con el mismo degradado del aro
  return mix(s,t,k); }
vec3 luzDe(vec3 p, vec3 rd, float m, out float liso){ float ha; vec4 nn=normal(p,.6/P/(m>1.5?max(.35,abs((MC*rd).z)):1.),ha); vec3 n=nn.xyz; liso=nn.w;
  if(m>1.5){ vec3 q=MC*(p-TC)/SC; float l=length(q.xy), k=smoothstep(.484,.496,l)*smoothstep(.075,.055,abs(q.z)); if(k>0.) n=normalize(n+transpose(MC)*vec3(-q.y,q.x,0.)/l*sin(atan(q.y,q.x)*72.)*.38*k*smoothstep(50.,150.,P*SC)); } // canto estriado, como una moneda de verdad
  vec3 r=reflect(rd,n); float so=1., ao=clamp(.35+.65*ha/.16,0.,1.);
  vec3 e; if(m>1.5){ // metal: la cara plana mira un trozo ancho del estudio, no un solo punto
    vec3 rr=normalize(r+vec3((p-TC).xy*.9,0.)); e=estudio(rr)+vec3(1.6,1.4,1.2)*caja(rr,vec3(.719,.220,.659),vec3(-.62,.62,.47),vec3(-.31,-.75,.59),vec2(.12,.9)); e=mix(e,vec3(dot(e,vec3(.3,.5,.2))),.66)+vec3(.46,.40,.40)*smoothstep(.25,-.65,rr.y)+vec3(.80,.70,.60)*exp(-cua((rr.y+.30)*4.5)); // y rebote de luz desde la calle, para que nunca se vea café
  } else e=estudio(r);
  if(m>1.5) e=mix(e,min(e,vec3(1.)),smoothstep(.90,.98,-(MC*n).z)); float t=.05, ce=1., tc=2.5, q=0.; bool luz=true;
  for(int i=min(int(P),0);i<34;i++){ vec2 h=mapa(p+n*.02+(luz?LUZ:r)*t); // primero la sombra; después, lo que se refleja de la otra pieza, con borde suave
    if(luz){ so=clamp(min(so,9.*h.x/t),0.,1.); t+=clamp(h.x,.05,.25); if(so<.01||t>2.5||i>12){ luz=false; t=.06; } }
    else { if(h.y!=m&&h.x/t<ce){ ce=h.x/t; tc=t; q=h.y; } if(h.x<.004) break; t+=h.x; if(t>2.5) break; } }
  if(q>.5) e=mix(e,q<1.5?mix(vec3(1.02,.95,1.22),vec3(.72,.60,1.02),smoothstep(.1,-.5,(p+r*tc).y)):vec3(1.,.66,.38),(1.-smoothstep(.0,.16,ce))*(1.-smoothstep(.2,1.6,tc))*.85);
  return pinta(p,n,rd,m,e,so,ao); }
bool cerca3(vec3 ro, vec3 rd, vec3 c, float r){ vec3 q=c-ro; float b=dot(q,rd); return dot(q,q)-b*b<r*r; }
void main(){
  vec2 uv=(gl_FragCoord.xy-C)/P; vec3 ro=vec3(0.,0.,D), rd=normalize(vec3(uv,-D)), col=vec3(0.); vec4 suma=vec4(0.);
  if((VER>.01&&cerca3(ro,rd,TL,1.42*SL))||(VERM>.01&&cerca3(ro,rd,TC,.56*SC))){
    int n=1; for(int j=0;j<n;j++){ // lo liso se mira una vez; los filos, cuatro
      vec3 rj=j<1?rd:normalize(vec3(uv+.4*vec2(cos(float(j)*2.0944),sin(float(j)*2.0944))/P,-D));
      float t=D-2.3, mejor=1e3, tm=t, pa=1e3, a=0., liso=1.; vec2 h=vec2(0.), hm=vec2(0.); bool toca=false, roza=false;
      for(int i=0;i<80;i++){ h=mapa(ro+rj*t); if(h.x<.0010){ toca=true; break; } float px=h.x*P*D/t; if(px>pa&&pa<1.) roza=true; pa=px; if(px<mejor){ mejor=px; tm=t; hm=h; } t+=h.x*.94; if(t>D+2.) break; }
      if(toca) a=1.; else if(mejor<1.){ a=1.-mejor; t=tm; h=hm; }
      if(a>0.){ vec3 c=luzDe(ro+rj*t,rj,h.y,liso); a*=h.y<1.5?VER:VERM; suma+=vec4(clamp(mix(c/(1.+.18*c)*1.12,c,FIN),0.,1.)*a,a); }
      if(j<1&&toca&&(roza||liso<.985)) n=4;
    }
    suma/=float(n);
  }
  float a=suma.a; col=suma.rgb/max(a,1e-4);
  // resplandor del hilo de neón y de la moneda
  vec3 g=vec3(0.); if(NEON>.003&&VER>.01){ vec3 q=ML*(ro+rd*((D-TL.z)/-rd.z)-TL)/SL; float d=max(eje(vec3(q.xy,0.))-GR*.6,0.); g+=vec3(.62,.36,1.)*NEON*VER*(.85*exp(-d*13.)+.42*exp(-d*3.4))+vec3(1.,.70,.62)*NEON*VER*.55*exp(-d*30.); }
  if(BRI>.003){ float d=max(moneda(ro+rd*((D-TC.z)/-rd.z)),0.); g+=vec3(1.,.62,.36)*BRI*(.62*exp(-d*9.)+.30*exp(-d*3.2)); }
  col=pow(clamp(col,0.,1.),vec3(mix(.96,1.,FIN))); o=vec4(tierra(col*a+g*(1.-.75*a)),a); }`;

/* ---------- los tres arcos ---------- */
const LOG_R = .40, LOG_LARGO = [.86 - LOG_R + .34, LOG_R * Math.PI / 2, 1.08 - LOG_R + .34], LOG_TOTAL = LOG_LARGO[0] + LOG_LARGO[1] + LOG_LARGO[2], logMez = (a, b, k) => a + (b - a) * k;
/** k: 0 es la L, 1 un anillo de radio R alrededor de la moneda. Se ve el trazo entre `desde` y `hasta` (0 punta del pie, 1 punta de arriba). `vuelta`: giro extra del anillo. */
export function logArcos(k, hasta, R, vuelta, desde = 0) {
  const esc = logMez(1, 2 * Math.PI * R / LOG_TOTAL, k), th = LOG_LARGO.map((l, i) => logMez(i === 1 ? Math.PI / 2 : .02, 2 * Math.PI * l / LOG_TOTAL, k));
  // el ancla es la mitad de la esquina: de ahí sale el pie hacia un lado y el poste hacia el otro
  const giro = vuelta * k, h = Math.PI * .75 + giro, a1 = [LOG_R - .52 + LOG_R * Math.cos(Math.PI * 1.25), LOG_R - .56 + LOG_R * Math.sin(Math.PI * 1.25)], a2 = [R * Math.cos(Math.PI * 1.25 + giro), R * Math.sin(Math.PI * 1.25 + giro)];
  const M = [logMez(a1[0], a2[0], k), logMez(a1[1], a2[1], k)], r = LOG_LARGO.map((l, i) => l * esc / th[i]);
  const centro = (p, rumbo, rad) => [p[0] + rad * Math.cos(rumbo - Math.PI / 2), p[1] + rad * Math.sin(rumbo - Math.PI / 2)], punto = (c, rumbo, rad) => [c[0] + rad * Math.cos(rumbo + Math.PI / 2), c[1] + rad * Math.sin(rumbo + Math.PI / 2)];
  const cE = centro(M, h, r[1]), ini = h + th[1] / 2, fin = h - th[1] / 2, pE = punto(cE, ini, r[1]), pP = punto(cE, fin, r[1]);
  const T = [{ c: centro(pE, ini, r[0]), a: ini + th[0], th: th[0], r: r[0] }, { c: cE, a: ini, th: th[1], r: r[1] }, { c: centro(pP, fin, r[2]), a: fin, th: th[2], r: r[2] }];
  const A = [], B = []; let va = 0, punta = null;
  T.forEach((q, i) => {
    const [u, v] = [desde, hasta].map((x) => Math.max(0, Math.min(1, (x * LOG_TOTAL - va) / LOG_LARGO[i]))); va += LOG_LARGO[i];
    if (v <= 0 && i) { A.push(...A.slice(-4)); B.push(...B.slice(-3)); return; }
    const m = q.a - q.th * (u + v) / 2 + Math.PI / 2, s = Math.max(q.th * (v - u) / 2, 1e-4); A.push(q.c[0], q.c[1], Math.cos(m), Math.sin(m)); B.push(q.r, Math.sin(s), Math.cos(s)); punta = punto(q.c, q.a - q.th * v, q.r);
  });
  return { A: new Float32Array(A), B: new Float32Array(B), punta, otra: punto(T[0].c, T[0].a - T[0].th * Math.min(1, desde * LOG_TOTAL / LOG_LARGO[0]), T[0].r) };
}
export const logRot = (x, y, z) => { // rotación del mundo al objeto, por columnas
  const [a, b, c, d, e, f] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)];
  return [c * e, -c * f, d, a * f + b * d * e, a * e - b * d * f, -b * c, b * f - a * d * e, b * e + a * d * f, a * c];
};
export const LOGO = { rl: [-.12, .42, 0], tl: [0, 0, 0], sl: 1, rc: [-.12, .42, 0], tc: [.342, .262, 0], sc: 1.06, gr: .30, neon: 0, ver: 1, verm: 1, aro: .392, esm: 0, grab: .3, fin: 0, luzc: 0, bri: 0, arcos: logArcos(0, 1, .66, 0) };
