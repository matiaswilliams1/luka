// La ciudad de la entrada: rascacielos, avenida mojada, cerros con luces y cielo. Se arma con números, sin modelos ni fotos.
export const CIU_CAB = `#version 300 es
precision highp float; precision highp int;
float az(uvec2 v){ uint x=v.x*1597334677u^v.y*3812015801u; x=(x^(x>>15u))*2246822519u; x^=x>>13u; x*=3266489917u; x^=x>>16u; return float(x>>8u)/16777216.; }
float cua(float x){ return x*x; } // el cuadrado va así: con pow(x,2.) y x negativo, los iPhone pintan manchas negras
float ruido(vec2 p){ vec2 i=floor(p), f=p-i; f=f*f*(3.-2.*f); uvec2 u=uvec2(ivec2(i)+32768); return mix(mix(az(u),az(u+uvec2(1,0)),f.x),mix(az(u+uvec2(0,1)),az(u+uvec2(1,1)),f.x),f.y); }
// La paleta: lo violeta sale en tierra, lo rosado en miel y lo blanco en marfil; los dorados y los rojos quedan igual. Se aplica al final de cada pieza.
vec3 tierra(vec3 c){ c+=max(c.b-c.g,0.)*vec3(.09,.17,-1.06); c+=max(c.r+2.*c.b-3.*c.g,0.)*vec3(0.,.20,-.34); c*=vec3(1.,.965,.90); return max(mix(c,vec3(dot(c,vec3(.21,.72,.07))),.12),0.); }
`;
// ONDA son los segundos desde el golpe (negativo: todavía no). \`pasa\` dice hace cuánto pasó la onda por un punto a \`d\` del centro.
const CIU_AIRE = `uniform float ONDA, LUZ, T; float pasa(float d){ return ONDA-(.62*(1.-exp(-d/9.))+d*.007); }
vec3 bruma(float x, float y){ // color del aire en el horizonte: violeta, y durazno donde nace la avenida
  float c=exp(-x*x*8.); return mix(mix(vec3(.172,.055,.57),vec3(.290,.095,.71),c),mix(vec3(.42,.145,.90),vec3(1.,.56,.54),.70*c*exp(-abs(y)*9.)+.08),LUZ); }
vec3 cielo(float x, float y){ vec3 b=bruma(x,y), n=mix(mix(b,vec3(.071,.019,.295),smoothstep(0.,.28,y)),vec3(.014,.004,.075),smoothstep(.24,1.,y)), v=mix(mix(b,vec3(.345,.098,.92),smoothstep(0.,.25,y)),vec3(.120,.020,.47),smoothstep(.24,1.15,y)); return mix(n,v,LUZ); }
`;

