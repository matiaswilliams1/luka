// Junta la ciudad, la L, la moneda y los efectos, y los pinta en vivo (sin librerías ni videos).
import { CIU_CAB, CIU_CIELO_V, CIU_CIELO_F, CIU_EDI_V, CIU_EDI_F, CIU_SUE_V, CIU_SUE_F, ciuManzanas, ciuCubo, ciuRollo } from './ciudad.js';
import { LOG_V, LOG_F, LOG_LUZ, LOGO, logRot } from './logo3d.js';
import { NOM_V, NOM_F, nomTrazos } from './nombre.js';

const PLANO = `in vec2 v; out vec2 u; void main(){ u=v*.5+.5; gl_Position=vec4(v,0.,1.); }`;
const BAJA = `in vec2 u; uniform sampler2D A; uniform vec2 PX; uniform float FUEGO; out vec4 o;
vec3 q(vec2 d){ vec4 c=texture(A,u+d*PX); return c.rgb*mix(1.,c.a,FUEGO); } void main(){ o=vec4((q(vec2(-1,-1))+q(vec2(1,-1))+q(vec2(-1,1))+q(vec2(1,1)))*.25,1.); }`;
const NIEBLA = `in vec2 u; uniform sampler2D A; uniform vec2 PX; out vec4 o; void main(){ vec3 c=texture(A,u).rgb*.227027; c+=(texture(A,u+PX*1.384615).rgb+texture(A,u-PX*1.384615).rgb)*.316216; c+=(texture(A,u+PX*3.230769).rgb+texture(A,u-PX*3.230769).rgb)*.070270; o=vec4(c,1.); }`;
// Montaje final: onda que deforma la imagen, resplandor, destello, viñeta y un grano mínimo para que los degradados no hagan franjas.
const MONTA = `in vec2 u; uniform sampler2D A, B1, B2; uniform vec2 R, GOL; uniform float FONDO, RIZO, RADIO, DEST, LUZ; out vec4 o;
void main(){ vec2 px=u*R, d=px-GOL; float l=length(d)+1e-3, a=R.x+R.y, k=(l-RADIO*a)/(a*.030); vec2 s=u-d/l*exp(-k*k)*RIZO*a*.011/R;
  vec2 ab=d/l*exp(-k*k*.6)*RIZO*a*.0020/R; vec3 c=vec3(texture(A,s+ab).r,texture(A,s).g,texture(A,s-ab).b), b1=texture(B1,s).rgb, b2=texture(B2,s).rgb; vec3 bl=b1*.60+b2*.85; c=c*(1.-min(dot(bl,vec3(.34,.42,.10)),.80))+bl;
  vec2 e=abs(d)/a; float g1=DEST*exp(-l/a*11.)*.80, g2=DEST*exp(-e.y*230.)*exp(-e.x*4.6)*.85; c=mix(c,vec3(1.,.72,.42),min(g1,.9)); c=mix(c,vec3(1.,.90,.76),min(g2,.95));
  vec2 w=u-.5; c*=1.-dot(w,w)*mix(.62,.30,LUZ); c=tierra(c/(1.+max(c-.82,0.)*.55));
  c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/170.; o=vec4(clamp(c,0.,1.)*FONDO,FONDO); }`;
