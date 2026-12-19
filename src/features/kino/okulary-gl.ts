import { z } from "zod/mini";
import { programWTle } from "@/lib/gl-program";
import { macierz, type Q } from "./kwaternion";

/*
 * Oprawki z karuzeli w prawdziwym 3D: jeden wspólny renderer WebGL2 bez bibliotek. Na komputerze obraz jest kopiowany do płótna
 * pary (rysuj), na telefonie i tablecie wszystkie pary stoją na jednym płótnie na całe hero (scena): położenie i obraz każdej
 * pary są wtedy zawsze z tej samej klatki, bez kopiowania, filtrów CSS i osobnych warstw.
 * Modele robi blender/modele_web.py (public/modele/<id>.obd, prawa połowa, rysowana dwa razy). Kamera, skala i światła są
 * przepisane z blender/karuzela.py, więc poza wyjściowa pokrywa się z dawnym kadrem co do piksela.
 *
 * Światło liczone dokładnie, a nie z mapy otoczenia: studio to cztery prostokątne lampy i jednolite tło. Odbicie trafia
 * promieniem w prostokąt lampy (ostre, żywe refleksy, jak w Cycles), światło rozproszone to całka po prostokącie w wierzchołku.
 */
const Nag = z.object({
  id: z.string(),
  n: z.number(),
  ni: z.number(),
  skala: z.number(),
  grupy: z.record(z.string(), z.tuple([z.number(), z.number()])),
  mat: z.nullable(z.string()),
  metal: z.string(),
  oko: z.tuple([z.number(), z.number(), z.number()]),
  szer: z.number(),
  /** przód octanu: promień zaokrąglenia, pół grubości, wygięcie, zakres pola odległości */
  zaokr: z.optional(z.tuple([z.number(), z.number(), z.number(), z.number()])),
  pivot: z.tuple([z.number(), z.number(), z.number()]),
});
type Naglowek = z.infer<typeof Nag>;
/** lo: lampy względem osi obrotu modelu; e2, e3: osie kamery */
type Bryla = { h: Naglowek; vao: WebGLVertexArrayObject; lo: V[]; e2: V; e3: V };

type V = [number, number, number];
/** para na wspólnym płótnie: środek i szerokość przodu (px strony), przechył (°), krycie i mgła 0..1 (dalsza para jest bledsza) */
export type ParaSceny = { id: string; q: Q; x: number; y: number; w: number; tilt: number; krycie: number; mgla: number };
/* kolor mgły: tynk strony (--color-tynk) */
const TYNK: V = [229 / 255, 228 / 255, 225 / 255];
const odejmij = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const wekt = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const jedn = (a: V): V => {
  const d = Math.hypot(...a) || 1;
  return [a[0] / d, a[1] / d, a[2] / d];
};
/* lampy z karuzela.swiatla(): położenie, szerokość, wysokość, moc, kolor; wszystkie celują w (0, 0, 0) */
const LAMPY: [V, number, number, number, V][] = [
  [[0, 40, 10], 46, 10, 9000, [1, 0.98, 0.95]],
  [[-34, 6, 26], 3, 60, 5200, [1, 1, 1]],
  [[32, -2, 30], 2.4, 60, 4200, [0.96, 0.98, 1]],
  [[0, -30, 40], 30, 12, 2600, [1, 0.97, 0.94]],
];
const lampy = LAMPY.map(([o, sx, sy, moc, k]) => {
  const n = jedn([-o[0], -o[1], -o[2]]),
    d = n[2],
    y = jedn([-n[0] * d, -n[1] * d, 1 - n[2] * d]),
    x = wekt(n, y),
    L = moc / (Math.PI * sx * sy);
  return { o, n, u: x.map((q) => (q * sx) / 2) as V, v: y.map((q) => (q * sy) / 2) as V, L: k.map((q) => q * L) as V };
});