/* ---------- cielo, estrellas, nubes, reflectores y cerros ---------- */
export const CIU_CIELO_V = `in vec2 v; void main(){ gl_Position=vec4(v,1.,1.); }`;
export const CIU_CIELO_F = CIU_AIRE + `uniform vec2 CEN; uniform float F, REV; uniform vec4 HALO; out vec4 o; // HALO: centro en puntos, radio y fuerza
float cerro(float x, float s){ return .034*sin(x*2.3+s)+.020*sin(x*5.3+s*2.3)+.010*sin(x*11.+s*4.)+.012*(ruido(vec2(x*26.+s*9.,s))-.5)+.0022*(ruido(vec2(x*90.,s*3.))-.5); }
float haz(vec2 d, float x0, float a, float an){ vec2 p=d-vec2(x0,.03), u=vec2(sin(a),cos(a)); float l=dot(p,u), q=(p.x*u.y-p.y*u.x)/(an*(.05+max(l,0.))); return smoothstep(0.,.10,l)*exp(-q*q)*exp(-l*1.7); }
float pico(float x, float c, float an, float al){ x=abs(x-c)/an; return al*exp(-1.1*x*sqrt(x)); }
float filo(float x, float k){ return .116-.031*k+cerro(x*(1.+.22*k),1.3+2.4*k)+(k<.5?pico(x,-.235,.105,.150)+pico(x,-.365,.075,.060)+pico(x,.315,.140,.105)+pico(x,.205,.050,.030)+.030*smoothstep(.09,.26,abs(x))*(ruido(vec2(x*34.,3.))-.5):k<1.5?pico(x,-.47,.16,.10)+pico(x,.55,.20,.09):0.); } // dos cerros enmarcan la avenida, como Monserrate y Guadalupe
float rec(vec2 p, vec2 a, vec2 b, float e){ vec2 m=(b-a)*.5, q=abs(p-(a+b)*.5)-m; return smoothstep(e,-e,max(q.x,q.y)); }
void main(){
  vec2 d=(gl_FragCoord.xy-CEN)/F; float re=step(d.y,0.), y=REV>.5?abs(d.y):max(d.y,0.), e=1.1/F; vec3 c=cielo(d.x,y); // bajo el horizonte va el reflejo: es lo que se ve en el asfalto mojado
  vec2 g=d*30.; ivec2 id=ivec2(floor(g)); vec2 f=g-vec2(id)-.5; float r=az(uvec2(id+4096)), m=az(uvec2(id+900)); vec2 q=f-(vec2(az(uvec2(id+9000)),az(uvec2(id+7000)))-.5)*.8;
  float es=step(.56,r)*exp(-dot(q,q)/(.0009+.0032*m*m*m*m))*(.28+.72*m)*(.70+.30*sin(T*(1.5+4.*r)+r*90.)); c+=mix(vec3(.80,.78,1.),vec3(1.,.86,.76),step(.8,az(uvec2(id+77))))*es*smoothstep(.10,.42,y)*mix(1.,.62,LUZ);
  vec2 vl=vec2(d.x*.86-(y-.62)*.50,d.x*.50+(y-.62)*.86); float ne=ruido(vl*vec2(2.6,6.)+3.)*.55+ruido(vl*vec2(7.,13.)-T*.03)*.30+ruido(vl*vec2(19.,31.))*.15, fa=exp(-vl.y*vl.y*17.)*smoothstep(.12,.45,y); c+=(vec3(.30,.085,.66)*smoothstep(.30,.85,ne)*fa*.80+vec3(.85,.30,.62)*cua(smoothstep(.46,.95,ne))*fa*.42)*mix(1.,.42,LUZ); // franja de la galaxia
  float nu=ruido(vec2(d.x*2.6+T*.030,y*13.))*.55+ruido(vec2(d.x*6.1-T*.022,y*29.+4.))*.30+ruido(vec2(d.x*13.,y*60.))*.15; nu=smoothstep(.44,.80,nu)*smoothstep(.05,.14,y)*smoothstep(.56,.18,y);
  c=mix(c,mix(vec3(.16,.055,.44),mix(vec3(.54,.27,1.),vec3(1.,.62,.66),smoothstep(.30,.08,y)*.80),LUZ),nu*mix(.40,.55,LUZ)); // nubes finas, alumbradas desde abajo por la ciudad
  vec3 hz=bruma(d.x,0.), hv=mix(vec3(.085,.022,.30),vec3(.29,.095,.76),LUZ); // cerros en tres planos, con las luces de las casas y las vías que suben
  for(int i=0;i<3;i++){ float k=float(i), a=filo(d.x,k), ab=min(a,mix(.125,.205,smoothstep(-.10,.25,d.x))), en=smoothstep(a+e,a-e,y); float ba=max(a-y,0.)*60., ql=ruido(vec2(d.x*70.+k*9.+ba*.55,ba*.30))*.6+ruido(vec2(d.x*150.-ba*.9+k*5.,ba*.7))*.4; vec3 ce=mix(hv*(.70-.17*k)*(1.+.52*(ql-.5)*smoothstep(0.,.9,ba)),mix(hv,hz,.55),smoothstep(a*.95,0.,y)*(.75-.10*k)); ce+=hz*.16*smoothstep(a-.010,a,y);
    vec2 gl=vec2(d.x*1.2,y*1.7)*(165.+35.*k); ivec2 ih=ivec2(floor(gl)); uvec2 ui=uvec2(ih+20000+int(k)*999); float rh=az(ui), rj=az(ui+77u); vec2 fh=gl-vec2(ih)-.5-(vec2(rj,fract(rj*37.))-.5)*.6;
    float via=exp(-cua((y-ab*(.50+.10*k)-.010*sin(d.x*31.+k*7.))*150.)), ca=max(smoothstep(ab*.88,ab*.10,y)*(.10+.80*smoothstep(.35,.75,ruido(vec2(d.x*17.+k*5.,y*38.)))),via*.95);
    float lu=step(1.-.52*ca,rh)*exp(-dot(fh,fh)*9.)*(.35+.65*fract(rh*913.))*max(smoothstep(.50,.95,ONDA+.25*fract(rh*57.)),.16)*(.80+.20*sin(T*3.+rh*300.)); c=mix(c,ce+mix(vec3(1.,.66,.36),vec3(1.,.88,.80),step(.75,rj))*lu*1.1,en); }
  vec2 ig=vec2(d.x,y)-vec2(-.235,filo(-.235,0.)); c+=vec3(1.,.82,.60)*exp(-dot(ig,ig)*900.)*.34*mix(.45,1.,LUZ); if(abs(ig.x+.05)<.10&&abs(ig.y+.06)<.12){ // arriba, la iglesia blanca y la fila de luces del camino que sube
    float ba=-ig.y/.160, bi=(floor(ba*15.)+.5)/15.; vec2 dl=vec2(ig.x+.006+.100*bi,(ba-bi)*.160)/.0021; c+=vec3(1.,.84,.62)*exp(-dot(dl,dl))*step(.08,bi)*step(bi,1.)*mix(.35,.95,LUZ);
    vec2 p=ig/.0086; float ae=.6/(.0086*F), nave=max(rec(p,vec2(-1.45,-1.6),vec2(1.45,.75),ae),smoothstep(ae,-ae,max(abs(p.x)-1.45*(1.45-p.y)/.70,.7-p.y))), to=max(rec(p,vec2(-.50,-1.6),vec2(.50,2.2),ae),smoothstep(ae,-ae,max(abs(p.x)-.56*(3.3-p.y)/1.1,2.15-p.y))), cr=max(rec(p,vec2(-.09,3.1),vec2(.09,4.2),ae),rec(p,vec2(-.32,3.60),vec2(.32,3.78),ae));
    float hu=max(max(rec(p,vec2(-.20,-1.6),vec2(.20,-.35),ae),rec(p,vec2(-.17,1.05),vec2(.17,1.75),ae)),max(rec(p,vec2(-1.08,-.75),vec2(-.80,.05),ae),rec(p,vec2(.80,-.75),vec2(1.08,.05),ae)));
    vec3 pa=mix(vec3(.80,.70,.92),vec3(1.,.96,.88),to)*mix(.60,1.02,LUZ); c=mix(c,mix(pa,vec3(1.,.62,.28)*mix(.5,.9,LUZ),hu),max(max(nave,to),cr)); }
  if(ONDA>.2){ float s=smoothstep(.2,.95,ONDA); // reflectores de estreno que barren el cielo
    c+=(vec3(.80,.58,1.)*(haz(d,-.30,.34+.20*sin(T*.9),.055)+haz(d,.33,-.30+.18*sin(T*.8+2.),.055))+vec3(1.,.70,.62)*(haz(d,-.62,.52+.16*sin(T*.7+4.),.05)+haz(d,.66,-.56+.16*sin(T*.75+1.),.05)))*.30*s; }
  c=mix(c,hz,exp(-y*25.)*mix(.70,.88,LUZ)); // neblina al pie de los cerros
  vec2 av=d-vec2(-.42+T*.030,.50+.006*T); c+=vec3(1.,.36,.36)*exp(-dot(av,av)*F*F*.35)*step(.5,fract(T*1.6))+vec3(.9,.9,1.)*exp(-dot(av,av)*F*F*.9)*.6; // un avión que pasa
  float h=length(gl_FragCoord.xy-HALO.xy)/HALO.z; c+=mix(vec3(.36,.18,.95),vec3(.52,.24,.78),LUZ)*HALO.w*(.55*exp(-h*h*1.3)+.45*exp(-h*1.7));
  o=vec4(c*mix(1.,.80,re*REV),0.); }`;

/* ---------- edificios ---------- */
export const CIU_EDI_V = `in vec4 v, n, a, b, c; uniform mat4 VP; uniform float ESPEJO; out vec3 w, nn; out vec2 uv; flat out vec4 med; flat out vec3 sem; out float alto;
void main(){ vec3 p=vec3(v.x*a.z*mix(1.,b.z,v.y),v.y*b.y,v.z*a.w*mix(1.,b.w,v.y)); p.y*=1.-c.z*(v.x+.5)*v.y; float s=sin(c.w), k=cos(c.w), ti=n.w; bool te=ti>1.5&&ti<2.5;
  float la=ti<.5?a.z:ti<1.5?a.w:te?a.z:1.5708*(a.z+a.w); uv=te?v.xz:vec2(v.w*la,p.y); med=vec4(la,te?a.w:b.y,min(a.z,a.w),ti); sem=vec3(c.xy,a.y); alto=v.y;
  vec3 m=normalize(vec3(n.x,n.y+(abs(n.x)*(1.-b.z)*a.z+abs(n.z)*(1.-b.w)*a.w)*.5/b.y,n.z)); p.xz=vec2(k*p.x+s*p.z,k*p.z-s*p.x); m.xz=vec2(k*m.x+s*m.z,k*m.z-s*m.x);
  w=p+vec3(a.x,b.x,a.y); nn=m; gl_Position=VP*vec4(w.x,w.y*ESPEJO,w.z,1.); }`;