// Chispas del golpe (MODO 0) y luces que suben de la ciudad (MODO 1).
const CHISPA_V = `in vec2 v; uniform vec2 R, C; uniform float P, TG, MODO; uniform vec3 ORI, OJO; uniform mat4 VP; out vec2 q; out vec4 k;
void main(){ uint i=uint(gl_InstanceID)+uint(MODO*500.); float a=az(uvec2(i,1u)), b=az(uvec2(i,2u)), c=az(uvec2(i,3u)), d=az(uvec2(i,4u)); q=v; k=vec4(0.); gl_Position=vec4(9.,9.,0.,1.); if(TG<0.) return;
  if(MODO<.5){ float vi=.24+.42*d*d, t=TG; if(t>vi) return; float an=a*6.28318, ve=.9+5.6*b*b; vec3 V=vec3(cos(an)*ve*1.05,abs(sin(an))*ve*.85+.7*c,(c-.35)*ve*.8); vec2 s[2];
    for(int j=0;j<2;j++){ float x=max(t-float(j)*.030,0.); vec3 p=ORI+V*(1.-exp(-2.6*x))/2.6; p.y-=3.1*x*x; s[j]=C+p.xy*P*7./(7.-p.z); }
    vec2 e=s[0]-s[1]; float l=length(e); vec2 n=l>.01?e/l:vec2(0.,1.); float f=1.-t/vi, an2=P*(.010+.016*c)*(.35+.65*f)+.6; vec2 p=mix(s[1],s[0],v.y*.5+.5)+n*v.y*an2+vec2(-n.y,n.x)*v.x*an2; gl_Position=vec4(p/R*2.-1.,0.,1.);
    k=vec4(mix(vec3(1.,.38,.20),vec3(1.,.90,.72),f*f)*(.5+1.1*f),f); }
  else { float t=TG-.10-b*.9; if(t<0.) return; float z=-14.+21.*c, x=(a-.5)*2.*(3.+.75*(13.-z)), su=.55+.9*d; vec3 p=vec3(x+.25*sin(t*1.3+a*40.),.25+t*su*1.5+b*2.2,z); vec4 h=VP*vec4(p,1.); float ta=(.030+.040*d);
    gl_Position=h+vec4(v*ta*vec2(VP[0][0],VP[1][1]),0.,0.); k=vec4((a>.45?vec3(1.,.70,.42):vec3(.86,.78,1.))*(.65+.35*sin(t*5.+a*50.)),smoothstep(0.,.35,t)*smoothstep(3.2,1.6,t)); } }`;
const CHISPA_F = `in vec2 q; in vec4 k; out vec4 o; uniform float MODO; void main(){ float r=length(q), a=MODO<.5?exp(-r*r*3.2)*(1.-smoothstep(.75,1.,r)):exp(-r*r*4.5)*(1.-smoothstep(.7,1.,r)); o=vec4(k.rgb*k.a*a,MODO<.5?0.:k.a*a); }`;
// Destellos: estrella de cuatro puntas (0), halo suave (1) y haz vertical (2). G es centro, tamaño y fuerza.
const LUZ_V = `in vec2 v; uniform vec2 R; uniform vec4 G[6], K[6]; out vec2 q; flat out vec4 k; flat out float f; void main(){ vec4 g=G[gl_InstanceID]; k=K[gl_InstanceID]; q=v; f=g.w; vec2 t=k.w>1.5?vec2(R.x*.05,g.z):vec2(g.z); vec2 c=k.w>1.5?g.xy+vec2(0.,g.z):g.xy; gl_Position=vec4((c+v*t)/R*2.-1.,0.,1.); }`;
const LUZ_F = `in vec2 q; flat in vec4 k; flat in float f; out vec4 o; void main(){ float r=length(q), a; vec2 p=abs(q);
  if(k.w<.5){ a=max(0.,1.-sqrt(p.x)-sqrt(p.y)); a=a*a*1.5+exp(-r*r*150.)*1.5+exp(-r*r*34.)*.38+exp(-r*5.)*.20*(1.-smoothstep(.7,1.,r)); }
  else if(k.w<1.5) a=exp(-r*r*4.)*(1.-smoothstep(.6,1.,r)); else a=(exp(-q.x*q.x*140.)*.9+exp(-q.x*q.x*9.)*.20)*smoothstep(1.,.55,q.y)*smoothstep(-1.,-.97,q.y);
  o=vec4(tierra(k.rgb)*a*f,0.); }`;