/* przód octanu: normalna liczona w pikselu z odległości do brzegu (zaokrąglona płyta), nie z siatki: refleks jest gładki */
const PRZOD = `
uniform vec4 uF; uniform float uPrzod;
vec3 nPrzodu(vec4 A, float x){
  vec2 g=A.xy*max(A.z,0.); float b=(max(abs(A.w)-uF.y+uF.x,0.)+1e-4)*(A.w<0.?-1.:1.);
  return normalize(vec3(g.x+2.*uF.z*x*b,g.y,b));
}`;

const VS = `#version 300 es
precision highp float;${PRZOD}
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aD;
uniform mat3 uR; uniform vec3 uOko, uE1, uE2, uE3; uniform float uS, uSk, uPz; uniform vec2 uZ, uC; uniform mat2 uT;
uniform vec3 uLo[4], uLu[4], uLv[4], uLk[4];
out vec3 vP, vN, vE, vEt; out vec2 vD; out vec4 vA; out float vX;
vec3 krawedz(vec3 a, vec3 b){ vec3 c=cross(a,b); float s=length(c), k=dot(a,b); return c*(s>1e-5?atan(s,k)/s:1.); }
void main(){
  vec3 m=vec3(uS,1.,1.); vec3 p0=aP*uSk, n0=aN/1023.; vP=uR*(p0*m); vX=p0.x;
  vA=vec4(n0.xy,n0.z*uF.w,p0.z+uPz+uF.z*p0.x*p0.x); vN=uR*((uPrzod>0.?nPrzodu(vA,vX):normalize(n0))*m); vD=vec2(uS>0.?aD.x:aD.y,aD.z);
  vE=vec3(0.); vEt=vec3(0.);
  for(int i=0;i<4;i++){
    vec3 a=normalize(uLo[i]-uLu[i]-uLv[i]-vP), b=normalize(uLo[i]+uLu[i]-uLv[i]-vP), c=normalize(uLo[i]+uLu[i]+uLv[i]-vP), d=normalize(uLo[i]-uLu[i]+uLv[i]-vP);
    vec3 F=.5*(krawedz(a,b)+krawedz(b,c)+krawedz(c,d)+krawedz(d,a)); F*=sign(dot(F,uLo[i]-vP));
    float e=dot(F,vN), l=length(F), q=.12*l; vE+=uLk[i]*(e>q?e:e<-q?0.:(e+q)*(e+q)/(4.*q+1e-6)); vEt+=uLk[i]*max(-e,0.);
  }
  vec3 w=vP-uOko; float gl=-dot(w,uE3);
  gl_Position=vec4(uT*vec2(dot(w,uE1),dot(w,uE2))*uZ+uC*gl,2.5*gl-105.,gl);
}`;