export const CIU_EDI_F = CIU_AIRE + `in vec3 w, nn; in vec2 uv; flat in vec4 med; flat in vec3 sem; in float alto; uniform vec3 OJO, FARO; uniform float PULSO, FPUL, FFARO, DEST; out vec4 o;
void main(){
  vec3 n=normalize(nn), ve=w-OJO; float z=length(ve); vec3 dir=ve/z; uint s=uint(sem.x); int tipo=int(sem.y+.5);
  float r0=az(uvec2(s,1u)), r1=az(uvec2(s,2u)), r2=az(uvec2(s,3u)), r3=az(uvec2(s,4u)), tau=pasa(length(w.xz))-r1*.07-w.y*.050; // la onda llega al pie y sube por la fachada
  float on=smoothstep(0.,.30,tau), li=(tipo==5?.45:1.)*(ONDA>0.?exp(-cua(tau*20.))+.34*step(0.,tau)*exp(-tau*6.):0.), vela=smoothstep(PULSO-.15,PULSO+.7,w.z)*smoothstep(3.3,1.2,abs(w.x)), viva=max(on,vela); bool azot=n.y>.6;
  vec3 oro=vec3(1.,.72,.38), k=r3<.66?mix(vec3(1.,.62,.30),vec3(1.,.80,.50),r0):r3<.92?vec3(.88,.82,1.):vec3(1.,.54,.62); // la luz de cada edificio: durazno, perla o rosa
  // luces que lo bañan: cielo, la L, el destello del golpe, la que corre por la avenida y el brillo de la calle
  vec3 lf=FARO-w; float df=length(lf); lf/=df; vec3 lp=vec3(0.,.25,PULSO)-w; float dp=length(lp); lp/=dp; float cal=abs(n.x)*step(n.x*w.x,0.); // cara que mira a la avenida
  vec3 ba=mix(vec3(1.55,1.27,2.50),vec3(1.15,.98,1.80),LUZ)*(.40+.36*cal+.34*max(n.y,0.))*mix(.45,1.,smoothstep(0.,1.6,w.y));
  ba+=vec3(1.7,1.25,2.9)*FFARO*max(dot(n,lf)+.10,0.)*13./(14.+df*df)+vec3(7.5,4.3,2.1)*DEST*max(dot(n,lf)+.08,0.)*20./(20.+df*df)+vec3(11.,6.6,7.6)*FPUL*(max(dot(n,lp),0.)+.06)*.85/(.45+dp*dp);
  ba+=vec3(2.6,1.35,.95)*max(on,vela*.75)*exp(-w.y*2.3)*(1.-.7*max(n.y,0.))+vec3(1.45,.60,.78)*cal*LUZ*exp(-w.y*.30)*.60;
  vec3 muro=mix(vec3(.058,.020,.200),vec3(.150,.066,.345),r0*r0)+(r2-.5)*vec3(.040,.002,.010), cu; float br=0.; vec3 luz=vec3(0.), ap=mix(muro,vec3(.34,.24,.36),.55); // ap: cómo recibe el muro la luz de oro
  if(tipo==3){ cu=muro*.55*ba; float p=smoothstep(.93,.96,alto); luz=vec3(1.,.40,.38)*p*(.30+.70*smoothstep(.4,.6,.5+.5*sin(T*3.+r0*20.)))*1.2; br=p*.9; } // antena con su luz
  else if(tipo==7){ float bo=med.w>2.2?(.5-length(uv))*med.x:azot?min((.5-abs(uv.x))*med.x,(.5-abs(uv.y))*med.y):0., f=max(fwidth(bo),1e-4), l=azot&&med.x>.4?1.-smoothstep(.014,.014+f*1.5,bo):1.; cu=muro*.8*ba; luz=k*on*l*(1.+1.2*exp(-max(tau,0.)*6.))*mix(1.,.55,smoothstep(0.,5.,w.z)); br=on*l*mix(.80,.35,smoothstep(0.,5.,w.z)); } // línea de luz en el borde
  else if(tipo==12){ float g=uv.y/.105, i=floor(g), f=g-i, a=az(uvec2(uint(i)+3u,s)), x=uv.x/med.x+.5; float t=smoothstep(.12,.2,f)*smoothstep(.88,.8,f)*smoothstep(.10,.2,x)*smoothstep(.90,.8,x)*(1.-.75*step(.35+.3*a,x)*step(.30,f)*step(f,.30+.35*a)); cu=muro*.5*ba; luz=mix(vec3(1.,.50,.60),vec3(1.,.80,.46),step(.5,r0))*viva*mix(.16,1.05,t); br=viva*mix(.05,.75,t); } // letrero vertical
  else if(tipo==14&&!azot){ float g=(uv.x/med.x+.5)*floor(med.x/.115+.5), f=fract(g), fw=fwidth(g), y=uv.y/med.y, co=mix(smoothstep(.26,.26+fw,f)*smoothstep(.74,.74-fw,f),.42,smoothstep(.35,.9,fw)), pi=fract(uv.y/.124), z2=.80+.20*sin(y*11.-T*5.); // costillas de luz que suben, en los tres colores de la bandera
    vec3 b=mix(mix(vec3(1.,.36,.44),vec3(.40,.44,1.),smoothstep(.43,.45,y)),vec3(1.,.80,.36),smoothstep(.61,.63,y)); cu=muro*(.75+.35*step(.12,pi))*ba; luz=b*co*z2*max(on,.10)*1.15*(1.+1.2*exp(-max(tau,0.)*6.)*on); br=co*z2*on*.42; }
  else if(tipo==8){ float p=smoothstep(PULSO-.1,PULSO+.25,w.z); cu=muro*.6; luz=vec3(1.,.84,.64)*p*1.3; br=p; }                             // cabeza de farol
  else if(tipo==9){ cu=muro*.9*ba; }                                                                                                       // poste y grúa
  else if(tipo==10){ float h=ruido(vec2(w.x+w.z*.7,w.y*1.4)*30.)*.7+ruido(vec2(w.x-w.z*.6,w.y)*75.)*.3; cu=mix(vec3(.016,.040,.062),vec3(.036,.086,.098),h)*ba; cu+=vec3(1.,.58,.32)*viva*(.10+.22*h)*(1.1-w.y*4.); }    // copa de árbol, alumbrada desde abajo
  else if(azot){
    bool red=med.w>2.2; vec2 q=.5-abs(uv), rp=uv*med.xy; float bo=red?(.5-length(uv))*med.x:min(q.x*med.x,q.y*med.y), f=max(fwidth(bo),1e-4), pre=smoothstep(.026-f,.026+f,bo);
    vec2 cg=rp/.155, ig=floor(cg), fg=cg-ig; float eq=az(uvec2(ivec2(ig)+ivec2(int(s)+500,900))), caj=step(.76,eq)*step(.10,bo)*smoothstep(.20,.24,fg.x)*smoothstep(.80,.76,fg.x)*smoothstep(.28,.32,fg.y)*smoothstep(.74,.70,fg.y)*(1.-smoothstep(.15,.5,f/.155)); // rejillas y equipos
    vec3 ta=ba*vec3(.82,.86,.70); cu=muro*.80*ta*mix(1.55,(.55+.45*smoothstep(.026,.16,bo))*(.86+.28*ruido(rp*22.)),pre)*(1.+caj*(.35+.7*step(.5,fg.y)));
    if(tipo==13){ float l=length(rp)/med.x, fl=fwidth(l); vec2 h=abs(rp/med.x); float hh=max(step(abs(h.x-.105),.028)*step(h.y,.17),step(h.y,.026)*step(h.x,.105)), an=smoothstep(.030,.030-fl,abs(l-.36)); luz=mix(vec3(1.,.90,.80),vec3(1.,.62,.36),an)*max(hh,an)*viva*.95; br=max(hh,an)*viva*.35; } // helipuerto
    else if(tipo!=6){ float l=(1.-smoothstep(.012,.012+f*1.6,bo))*on, lu=r2>.45?.95:.18; luz=k*l*lu; br=l*lu*.55; } }
  else if(tipo==6||tipo==13){ float f=fwidth(uv.y*26.), l=mix(.5,smoothstep(.35,.65,fract(uv.y*26.)),1.-smoothstep(.3,.8,f)); cu=muro*(.7+.45*l)*ba; }   // cuarto de máquinas, con rejillas
  else if(tipo==4){ vec2 c=vec2(uv.x/med.x+.5,uv.y/med.y); float co=floor(c.x*9.), al=.16+.62*(co/8.)*(.80+.20*sin(co*2.4+1.))+.05*sin(T*2.2+co*1.7), x=fract(c.x*9.), ba2=smoothstep(.14,.20,x)*smoothstep(.86,.80,x)*step(c.y,al*min(1.,max(tau,0.)*1.6))*step(.06,c.y);
    cu=muro*.5; float mar=max(max(step(c.x,.03),step(.97,c.x)),max(step(c.y,.04),step(.96,c.y))), cur=.30+.58*pow(c.x,1.6)+.03*sin(c.x*19.), li2=smoothstep(.035,.012,abs(c.y-cur))*step(c.x,min(1.,max(tau,0.)*1.4)); luz=(mix(vec3(.10,.03,.34),vec3(.20,.07,.55),c.y)+mix(vec3(1.,.46,.34),vec3(1.,.78,.50),c.y/max(al,.1))*ba2*.85+vec3(.95,.90,1.)*max(li2,mar*.7))*on; br=on*(.04+.45*ba2+.6*max(li2,mar*.5)); }  // pantalla: barras que suben
  else {
    float le=sem.z<-24.?2.2:sem.z<-10.?1.45:sem.z>3.?.62:1.; // lejos, ventanas agrupadas: se siguen viendo puntos de luz y no un gris parejo
    vec2 ce=(tipo==1?vec2(mix(.075,.105,r0),mix(.62,1.05,r1)):tipo==2?vec2(mix(.40,.62,r0),mix(.118,.142,r1)):tipo==5?vec2(mix(.085,.120,r0),mix(.130,.160,r1)):vec2(mix(.088,.128,r0),mix(.112,.138,r1)))*le;
    ce.x=med.x/max(1.,floor(med.x/ce.x+.5)); vec2 q=vec2((uv.x+med.x*.5)/ce.x,uv.y/ce.y), id=floor(q), f=q-id, fw=max(fwidth(uv/ce),1e-4);
    vec2 mg=tipo==1?vec2(.26,.022):tipo==2?vec2(.010,.25):tipo==5?vec2(.045,.050):vec2(.17,.19), m=smoothstep(mg-fw*.6,mg+fw*.6,f)*(1.-smoothstep(1.-mg-fw*.6,1.-mg+fw*.6,f)); float lejos=smoothstep(.42,.95,max(fw.x,fw.y)), cerca=1.-lejos, llen=(1.-2.*mg.x)*(1.-2.*mg.y), vi=mix(m.x*m.y,llen,lejos);
    if(tipo==2||tipo==1){ float g=tipo==2?uv.x/.098:uv.y/.124, fg=fwidth(g), l=abs(fract(g)-.5); vi*=mix(1.,smoothstep(.5,.5-max(.09,fg*1.2),l),.85*(1.-smoothstep(.25,.6,fg))); } // montantes y losas
    uvec2 iw=uvec2(ivec2(id)+ivec2(int(s)*7+int(med.w)*311+9000,int(s)*13+50)); float a=az(iw), b=az(iw+71u), h=az(iw+133u), pr=(tipo==5?mix(.22,.46,r2):tipo==1?mix(.20,.44,r2):tipo==2?mix(.34,.62,r2):mix(.34,.68,r2))*mix(1.08,.76,alto);
    // cuarto por dentro: techo con lámpara, fondo, paredes y piso, en la perspectiva de donde se mira
    float in_=.80; if(tipo!=1&&cerca>.02){ vec3 rd=vec3(dot(dir,vec3(n.z,0.,-n.x)),dir.y,max(-dot(dir,n),.06)), p0=vec3(f*ce,0.), sz=vec3(ce,ce.y*(1.1+.9*b)), tt=(step(0.,rd)*sz-p0)/rd; float tm=min(min(tt.x,tt.y),tt.z); vec3 p=p0+rd*tm; vec3 c0=vec3(sz.x*.5,sz.y,sz.z*.5);
      float cr=tm==tt.z?.82-.40*step(p.y/sz.y,.22+.30*fract(h*7.))*step(fract(p.x/sz.x*2.+h*3.),.55):tm==tt.y?(rd.y>0.?1.05:.46):.62; cr*=.62+.75*exp(-2.6*length((p-c0)/ce.y)); in_=mix(in_,h>.70&&f.y>1.-(h-.70)*2.4?.70:cr,cerca); }
    in_*=.42+.58*b;
    float te=tau-b*.30, e1=step(a,pr)*smoothstep(0.,.08,te)*(1.+1.5*exp(-max(te,0.)*8.)), e0=step(a,pr*mix(.16,.62,vela*exp(-w.y*.9)))*(.45+.35*vela)*(1.-on), va=mix(m.x*m.y*0.+vi*(e1+e0)*in_,llen*(pr*on*.56+pr*.03*(1.-on)),lejos);
    vec3 kv=mix(k,h<.14?vec3(.90,.84,1.):vec3(1.,.72,.42),step(.72,h)*.8);
    // vidrio: refleja el cielo y la silueta de enfrente
    vec3 rf=reflect(dir,normalize(n+vec3((h-.5)*.05,(b-.5)*.07,(a-.5)*.05)*cerca)); float fr=.07+.75*pow(max(1.-max(dot(-dir,n),0.),0.),3.), si=.10+.30*ruido(vec2(atan(rf.x,rf.z)*9.,3.)); vec3 esp=mix(cielo(rf.x*.6,clamp(rf.y,0.,1.)),mix(vec3(.05,.015,.17),vec3(.20,.07,.48),LUZ),smoothstep(si+.02,si-.02,rf.y));
    vec3 vid=mix(vec3(.016,.006,.060),vec3(.040,.014,.140),LUZ)*(.6+.8*b)+esp*fr*(tipo==5?1.35:.80);
    float re=tipo==0?(1.-smoothstep(1.-mg.y-.16,1.-mg.y-.04,f.y))*.5+.5:1., pil=tipo==0?step(mod(id.x+float(s),5.),.5)*step(f.x,.10)*cerca:0.; // el marco hace sombra sobre el vidrio
    cu=mix(muro*ba*(1.-.24*cerca*step(f.y,.09)*step(float(tipo),.5)+.5*pil),vid*mix(1.,re,cerca)+muro*ba*.14,vi); luz=kv*va*1.18; br=va*.62;
    float ar=med.w>1.5?9.:min(uv.x+med.x*.5,med.x*.5-uv.x), fa=max(fwidth(uv.x),1e-4); cu+=muro*ba*.60*(1.-smoothstep(.010,.010+fa*1.4,ar)); // arista que atrapa la luz
    if(r2>.72&&med.y>2.2&&tipo!=2){ float ne=(1.-smoothstep(.013,.013+fa*1.4,ar))*on; luz=mix(luz,k*1.05,ne); br=max(br,ne*.8); }
    if(w.y<.150&&w.y>-.01&&sem.z>-16.){ float gx=uv.x/.21, ff=fract(gx), fx=fwidth(gx), ti2=smoothstep(.07,.07+fx,ff)*smoothstep(.93,.93-fx,ff)*step(w.y,.118)*step(.012,w.y), hs=az(uvec2(ivec2(int(floor(gx))+700,int(s)+40+int(med.w)*9))); // vitrinas a ras de calle
      vec3 kt=hs<.55?vec3(1.,.74,.42):hs<.8?vec3(1.,.90,.80):vec3(1.,.50,.62); luz=mix(vec3(0.),kt*(.55+.55*smoothstep(0.,.10,w.y)),ti2*viva*step(.18,hs)); br=ti2*viva*step(.18,hs)*.55; cu=muro*ba*mix(1.,.4,ti2); }
    float bl=(.30+.95*vi); cu+=ap*oro*li*2.4*bl*(.55+.45*cal+.3*n.z); luz+=oro*li*vi*.95; br+=li*vi*.50; // la onda de oro trepa: prende el muro y destella en los vidrios
    li=0.;
  }
  cu+=ap*oro*li*2.0; br+=li*.18;
  float mx=max(luz.r,max(luz.g,luz.b)); if(mx>1.) luz=mix(luz/mx,vec3(1.),min(.45,(mx-1.)*.35));
  float fg=1.-exp(-pow(z/29.,1.8)); fg=max(fg,(.46*exp(-w.y*.95)*smoothstep(6.,26.,z))*(.70+.60*ruido(w.xz*.35+T*.10))); vec3 bz=bruma(ve.x/max(-ve.z,.1),max(w.y,0.)*.02);
  o=vec4(mix(cu,bz,fg)*(1.-min(1.,max(luz.r,luz.b))*.85)+luz*mix(1.,.40,fg),br*mix(1.,.28,fg)); }`;