export function crearEscena(lienzo, { conservar = false } = {}) {
  const gl = lienzo.getContext('webgl2', { alpha: true, antialias: false, depth: false, preserveDrawingBuffer: conservar });
  if (!gl) return null;
  const extra = gl.getExtension('KHR_parallel_shader_compile'), PR = {};
  for (const [n, v, f] of [['cielo', CIU_CIELO_V, CIU_CIELO_F], ['suelo', CIU_SUE_V, CIU_SUE_F], ['edificio', CIU_EDI_V, CIU_EDI_F], ['logo', LOG_V, LOG_LUZ + LOG_F], ['nombre', NOM_V, LOG_LUZ + NOM_F], ['baja', PLANO, BAJA], ['niebla', PLANO, NIEBLA], ['monta', PLANO, MONTA], ['chispa', CHISPA_V, CHISPA_F], ['luz', LUZ_V, LUZ_F]]) {
    const p = gl.createProgram(), sh = [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].map(([t, s]) => { const x = gl.createShader(t); gl.shaderSource(x, CIU_CAB + s.replace(/\/\/.*|\/\*[^]*?\*\//g, '')); gl.compileShader(x); gl.attachShader(p, x); return x; });
    ['v', 'n', 'a', 'b', 'c'].forEach((a, i) => gl.bindAttribLocation(p, i, a)); gl.linkProgram(p); PR[n] = { p, sh, u: {} };
  }
  const usa = (n) => { const q = PR[n]; gl.useProgram(q.p); return new Proxy(q.u, { get: (o, k) => (k in o ? o[k] : (o[k] = gl.getUniformLocation(q.p, k))) }); };
  const revisa = () => { for (const [n, q] of Object.entries(PR)) if (!gl.getProgramParameter(q.p, gl.LINK_STATUS)) throw new Error(n + ': ' + (q.sh.map((s) => gl.getShaderInfoLog(s)).join(' ') || gl.getProgramInfoLog(q.p))); };

  // formas: un triángulo que tapa la pantalla, un cuadro y la ciudad entera
  const datos = (d) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return b; };
  const forma = (d) => { const o = gl.createVertexArray(); gl.bindVertexArray(o); datos(new Float32Array(d)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); return o; };
  const PLENO = forma([-1, -1, 3, -1, -1, 3]), CUADRO = forma([-1, -1, 1, -1, -1, 1, 1, 1]);
  const copias = (malla, piezas) => { // una malla repetida muchas veces, cada copia con sus 12 números
    const o = gl.createVertexArray(); gl.bindVertexArray(o); datos(malla); for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); }
    datos(piezas); for (const i of [2, 3, 4]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, (i - 2) * 16); gl.vertexAttribDivisor(i, 1); } return [o, malla.length / 8, piezas.length / 12]; };
  const manz = ciuManzanas(), CIUDAD = [copias(ciuCubo(), manz.cajas), copias(ciuRollo(), manz.rollos)];
  gl.bindVertexArray(null);

  // mesas de trabajo: la escena con bordes suavizados y dos niveles de resplandor
  let W = 0, H = 0, M = null, muestras = 4;
  const textura = (w, h) => { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h }; };
  const borra = () => { if (!M) return; for (const x of [M.esc, M.a1, M.b1, M.a2, M.b2, M.ref]) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); } gl.deleteFramebuffer(M.ms); M.rb.forEach((r) => gl.deleteRenderbuffer(r)); M = null; };
  const medir = (w, h, n = muestras) => {
    borra(); muestras = Math.min(n, gl.getParameter(gl.MAX_SAMPLES)); W = lienzo.width = w; H = lienzo.height = h; const q = (n) => [Math.max(2, Math.round(w / n)), Math.max(2, Math.round(h / n))];
    M = { esc: textura(w, h), a1: textura(...q(4)), b1: textura(...q(4)), a2: textura(...q(16)), b2: textura(...q(16)), ref: textura(...q(2)), ms: gl.createFramebuffer(), rb: [gl.createRenderbuffer(), gl.createRenderbuffer(), gl.createRenderbuffer()] };
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.bindRenderbuffer(gl.RENDERBUFFER, M.rb[2]); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, M.ref.w, M.ref.h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, M.rb[2]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, M.ms); for (const [i, f, a] of [[0, gl.RGBA8, gl.COLOR_ATTACHMENT0], [1, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) { gl.bindRenderbuffer(gl.RENDERBUFFER, M.rb[i]); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, muestras, f, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, a, gl.RENDERBUFFER, M.rb[i]); }
  };
  const matriz = ({ E, giro = 0, f, cx, hy }) => { // cámara de arquitecto: el horizonte se corre sin inclinar los edificios
    const s = Math.sin(giro), c = Math.cos(giro), d = [s, 0, -c], r = [c, 0, s], de = d[0] * E[0] + d[2] * E[2], ax = 2 * f / W, ox = 2 * cx / W - 1, ay = 2 * f / H, oy = 2 * hy / H - 1, n = .12, l = 2500, A = (l + n) / (l - n), B = -2 * l * n / (l - n);
    const X = [ax * r[0] + ox * d[0], 0, ax * r[2] + ox * d[2]], Y = [oy * d[0], ay, oy * d[2]];
    return new Float32Array([X[0], Y[0], A * d[0], d[0], 0, ay, 0, 0, X[2], Y[2], A * d[2], d[2], -(X[0] * E[0] + X[2] * E[2]), -(ay * E[1] + oy * de), -A * de + B, -de]); };

  const pinta = (o, n = 3, veces = 0, modo = gl.TRIANGLES) => { gl.bindVertexArray(o); veces ? gl.drawArraysInstanced(modo, 0, n, veces) : gl.drawArrays(modo, 0, n); };
  const en = (x) => { gl.bindFramebuffer(gl.FRAMEBUFFER, x ? x.f : null); gl.viewport(0, 0, x ? x.w : W, x ? x.h : H); };
  const toma = (i, x) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x.t); };

  function ciudad(e) {
    const VP = matriz(e.cam), ojo = e.cam.E; let u;
    const comunes = (u) => { gl.uniformMatrix4fv(u.VP, false, VP); gl.uniform3f(u.OJO, ...ojo); gl.uniform1f(u.ONDA, e.onda); gl.uniform1f(u.LUZ, e.luz); gl.uniform1f(u.T, e.t); gl.uniform1f(u.PULSO, e.pulso); gl.uniform1f(u.FPUL, e.fpul); gl.uniform1f(u.FFARO, e.faro); gl.uniform1f(u.DEST, e.dest); };
    const cielo = (q) => { u = usa('cielo'); gl.uniform2f(u.CEN, e.cam.cx * q, e.cam.hy * q); gl.uniform1f(u.F, e.cam.f * q); gl.uniform1f(u.REV, q < 1 ? 1 : 0); gl.uniform1f(u.LUZ, e.luz); gl.uniform1f(u.T, e.t); gl.uniform1f(u.ONDA, e.onda); gl.uniform4f(u.HALO, e.halo[0] * q, e.halo[1] * q, e.halo[2] * q, e.halo[3]); pinta(PLENO); };
    const edif = (esp) => { u = usa('edificio'); comunes(u); gl.uniform3f(u.FARO, ...e.farol); gl.uniform1f(u.ESPEJO, esp); gl.frontFace(esp > 0 ? gl.CCW : gl.CW); gl.enable(gl.CULL_FACE); for (const m of CIUDAD) pinta(...m); gl.disable(gl.CULL_FACE); };
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clearDepth(1);
    if (e.reflejo !== false && e.cam.hy > 0) { // la ciudad al revés, solo del horizonte para abajo: es lo que refleja la avenida
      en(M.ref); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, M.ref.w, Math.min(M.ref.h, Math.ceil(e.cam.hy / 2) + 6)); gl.clear(gl.DEPTH_BUFFER_BIT); edif(-1); cielo(M.ref.w / W); gl.disable(gl.SCISSOR_TEST); toma(0, M.ref); gl.generateMipmap(gl.TEXTURE_2D); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, M.ms); gl.viewport(0, 0, W, H); gl.clear(gl.DEPTH_BUFFER_BIT); edif(1);
    if (e.cam.hy > 0) { u = usa('suelo'); comunes(u); toma(0, M.ref); gl.uniform1i(u.REF, 0); gl.uniform2f(u.R, W, H); gl.uniform4f(u.CAM, e.cam.cx, e.cam.hy, e.cam.f, e.cam.giro || 0); gl.uniform1f(u.ESPEJOS, e.reflejo === false ? 0 : 1); pinta(CUADRO, 4, 0, gl.TRIANGLE_STRIP); }
    cielo(1);
    if (e.onda > 0) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); u = usa('chispa'); gl.uniform1f(u.MODO, 1); gl.uniform1f(u.TG, e.onda); gl.uniformMatrix4fv(u.VP, false, VP); pinta(CUADRO, 4, 90, gl.TRIANGLE_STRIP); gl.depthMask(true); gl.disable(gl.BLEND); }
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, M.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, M.esc.f); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    // resplandor en dos tamaños
    const baja = (de, a, fuego) => { en(a); u = usa('baja'); toma(0, de); gl.uniform1i(u.A, 0); gl.uniform2f(u.PX, 1 / de.w, 1 / de.h); gl.uniform1f(u.FUEGO, fuego); pinta(PLENO); };
    const niebla = (x, y) => { u = usa('niebla'); gl.uniform1i(u.A, 0); for (const [de, a, dx, dy] of [[x, y, 1 / x.w, 0], [y, x, 0, 1 / x.h]]) { en(a); toma(0, de); gl.uniform2f(u.PX, dx, dy); pinta(PLENO); } };
    baja(M.esc, M.a1, 1); niebla(M.a1, M.b1); baja(M.a1, M.a2, 0); niebla(M.a2, M.b2);
    en(null); u = usa('monta'); toma(0, M.esc); toma(1, M.a1); toma(2, M.a2); gl.uniform1i(u.A, 0); gl.uniform1i(u.B1, 1); gl.uniform1i(u.B2, 2); gl.uniform2f(u.R, W, H); gl.uniform2f(u.GOL, ...e.gol); gl.uniform1f(u.FONDO, e.fondo); gl.uniform1f(u.RIZO, e.rizo); gl.uniform1f(u.RADIO, e.radio); gl.uniform1f(u.DEST, e.dest); gl.uniform1f(u.LUZ, e.luz); pinta(PLENO);
  }
  return {
    medir, revisa,
    listo: () => !extra || Object.values(PR).every((q) => gl.getProgramParameter(q.p, extra.COMPLETION_STATUS_KHR)),
    /** Pinta un instante. `e` trae todo: cámara, luces, logo y efectos. Las medidas van en puntos del lienzo, contando desde abajo. */
    dibujar(e) {
      if (!M) medir(lienzo.width, lienzo.height);
      en(null); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); if (e.fondo > 0) ciudad(e);
      const l = e.logo; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); let u;
      const luces = (L) => { if (!L.length) return; u = usa('luz'); gl.uniform2f(u.R, W, H); const G = new Float32Array(24), K = new Float32Array(24); L.forEach((x, i) => { G.set(x.slice(0, 4), i * 4); K.set(x.slice(4), i * 4); }); gl.uniform4fv(u.G, G); gl.uniform4fv(u.K, K); pinta(CUADRO, 4, L.length, gl.TRIANGLE_STRIP); };
      luces(e.detras || []);
      if (e.nombre) { const n = e.nombre, z = nomTrazos(n.p); u = usa('nombre'); gl.uniform2f(u.R, W, H); gl.uniform4fv(u['LT[0]'], n.lugar); gl.uniform4fv(u['ES[0]'], n.estilo); gl.uniform4fv(u['TA[0]'], z.A); gl.uniform4fv(u['TB[0]'], z.B); gl.uniform1f(u.LUZC, l ? l.luzc : 0); pinta(CUADRO, 4, 5, gl.TRIANGLE_STRIP); }
      if (l && (l.ver > .01 || l.verm > .01)) {
        u = usa('logo'); const [x0, y0, x1, y1] = e.caja || [0, 0, W, H]; gl.uniform4f(u.CAJA, x0 / W * 2 - 1, y0 / H * 2 - 1, x1 / W * 2 - 1, y1 / H * 2 - 1); gl.uniform2f(u.C, l.cx, l.cy); gl.uniform1f(u.P, l.p);
        for (const [k, v] of [['SL', l.sl], ['SC', l.sc], ['GR', l.gr], ['NEON', l.neon], ['ARO', l.aro], ['ESM', l.esm], ['GRAB', l.grab ?? LOGO.grab], ['FIN', l.fin], ['LUZC', l.luzc], ['BRI', l.bri], ['VER', l.ver], ['VERM', l.verm]]) gl.uniform1f(u[k], v);
        gl.uniformMatrix3fv(u.ML, false, logRot(...l.rl)); gl.uniformMatrix3fv(u.MC, false, logRot(...l.rc)); gl.uniform3f(u.TL, ...l.tl); gl.uniform3f(u.TC, ...l.tc); gl.uniform4fv(u['AA[0]'], l.arcos.A); gl.uniform3fv(u['AB[0]'], l.arcos.B); pinta(CUADRO, 4, 0, gl.TRIANGLE_STRIP);
      }
      gl.blendFunc(gl.ONE, gl.ONE); if (e.chispas > 0 && e.chispas < 1.4) { u = usa('chispa'); gl.uniform1f(u.MODO, 0); gl.uniform1f(u.TG, e.chispas); gl.uniform2f(u.R, W, H); gl.uniform2f(u.C, l.cx, l.cy); gl.uniform1f(u.P, l.p); gl.uniform3f(u.ORI, ...e.origen); pinta(CUADRO, 4, 130, gl.TRIANGLE_STRIP); }
      luces(e.delante || []); gl.disable(gl.BLEND);
    },
    /** Espera a que la tarjeta de video termine: sirve para medir cuánto tarda de verdad. */
    termina() { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); },
    soltar() { const s = gl.getExtension('WEBGL_lose_context'), f = () => (gl.isContextLost() || this.listo() ? s?.loseContext() : setTimeout(f, 200)); f(); }, // si todavía se está preparando, soltarla congelaría la app
  };
}