const FS = `#version 300 es
precision highp float;${PRZOD}
in vec3 vP, vN, vE, vEt; in vec2 vD; in vec4 vA; in float vX; out vec4 k;
uniform vec3 uOko, uBaza, uLo[4], uLn[4], uLu[4], uLv[4], uLk[4];
uniform int uTyp; /* 0 octan, 1 szylkret, 2 metal, 3 szkło soczewki, 4 octan przezroczysty, 5 nosek */
uniform mat3 uR; uniform float uPrz, uTyl, uS, uKrycie; uniform vec4 uMgla; uniform int uProbek;
const vec3 SWIAT=vec3(.85,.87,.9)*.22;
const vec2 PROBKI[4]=vec2[4](vec2(-.125,-.375),vec2(.375,-.125),vec2(.125,.375),vec2(-.375,.125));
vec3 odbicie(vec3 p, vec3 r, float mieko){
  vec3 s=SWIAT;
  for(int i=0;i<4;i++){
    float m=dot(r,uLn[i]); if(m>-1e-3) { m=-1e-3; if(dot(r,uLn[i])>0.) continue; }
    float t=dot(uLo[i]-p,uLn[i])/m; if(t<0.) continue;
    vec3 h=p+r*t-uLo[i]; float lu=length(uLu[i]), lv=length(uLv[i]), w=t*mieko;
    float a=abs(dot(h,uLu[i]))/lu, b=abs(dot(h,uLv[i]))/lv;
    float ka=min(1.,2.*lu/(2.*w+1e-4)), kb=min(1.,2.*lv/(2.*w+1e-4));
    s+=uLk[i]*ka*kb*(1.-smoothstep(lu-w,lu+w,a))*(1.-smoothstep(lv-w,lv+w,b));
  }
  return s;
}
/* odbicie uśrednione z kilku miejsc piksela: wąski refleks na zaokrągleniu nie rozpada się na kropki, które przy obrocie migoczą */
vec3 polysk(vec3 v, vec3 n, float mieko, float piks){
  if(uProbek<2) return odbicie(vP,reflect(-v,n),mieko+piks);
  vec4 ax=dFdx(vA), ay=dFdy(vA); vec3 nx=dFdx(vN), ny=dFdy(vN), s=vec3(0.); float xx=dFdx(vX), xy=dFdy(vX);
  for(int i=0;i<4;i++){
    vec2 d=PROBKI[i];
    vec3 m=(uPrzod>0.?uR*(nPrzodu(vA+ax*d.x+ay*d.y,vX+xx*d.x+xy*d.y)*vec3(uS,1.,1.)):normalize(vN+nx*d.x+ny*d.y))*uTyl;
    s+=odbicie(vP,reflect(-v,m),mieko+piks*.5);
  }
  return s*.25;
}
vec3 agx(vec3 c){
  c=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104)*c;
  c=clamp((log2(max(c,vec3(1e-9)))+12.47393)/16.5,0.,1.);
  vec3 a=c*c, b=a*a;
  c=15.5*b*a-40.14*b*c+31.96*b-6.868*a*c+.4298*a+.1191*c-.00232;
  float l=dot(c,vec3(.2126,.7152,.0722)); c=pow(max(c,vec3(0.)),vec3(1.22)); float l2=dot(c,vec3(.2126,.7152,.0722)); c=l2+1.1*(c-l2);
  return clamp(mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116)*c,0.,1.);
}
void okular(){
  vec3 n=(uPrzod>0.?uR*(nPrzodu(vA,vX)*vec3(uS,1.,1.)):normalize(vN))*uTyl, v=normalize(uOko-vP); float nv=max(dot(n,v),0.), ao=vD.y;
  float s5=pow(1.-nv,5.), piks=length(fwidth(n));
  float spocc=clamp(nv*.4+ao*1.15-.1,0.,1.);
  vec3 r=reflect(-v,n);
  if(uTyp==2){
    vec3 o=polysk(v,n,.035,piks*.3);
    /* drugie odbicie w samej oprawce i delikatna poświata rozproszona: metal nigdy nie gaśnie do czerni */
    vec3 c=uBaza+(1.-uBaza)*s5;
    k=vec4(agx(c*(SWIAT*.8+(o-SWIAT)*1.6*mix(.45,1.,spocc)+vE*.06)),1.); return;
  }
  /* tylna ściana soczewki widziana przez szkło: załamanie mocniej wygina blask niż sama krzywizna */
  if(uTyp==3&&uTyl<0.){ vec3 os=uR*vec3(0.,0.,1.); os*=sign(dot(os,n)); r=reflect(-v,normalize(os+(n-os)*2.3)); }
  vec3 o=uTyp==3?odbicie(vP,r,.05+piks*.45):polysk(v,n,.026,piks*.45);
  if(uTyp==3){
    /* powłoka antyrefleksyjna: blask tylko przy dużym kącie i lekki od lamp */
    float f=.1+.6*s5; vec3 sp=o*f; float a=clamp(.018+.05*s5+max(sp.r,max(sp.g,sp.b))*.28,0.,.6);
    /* miękka ukośna smuga okna: stoi w świecie, więc przy obrocie wędruje po szkle (z tyłu pary leży nisko, jak w Cycles) */
    float sm=0.;
    if(uTyl>0.){
      vec3 os=uR*vec3(0.,0.,1.); os*=sign(dot(os,n)); vec3 q=reflect(-v,normalize(os+(n-os)*2.6));
      float y=q.y+.2*q.x-.17; sm=smoothstep(-.1,-.045,y)*(1.-smoothstep(.02,.15,y))*smoothstep(.2,.75,q.z)*(.07+.17*smoothstep(0.,.4,abs(q.x)));
    }
    vec3 kol=agx(sp/a+vec3(.01/a)); float A=a+sm*(1.-a); k=vec4((kol*a*(1.-sm)+vec3(.97,.975,.98)*sm)/A,A); return;
  }
  float F=.04+.96*s5; F=1.-(1.-F)*(1.-F*.8);
  vec3 baza=uBaza;
  if(uTyp==1){ float t=vD.x; baza=t<.5?mix(vec3(.012,.005,.003),vec3(.11,.03,.008),clamp((t-.43)/.07,0.,1.)):mix(vec3(.11,.03,.008),vec3(.5,.19,.035),clamp((t-.5)/.1,0.,1.)); }
  vec3 E=vE*ao/3.14159+SWIAT*ao, Et=vEt/3.14159+SWIAT;
  vec3 sp=(SWIAT+(o-SWIAT)*2.2)*F*spocc;
  if(uTyp==4){
    /* lity przezroczysty octan: promień załamany w środku trafia w boczną ścianę i odbija się od niej w całości,
       więc brzeg widać jako ciemniejszy szary pas z błyskami; środek oprawki przepuszcza tło */
    vec3 wg=refract(-v,n,.667), bok=n; float br=uPrzod>0.?smoothstep(.22,.62,1.-nv):smoothstep(.32,.88,1.-nv);
    if(uPrzod>0.){
      vec3 dm=(wg*uR)*vec3(uS,1.,1.); float s=2.*uF.y*dot(dm.xy,vA.xy)/max(abs(dm.z),.25), e=uF.x-vA.z;
      br=max(br,max(smoothstep(-.06,.05,s-e),smoothstep(-.06,.05,-s-(.46-e)))); bok=uR*(vec3(vA.xy*sign(s+1e-4),0.)*vec3(uS,1.,1.));
    }
    vec3 wn=SWIAT*mix(.85,.3,smoothstep(.72,.97,1.-nv))+.1*(odbicie(vP,reflect(wg,bok),.1)-SWIAT);
    float a=mix(uPrz,uTyl<0.?.6:.9,br);
    vec3 d=mix(baza*(E*.5+Et*.35)*1.35,wn,br);
    float A=clamp(a+(1.-a)*max(sp.r,max(sp.g,sp.b))*.4,0.,1.); k=vec4(agx((d*a+sp)/A),A); return;
  }
  if(uTyp==5){ float a=.34+.4*s5; k=vec4(agx(baza*E*.4+sp/a),a); return; }
  vec3 d=baza*(E*(1.-F)+Et*uPrz);
  k=vec4(agx(d+sp),1.);
}
void main(){ okular(); k=vec4(mix(k.rgb,uMgla.rgb,uMgla.a),k.a*uKrycie); }`;