/* ---------- suelo: avenida mojada, plaza, faroles y carros ---------- */
export const CIU_SUE_V = `in vec2 v; uniform mat4 VP; void main(){ gl_Position=VP*vec4(v.x*(v.y>0.?1200.:60.),0.,v.y>0.?-1500.:18.,1.); }`;
export const CIU_SUE_F = CIU_AIRE + `uniform vec3 OJO; uniform vec4 CAM; uniform vec2 R; uniform sampler2D REF; uniform float PULSO, FPUL, FFARO, DEST, ESPEJOS; out vec4 o;
float raya(float x, float g, float f){ return (1.-smoothstep(g,g+f*1.4,abs(x)))*min(1.,g*2.2/max(f,1e-4)); }
vec2 carros(float x, float zz, float fx, float carril, float vel, float s){ float d=abs(x-carril), g=.0085+fx*.42; if(d>.13+fx) return vec2(0.); float d2=abs(d-.026);  // dos luces por carro, su estela y el charco de luz adelante
  float q=zz*.17+T*vel+s, i=floor(q), f=q-i, si=az(uvec2(int(i)+5000,int(s*97.)+900)); if(vel<0.) f=1.-f; float hay=step(.24,si); return hay*vec2((smoothstep(0.,.010,f)*exp(-f*mix(5.,11.,si))*.62+exp(-f*90.))*exp(-d2*d2/(g*g)),exp(-(1.-f)*26.)*exp(-d*d*170.)+exp(-f*40.)*exp(-d*d*200.)*.5); }
void main(){
  vec2 pp=(gl_FragCoord.xy-CAM.xy)/CAM.z; float dl=OJO.y/max(-pp.y,1e-4), sg=sin(CAM.w), cg=cos(CAM.w); vec3 ve=vec3((sg+cg*pp.x)*dl,-OJO.y,(sg*pp.x-cg)*dl), w=vec3(OJO.x+ve.x,0.,OJO.z+ve.z); // el punto del piso, exacto
  float z=length(ve), dc=length(w.xz), tau=pasa(dc), on=smoothstep(0.,.30,tau), ax=abs(w.x), fx=fwidth(w.x), fz=fwidth(w.z), br=0., raso=clamp(-ve.y/z,0.,1.);
  float av=1.-smoothstep(1.02,1.02+fx,ax), cz=abs(fract(w.z*.5)-.5)*2., cx=abs(fract(ax*.5)-.5)*2., tra=smoothstep(.36+fz*.5,.36,cz), cru=max(tra,smoothstep(.36+fx*.5,.36,cx)*step(1.3,ax)), pl=1.-smoothstep(1.62,1.62+fx*2.,dc), calle=max(max(av,cru),pl); // manzanas de 2 en 2 y la plaza redonda del centro
  float g1=ruido(mat2(.8,-.6,.6,.8)*w.xz*vec2(2.2,1.5)+3.), g2=.6*ruido(mat2(.8,-.6,.6,.8)*w.xz*vec2(10.,8.))+.4*ruido(mat2(.6,.8,-.8,.6)*w.xz*22.), g3=ruido(w.xz*vec2(95.,60.)), fino=1.-smoothstep(.15,.6,max(fx*95.,fz*60.)*.5), agua=smoothstep(.28,.80,g1*.80+g2*.20)*calle;
  vec3 c=mix(vec3(.012,.004,.050),vec3(.026,.010,.105),LUZ)*(.75+.5*g2+.35*(g3-.5)*fino);
  float ac=(1.-calle); c=mix(c,mix(vec3(.030,.013,.090),vec3(.075,.036,.210),LUZ)*(.82+.18*step(.05,fract(w.z*6.))*step(.05,fract(w.x*6.))*fino+.2*(1.-fino)),ac);
  float pr=smoothstep(PULSO-.2,PULSO+.3,w.z), viva=max(pr*.75,on), bo=raya(ax-1.02,.007,fx)*(1.-tra), ca=raya(ax-.52,.0055,fx)*step(.45,fract(w.z*1.5))*(1.-tra), ce=raya(ax-.020,.0055,fx)*(1.-tra);
  c+=vec3(.66,.54,1.)*(bo*.42+ca*.30+ce*.34)*mix(.18,.80,viva)*(1.-pl)*(.75+.25*g2);
  float ceb=smoothstep(.052+fz,.052,abs(cz-.455))*smoothstep(.28,.36,fract(ax*5.5))*smoothstep(.88,.80,fract(ax*5.5))*av*step(2.4,abs(w.z))/(1.+fz*14.); c+=vec3(.72,.62,1.)*ceb*mix(.05,.26,viva)*(.7+.3*g2);
  // reflejo de la ciudad: nítido en los charcos, estirado y roto en el asfalto
  float F=mix(.95,.34,smoothstep(.03,.46,raso))*mix(.72,1.,agua)*mix(1.,.30,ac), as=mix(1.,.22,agua); vec4 re=vec4(0.); vec2 su=gl_FragCoord.xy/R+vec2((g2-.5)*.006+(g3-.5)*.004*fino,((g2-.5)*.020+(g3-.5)*.012*fino)*as);
  if(ESPEJOS>.5){ for(int i=0;i<5;i++) re+=textureLod(REF,su+vec2(0.,(float(i)-2.)*.0125*as),.4+2.2*as); re*=.2; } else re=vec4(bruma(ve.x/max(-ve.z,.1),.1)*.35,0.);
  c+=re.rgb*F; br+=re.a*F*.55;
  // plaza: anillos de luz de donde sale la moneda
  float an=0.; for(int i=0;i<3;i++) an+=raya(dc-.50-.42*float(i),.010,fx+fz*.6)*(1.-.25*float(i)); float ra=raya(sin(atan(w.x,w.z)*12.),.05,.12)*step(.52,dc)*step(dc,1.32), lle=smoothstep(.55,0.,PULSO); c+=vec3(.16,.09,.34)*pl*(.4+.6*LUZ)*(.6+.4*g2); c=mix(c,vec3(1.,.80,.62)*1.05,min((an+ra*.35)*lle*.85,1.)*pl); br+=an*lle*.6*pl; c+=vec3(.70,.42,1.)*lle*exp(-dc*dc*1.6)*.30*pl;
  // charcos de luz de los faroles
  vec2 q=vec2(ax-.96,fract(w.z)-.5); float fa=exp(-(q.x*q.x*8.+q.y*q.y*13.))*pr; c+=vec3(1.,.66,.40)*fa*(.16+.12*g2);
  // carros: se alejan en rojo durazno, vienen en perla
  float kv=mix(.30*pr,1.,on)*(1.-pl*.8); vec2 ida=carros(w.x,w.z,fx,.28,.62,1.7)+carros(w.x,w.z,fx,.76,.45,5.1), ven=carros(w.x,w.z,fx,-.28,-.55,3.3)+carros(w.x,w.z,fx,-.76,-.70,8.9);
  c=mix(c,vec3(1.,.34,.22),min(ida.x*kv,1.)); c=mix(c,vec3(1.,.95,.88),min(ven.x*kv,1.)); c+=(vec3(1.,.80,.56)*ven.y*.34+vec3(1.,.25,.22)*ida.y*.22)*kv; br+=(ida.x*.65+ven.x*.85)*kv;
  if(tra>.01&&ax>1.1){ float zi=floor(w.z*.5), si=az(uvec2(int(zi)+900,7)), lz=w.z-zi*2.-1.; vec2 a1=carros(lz,w.x,fz,-.14,.36+.2*si,si*9.), a2=carros(lz,w.x,fz,.14,-.42-.2*si,si*5.+2.); c=mix(c,vec3(1.,.40,.26),min(a1.x*on,1.)); c=mix(c,vec3(1.,.93,.84),min(a2.x*on,1.)); br+=(a1.x+a2.x)*on*.55; }
  // luz que corre por la avenida, con su estela
  float dz=w.z-PULSO, gu=.020+fx*.6, es=exp(-w.x*w.x/(gu*gu))*step(0.,dz)*exp(-dz*.42), cab=exp(-length(vec2(w.x*1.5,dz))*3.2); c=mix(c,vec3(1.,.93,.88)*1.1,min(FPUL*(es+cab*1.2),1.)); c+=vec3(1.,.50,.70)*FPUL*exp(-length(vec2(w.x,dz))*.95)*(.34+.30*agua); br+=FPUL*(es*.8+cab);
  // dos luces escoltan al pulso y dejan encendidos los bordes de la avenida
  float esc=dz-.7, fes=FPUL*smoothstep(1.35,1.75,dc), lar=raya(ax-1.02,.012,fx)*step(0.,esc)*exp(-esc*.36), cbe=exp(-length(vec2((ax-1.02)*2.4,esc))*5.); vec3 tes=w.x<0.?vec3(.60,.34,1.):vec3(1.,.45,.60);
  c=mix(c,mix(tes,vec3(1.),.25)*1.1,min(fes*lar,1.)); c+=mix(tes,vec3(1.),.4)*fes*cbe+tes*fes*exp(-length(vec2(ax-1.02,esc))*2.4)*.26; br+=fes*(lar*.7+cbe*.9);
  // onda del golpe: anillo de oro que recorre las calles
  if(ONDA>0.){ float ll=exp(-cua(tau*36.)), co=step(0.,tau)*exp(-tau*6.5); c=mix(c,vec3(1.,.76,.44)*1.1,min(ll+co*.34*(.85+.3*g2),1.)*(calle>.5?1.:.45)); br+=ll*.85+co*.16; }
  // la L y la moneda se reflejan debajo; el golpe baña el asfalto de oro
  float mj=.65+.35*agua+.16*(g2-.5), cae=.05+.30*exp(-dc*.30); c+=(vec3(.74,.62,1.)*exp(-cua((w.x+.22)*2.1))*.55+vec3(.42,.26,1.)*exp(-w.x*w.x*.9)*.40+vec3(1.,.66,.34)*exp(-cua((w.x-.32)*2.9))*.60*LUZ)*FFARO*cae*mj; c+=vec3(1.,.62,.30)*DEST*(exp(-dc*.40)*.75+.07)*(.6+.6*g2);
  float fg=1.-exp(-pow(z/29.,1.8)); fg=max(fg,.40*smoothstep(8.,28.,z)*(.75+.5*ruido(w.xz*.35+T*.10))); o=vec4(mix(c,bruma(ve.x/max(-ve.z,.1),0.),fg),min(br,1.)*mix(1.,.3,fg)); }`;