const METAL: Record<string, V> = { silver: [0.78, 0.78, 0.77], gold: [0.98, 0.68, 0.38], gun: [0.16, 0.16, 0.17] };
const OCTAN: Record<string, { k: V; typ: number; prz: number }> = {
  black: { k: [0.006, 0.006, 0.007], typ: 0, prz: 0 },
  tortoise: { k: [0, 0, 0], typ: 1, prz: 0.25 },
  red: { k: [0.3, 0.006, 0.008], typ: 0, prz: 0.04 },
  crystal: { k: [0.9, 0.92, 0.93], typ: 4, prz: 0.22 },
};

async function wczytajModel(id: string, sygnal: AbortSignal) {
  const r = await fetch(`/modele/${id}.obd`, { signal: sygnal });
  if (!r.ok || !r.body) throw new Error(`Brak modelu ${id}`);
  const b = await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const dj = new DataView(b).getUint32(0, true),
    h = Nag.parse(JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, dj))));
  let o = 4 + dj;
  /* w pliku są różnice, kolumna po kolumnie: sumujemy z zawijaniem w zakresie typu */
  const cofnij = <T extends Int16Array | Uint8Array | Uint16Array>(src: T, cel: T, n: number, kol: number) => {
    for (let c = 0; c < kol; c++)
      for (let i = 0, s = 0; i < n; i++) {
        s += src[c * n + i];
        cel[i * kol + c] = s;
      }
    o += src.byteLength;
    return cel;
  };
  const P = cofnij(new Int16Array(b.slice(o, o + h.n * 6)), new Int16Array(h.n * 3), h.n, 3),
    N = cofnij(new Int16Array(b.slice(o, o + h.n * 6)), new Int16Array(h.n * 3), h.n, 3),
    D = cofnij(new Uint8Array(b, o, h.n * 3), new Uint8Array(h.n * 3), h.n, 3),
    I = cofnij(new Uint16Array(b.slice(o, o + h.ni * 2)), new Uint16Array(h.ni), h.ni / 3, 3);
  return { h, P, N, D, I };
}

export type OkularyGL = ReturnType<typeof stworzOkularyGL>;

/** null, gdy przeglądarka nie ma WebGL2 albo rozpakowywania: wtedy zostają zdjęcia. plotno: wspólne płótno na stronie (scena) */
export function stworzOkularyGL(naUtrate: () => void, sygnal: AbortSignal, plotno?: HTMLCanvasElement) {
  if (typeof DecompressionStream === "undefined") return null;
  const cv = plotno ?? document.createElement("canvas");
  const gl = cv.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true, failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  const M = new Map<string, Bryla>();
  let zyje = true,
    nad = 2,
    ostatni: Bryla | null = null,
    pr: WebGLProgram | null = null;
  const uc = new Map<string, WebGLUniformLocation | null>();
  const u = (n: string) => {
    if (!uc.has(n)) uc.set(n, pr && gl.getUniformLocation(pr, n));
    return uc.get(n) ?? null;
  };
  /* shader kompiluje się w tle (lib/gl-program.ts): do tej pory hero zatrzymywało się tu na 0,3 do 2,5 s, a karuzela
     i tak pokazuje zdjęcia, dopóki pierwszy model nie jest gotowy (wczytaj czeka na program) */
  const gotowy = programWTle(gl, VS, FS, "Okulary 3D", () => !zyje).then((p) => {
    if (!p || !zyje) return false;
    pr = p;
    gl.useProgram(p);
    gl.enable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.SCISSOR_TEST);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform3fv(u("uLn"), lampy.flatMap((l) => l.n));
    gl.uniform3fv(u("uLu"), lampy.flatMap((l) => l.u));
    gl.uniform3fv(u("uLv"), lampy.flatMap((l) => l.v));
    gl.uniform3fv(u("uLk"), lampy.flatMap((l) => l.L));
    return true;
  });
  const utrata = (e: Event) => {
    e.preventDefault();
    if (!zyje) return;
    zyje = false;
    naUtrate();
  };
  cv.addEventListener("webglcontextlost", utrata);

  async function wczytaj(id: string) {
    const m = await wczytajModel(id, sygnal);
    if (!(await gotowy) || !zyje || !gl) throw new Error("Brak WebGL");
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const bufor = (i: number, dane: ArrayBufferView<ArrayBuffer>, typ: number, ulamek = true) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, dane, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, typ, ulamek, 0, 0);
    };
    bufor(0, m.P, gl.SHORT);
    bufor(1, m.N, gl.SHORT, false);
    bufor(2, m.D, gl.UNSIGNED_BYTE);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.I, gl.STATIC_DRAW);
    const { oko, pivot } = m.h,
      e3 = jedn([0, oko[1], oko[2] + pivot[2]]);
    M.set(id, { h: m.h, vao, lo: lampy.map((l) => odejmij(l.o, pivot)), e2: wekt(e3, [1, 0, 0]), e3 });
  }

  /**
   * Model w bieżącym kadrze W x H: przód ma fw pikseli szerokości, środek pary stoi w (x, y) od środka kadru (-1..1, y w górę).
   * krycie < 1 gasi całą parę naraz: najpierw sama głębia, żeby przez przód nie było widać zauszników.
   */
  function model(m: Bryla, q: Q, W: number, H: number, fw: number, x = 0, y = 0, tilt = 0, krycie = 1, mgla = 0) {
    if (!gl) return;
    const { h } = m,
      ct = Math.cos(tilt),
      st = Math.sin(tilt);
    gl.depthMask(true);
    gl.bindVertexArray(m.vao);
    gl.uniformMatrix3fv(u("uR"), false, macierz(q));
    gl.uniform2f(u("uZ"), (2 * fw) / h.szer / W, (2 * fw) / h.szer / H);
    gl.uniform2f(u("uC"), x, y);
    gl.uniformMatrix2fv(u("uT"), false, [ct, -st, st, ct]);
    gl.uniform1f(u("uKrycie"), krycie);
    gl.uniform4f(u("uMgla"), TYNK[0], TYNK[1], TYNK[2], mgla);
    if (ostatni !== m) {
      ostatni = m;
      gl.uniform3fv(u("uOko"), h.oko);
      gl.uniform3fv(u("uE1"), [1, 0, 0]);
      gl.uniform3fv(u("uE2"), m.e2);
      gl.uniform3fv(u("uE3"), m.e3);
      gl.uniform1f(u("uSk"), h.skala);
      gl.uniform3fv(u("uLo"), m.lo.flat());
      gl.uniform1f(u("uPz"), h.pivot[2]);
      gl.uniform4fv(u("uF"), h.zaokr ?? [0, 0, 0, 0]);
    }
    const metal = METAL[h.metal] ?? METAL.silver,
      oct = OCTAN[h.mat ?? "black"] ?? OCTAN.black;
    const grupa = (g: string, typ: number, baza: V, prz: number, tyl: boolean) => {
      const z = h.grupy[g];
      if (!z) return;
      gl.uniform1i(u("uTyp"), typ);
      gl.uniform1f(u("uPrzod"), g === "przod" ? 1 : 0);
      gl.uniform3fv(u("uBaza"), baza);
      gl.uniform1f(u("uPrz"), prz);
      gl.uniform1f(u("uTyl"), tyl ? -1 : 1);
      for (const s of [1, -1]) {
        gl.uniform1f(u("uS"), s);
        gl.frontFace(s > 0 ? gl.CCW : gl.CW);
        gl.cullFace(tyl ? gl.FRONT : gl.BACK);
        gl.drawElements(gl.TRIANGLES, z[1], gl.UNSIGNED_SHORT, z[0] * 2);
      }
    };
    /* najpierw lite, potem przezroczyste od tyłu: ściany w głębi, soczewki, ściany bliżej widza */
    const octan = (prz: number, tyl: boolean) => ["octan", "przod"].forEach((g) => grupa(g, oct.typ, oct.k, prz, tyl));
    const lite = () => {
      grupa("metal", 2, metal, 0, false);
      if (oct.typ !== 4) octan(oct.prz, false);
    };
    if (krycie < 1) {
      gl.colorMask(false, false, false, false);
      lite();
      gl.colorMask(true, true, true, true);
      gl.enable(gl.BLEND);
      gl.depthFunc(gl.LEQUAL);
    } else gl.disable(gl.BLEND);
    lite();
    gl.depthFunc(gl.LESS);
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    if (oct.typ === 4) octan(oct.prz * 0.6, true);
    grupa("nosek", 5, [0.93, 0.92, 0.9], 0, false);
    grupa("szklo", 3, [1, 1, 1], 0, true);
    grupa("szklo", 3, [1, 1, 1], 0, false);
    if (oct.typ === 4) {
      gl.depthMask(true);
      octan(oct.prz, false);
    }
  }
  const czysto = (w: number, h: number) => {
    if (!gl) return;
    gl.viewport(0, 0, w, h);
    gl.scissor(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  };

  /**
   * Para w pozie q na środku płótna W x H; przód ma fw pikseli szerokości. Wn: zwykła szerokość płótna środkowej pary.
   * Większe płótno (powiększenie) rysuje się z mniejszym zapasem gęstości, więc płótno WebGL nie rośnie i nie zatrzymuje obrazu.
   */
  function rysuj(c: CanvasRenderingContext2D, id: string, q: Q, W: number, H: number, fw: number, krycie = 1, Wn = W) {
    const m = M.get(id);
    if (!m || !zyje || !gl || gl.isContextLost()) return false;
    /* gęściej niż ekran: cienkie druty i wąskie refleksy bez schodków */
    const ile = Math.max(1, Math.min(nad, (Wn * nad) / W)),
      w = Math.round(W * ile),
      wh = Math.round(H * ile);
    if (cv.width < w || cv.height < wh) {
      cv.width = Math.max(cv.width, w);
      cv.height = Math.max(cv.height, wh);
    }
    czysto(w, wh);
    model(m, q, W, H, fw);
    c.globalAlpha = krycie;
    c.imageSmoothingQuality = "high";
    c.drawImage(cv, 0, cv.height - wh, w, wh, 0, 0, W, H);
    c.globalAlpha = 1;
    return true;
  }

  /**
   * Wszystkie pary w jednym przebiegu na wspólnym płótnie W x H (px strony), od najdalszej. Każda dostaje swój plaster głębi,
   * więc bliższa zawsze zasłania dalszą. Zmiana rozmiaru płótna i rysunek są w tej samej klatce: bez mignięcia.
   */
  function scena(pary: ParaSceny[], W: number, H: number, gestosc: number) {
    if (!zyje || !pr || !gl || gl.isContextLost()) return;
    const w = Math.max(1, Math.round(W * gestosc)),
      h = Math.max(1, Math.round(H * gestosc));
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    czysto(w, h);
    /* płótno ma gęstość ekranu bez zapasu, więc gładkość refleksów daje shader */
    gl.uniform1i(u("uProbek"), 4);
    pary.forEach((p, i) => {
      const m = M.get(p.id);
      if (!m || p.krycie < 0.004) return;
      gl.depthRange((pary.length - 1 - i) / pary.length, (pary.length - i) / pary.length);
      model(m, p.q, W, H, p.w, (2 * p.x) / W - 1, 1 - (2 * p.y) / H, (p.tilt * Math.PI) / 180, p.krycie > 0.996 ? 1 : p.krycie, p.mgla);
    });
  }
  return {
    wczytaj,
    /** ile razy gęściej niż ekran rysować (mniej na gęstym ekranie i na słabym sprzęcie) */
    ustawGestosc: (n: number) => (nad = n),
    rysuj,
    scena,
    /** hero zniknęło z ekranu: płótno oddaje pamięć karty, wraca z pierwszą klatką */
    odpocznij() {
      if (cv.width > 1) cv.width = cv.height = 1;
    },
    ma: (id: string) => zyje && M.has(id),
    zniszcz() {
      zyje = false;
      cv.removeEventListener("webglcontextlost", utrata);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