/* ---------- las manzanas ---------- */
// Cada pieza son 12 números: x, z, ancho, fondo · base, alto, afinado en x y en z (1 recto, 0 punta) · sorteo, tipo, corte del techo, giro.
// Tipos: 0 oficinas, 1 franjas, 2 bandas, 3 antena, 4 pantalla, 5 vidrio, 6 máquinas, 7 línea de luz, 8 farol, 9 poste, 10 árbol, 13 helipuerto, 14 torre de luces.
export function ciuManzanas() {
  let s = 90217; const r = () => (s = (s * 48271) % 2147483647) / 2147483647, en = (a, b) => a + (b - a) * r(), si = (p) => r() < p, C = [], R = [];
  const pon = (L, x, z, an, fo, y, h, ti, { ax = 1, az = 1, corte = 0, giro = 0, sor = Math.floor(r() * 60000) } = {}) => L.push([x, z, an, fo, y, h, ax, az, sor, ti, corte, giro]);
  const techo = (x, z) => { // hasta dónde puede subir para enmarcar la L y dejar libre el nombre, visto desde la cámara en reposo
    const d = Math.max(13 - z, 1.6), u = Math.min(1, Math.max(0, (Math.abs(x) / d - .095) / .235)); return 2.6 + d * (.004 + .262 * u * u * (3 - 2 * u)); };
  const cosas = (x, z, an, fo, h) => { for (let i = si(.5) ? 2 : 1; i--;) pon(C, x + en(-.25, .25) * an, z + en(-.25, .25) * fo, an * en(.14, .34), fo * en(.14, .34), h, en(.06, .16), 6); if (si(.3)) { const q = [x + en(-.3, .3) * an, z + en(-.3, .3) * fo]; pon(R, ...q, .11, .11, h + .05, .11, 6); pon(R, ...q, .115, .115, h + .16, .035, 6, { ax: .1, az: .1 }); } };
  const antena = (x, z, h, l) => { pon(C, x, z, .030, .030, h, l * .55, 9, { ax: .6, az: .6 }); pon(C, x, z, .014, .014, h + l * .55, l * .45, 3, { ax: .7, az: .7 }); };
  const helip = (x, z, h, a) => { pon(C, x, z, a * .3, a * .3, h, .05, 6); pon(R, x, z, a, a, h + .05, .022, 13); };
  const grua = (x, z, h, g) => { pon(C, x, z, .045, .045, 0, h, 9); pon(C, x + Math.cos(g) * .55, z - Math.sin(g) * .55, 1.7, .030, h, .032, 9, { giro: g }); pon(C, x - Math.cos(g) * .28, z + Math.sin(g) * .28, .13, .07, h - .06, .07, 6, { giro: g }); pon(C, x, z, .035, .035, h + .03, .20, 3, { ax: .4, az: .4 }); pon(C, x + Math.cos(g) * 1.05, z - Math.sin(g) * 1.05, .008, .008, h - .5, .5, 9); };
  const torre = {
    corona(x, z, h) { const ti = si(.6) ? 1 : 0, sor = Math.floor(r() * 60000); pon(C, x, z, .98, .98, 0, h * .88, ti, { sor }); pon(C, x, z, 1.02, 1.02, h * .88, .026, 7, { sor }); pon(C, x, z, .80, .80, h * .88, h * .04, 6, { sor }); pon(C, x, z, .98, .98, h * .92, h * .07, 5, { sor }); pon(C, x, z, 1.02, 1.02, h * .99, .026, 7, { sor }); antena(x - .3, z - .3, h, h * en(.14, .22)); },
    vidrio(x, z, h) { const a = en(.74, .98), b = en(.74, .98), g = si(.25) ? .785 : 0, m = g ? .78 : 1, corte = si(.5) ? en(.05, .13) : 0; pon(C, x, z, a * m, b * m, 0, h, 5, { corte, giro: g }); if (!corte) { if (si(.55)) helip(x, z, h, Math.min(a, b) * m * .66); else pon(C, x, z, a * m * .5, b * m * .5, h, en(.08, .2), 6, { giro: g }); } },
    vela(x, z, h) { const sor = Math.floor(r() * 60000), q = Math.sign(x); pon(C, x, z, 1, .68, 0, h, 1, { corte: .30, giro: q > 0 ? Math.PI : 0, sor }); antena(x + q * .42, z, h * .985, h * .12); }, // techo inclinado que baja hacia la avenida
    redonda(x, z, h) { const a = en(.80, 1), sor = Math.floor(r() * 60000); pon(R, x, z, a, a, 0, h * .90, si(.5) ? 2 : 1, { sor }); pon(R, x, z, a * 1.05, a * 1.05, h * .90, .030, 7, { sor }); pon(R, x, z, a * .72, a * .72, h * .90, h * .08, 5, { sor }); pon(R, x, z, a * .76, a * .76, h * .98, .022, 7, { sor }); antena(x, z, h * .98, h * .13); },
    gemelas(x, z, h) { const sor = Math.floor(r() * 60000), ti = si(.5) ? 5 : 0; for (const q of [-1, 1]) { pon(C, x + q * .33, z, .44, .80, 0, h * (q > 0 ? 1 : .94), ti, { sor }); pon(C, x + q * .33, z, .30, .5, h * (q > 0 ? 1 : .94), .07, 6); } pon(C, x, z, .30, .34, h * .62, .20, 2, { sor }); },
    bandas(x, z, h) { const sor = Math.floor(r() * 60000), a = en(.80, 1.05), b = en(.70, .95); pon(C, x, z, a, b, 0, h, 2, { sor }); for (let y = h * .16; y < h * .96; y += h * .16) pon(C, x, z, a * 1.06, b * 1.06, y, .028, 6, { sor }); if (si(.45)) helip(x, z, h, Math.min(a, b) * .72); else { pon(C, x, z, a * .6, b * .6, h, .16, 6); antena(x, z, h + .16, .5); } },
    pantalla(x, z, h) { pon(C, x, z, .96, .90, 0, h, 5); pon(C, x, z + .455, .74, .03, h * .48, h * .40, 4); pon(C, x, z, .5, .5, h, .14, 6); antena(x, z, h + .14, .45); },
  }, clases = ['corona', 'vidrio', 'vidrio', 'vela', 'redonda', 'redonda', 'gemelas', 'bandas', 'corona', 'pantalla'];
  let ultima = '';
  for (let j = -19; j <= 8; j++) for (let i = -17; i <= 17; i++) {
    if (!i) continue;
    const x = Math.sign(i) * (2 + (Math.abs(i) - 1) * 2), z = j * 2, d = 13 - z; if (Math.abs(x) / Math.max(d, .1) > 1.3 && z < 8 || (z >= 8 && Math.abs(x) > 6)) continue;
    if (Math.hypot(x, z) < 2.1) { for (const q of [-1, 1]) pon(C, x + .12 * Math.sign(x), z + q * .52, .95, .50, 0, en(.16, .26), 2); continue; } // la plaza queda despejada
    const max = techo(x, z), k = r(); let h = max * (k < .20 ? en(.90, 1) : k < .55 ? en(.55, .86) : en(.20, .48));
    if (h > 2.3) { let c = clases[Math.floor(r() * clases.length)]; if (c === ultima || (c === 'pantalla' && z < -8)) c = 'vidrio'; ultima = c; const px = x + en(-.10, .10), pz = z + en(-.10, .10); pon(C, x, z, en(1.30, 1.42), en(1.30, 1.42), 0, en(.20, .42), si(.5) ? 2 : 0); torre[c](px, pz, h);
      if (Math.abs(i) === 1 && si(.5)) pon(C, x - Math.sign(x) * .70, z + en(-.3, .3), .022, .11, .45, en(.45, .9), 12); } // letrero de luz hacia la avenida
    else { h = Math.max(h, .45); const n = si(.45) ? 1 : si(.5) ? 2 : 4; // manzana baja: uno, dos o cuatro edificios
      for (let q = 0; q < n; q++) { const a = n === 1 ? 1.34 : n === 2 ? .64 : .62, b = n === 4 ? .62 : 1.34, qx = n === 1 ? 0 : (q % 2 ? 1 : -1) * .35, qz = n === 4 ? (q < 2 ? 1 : -1) * .35 : 0, hh = h * en(.55, 1.05); pon(C, x + qx, z + qz, a, b, 0, hh, si(.6) ? 0 : si(.6) ? 2 : 1); if (d < 26) cosas(x + qx, z + qz, a, b, hh); } }
  }
  // al fondo de la avenida, una torre mirador que la remata, con edificios bajos a los lados
  pon(R, 0, -41, .75, .75, 0, .5, 2); pon(R, 0, -41, .34, .34, .5, 3.4, 1, { ax: .55, az: .55, sor: 11 }); pon(R, 0, -41, .95, .95, 3.35, .20, 2, { ax: 1.25, az: 1.25, sor: 11 }); pon(R, 0, -41, 1.22, 1.22, 3.55, .06, 7, { sor: 11 }); pon(R, 0, -41, .8, .8, 3.61, .16, 5, { ax: .5, az: .5, sor: 11 }); antena(0, -41, 3.77, 1.5);
  for (const q of [-1, 1]) for (let i = 0; i < 4; i++) pon(C, q * (.95 + i * .75), -42.5 - (i % 2), .7, 1, 0, en(1.1, 2.3) + i * .25, si(.5) ? 0 : 5);
  grua(-4.95, -4.6, 3.55, .5); grua(6.9, -9.2, 4.3, 2.5); grua(-10.8, -15, 6.2, .9);
  for (let z = 15.5; z > -20; z--) if (Math.hypot(1.1, z) > 1.7) for (const q of [-1, 1]) { pon(C, q * 1.09, z, .016, .016, 0, .50, 9); pon(C, q * 1.03, z, .13, .014, .50, .010, 9); pon(C, q * .985, z, .060, .034, .488, .012, 8); } // faroles
  for (let z = 15; z > -18; z -= .5) if (Math.hypot(1.2, z) > 1.9 && Math.abs(z % 1) < .1 && Math.abs((Math.abs(z) % 2) - 1) > .3) for (const q of [-1, 1]) { const g = en(.85, 1.15); pon(R, q * 1.19, z, .018, .018, 0, .12, 9); pon(R, q * 1.19, z, .13 * g, .13 * g, .09, .06 * g, 10, { ax: 1.35, az: 1.35 }); pon(R, q * 1.19, z, .175 * g, .175 * g, .09 + .06 * g, .09 * g, 10, { ax: .35, az: .35 }); } // árboles de la acera
  // dos guiños a Colombia a lado y lado del nombre: una aguja como la Coltejer y una torre de luces como la Colpatria
  for (const [x0, z0] of [[-4, 0], [-4, -2], [4, -2]]) for (const L of [C, R]) for (let i = L.length; i--;) if (Math.abs(L[i][0] - x0) < .99 && Math.abs(L[i][1] - z0) < .99) L.splice(i, 1);
  pon(C, -4.35, 0, .62, 1.34, 0, .95, 0); pon(C, -3.65, .35, .62, .62, 0, 1.35, 2); pon(C, -3.65, -.35, .62, .62, 0, .70, 0);
  { const x = -4, z = -2, h = 5.75, sor = 4242; pon(C, x, z, 1.40, 1.38, 0, .28, 0); pon(C, x, z, 1.24, .62, 0, h * .72, 1, { sor }); pon(C, x, z, 1.24, .62, h * .72, h * .19, 1, { ax: .24, az: .84, sor }); pon(C, x, z, .30, .52, h * .91, h * .09, 6, { ax: .60, az: .9, sor }); pon(C, x, z, .085, .60, h * .78, h * .155, 7, { sor }); }
  { const x = 4, z = -2, h = 5.5, sor = 777; pon(C, x, z, 1.38, 1.38, 0, .28, 2); pon(C, x, z, .92, .92, 0, h * .95, 14, { sor }); pon(C, x, z, .95, .95, h * .95, .026, 7, { sor }); pon(C, x, z, .74, .74, h * .95, h * .05, 6, { sor }); antena(x - .2, z, h, .75); antena(x + .2, z, h, .55); }
  const orden = (L) => new Float32Array(L.sort((p, q) => q[1] - p[1]).flat()); // de adelante hacia atrás: se pinta menos dos veces
  return { cajas: orden(C), rollos: orden(R) };
}
// Cubo y cilindro de lado 1 apoyados en el piso. Por vértice: posición y avance por la fachada · normal y cara (0 frente, 1 lado, 2 techo, 2.4 techo redondo, 3 curva).
export function ciuCubo() {
  const o = [], h = .5, cara = (P, n, k) => { for (const i of [0, 1, 2, 0, 2, 3]) o.push(...P[i], ...n, k); };
  cara([[-h, 0, h, -h], [h, 0, h, h], [h, 1, h, h], [-h, 1, h, -h]], [0, 0, 1], 0); cara([[h, 0, -h, -h], [-h, 0, -h, h], [-h, 1, -h, h], [h, 1, -h, -h]], [0, 0, -1], 0);
  cara([[h, 0, h, -h], [h, 0, -h, h], [h, 1, -h, h], [h, 1, h, -h]], [1, 0, 0], 1); cara([[-h, 0, -h, -h], [-h, 0, h, h], [-h, 1, h, h], [-h, 1, -h, -h]], [-1, 0, 0], 1); cara([[-h, 1, h, 0], [h, 1, h, 0], [h, 1, -h, 0], [-h, 1, -h, 0]], [0, 1, 0], 2);
  return new Float32Array(o);
}
export function ciuRollo(N = 28) {
  const o = [], P = (i, y) => { const a = i / N * 2 * Math.PI; return [Math.sin(a) * .5, y, Math.cos(a) * .5, i / N - .5]; }, n = (i) => { const a = i / N * 2 * Math.PI; return [Math.sin(a), 0, Math.cos(a), 3]; };
  for (let i = 0; i < N; i++) { for (const [q, y] of [[i, 0], [i + 1, 0], [i + 1, 1], [i, 0], [i + 1, 1], [i, 1]]) o.push(...P(q, y), ...n(q)); for (const p of [[0, 1, 0, 0], P(i, 1), P(i + 1, 1)]) o.push(...p, 0, 1, 0, 2.4); }
  return new Float32Array(o);
}
