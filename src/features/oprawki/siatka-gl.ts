import { programWTle } from "@/lib/gl-program";
import { bezKlatki, okno, wKlatce, type Zadanie } from "@/lib/klatka";
import { clamp, czyMniejRuchu } from "@/lib/ruch";
import { KOLUMNY, napis, rysujAtlas, type KafelAtlasu } from "./atlas";
import { palecNaSiatce } from "./palec";

/*
 * Galeria oprawek: nieskończona siatka grubych szklanych kafli (port gallery() z rozpiski, grid.js).
 * Jeden przebieg shadera, zdjęcia w jednym atlasie. Gruba płyta: gładki brzeg (fwidth), fazka z refrakcją, Fresnel,
 * połysk za kursorem, boczna ścianka w perspektywie, cień od sąsiednich kafli.
 * vt: widoczność każdej oprawki (filtry). Szary <-> kolor zawsze powoli i gładko, nigdy skokiem.
 * Komputer: siatka cały czas lekko płynie. Dotyk: rysuje tylko, gdy coś się rusza, w spoczynku stoi jedna ostra klatka,
 * a z dala od ekranu zdjęcia i płótno znikają z pamięci karty graficznej (uspij, obudz).
 * Czysty DOM i WebGL, bez Reacta: komponent tworzy new SiatkaSzkla(canvas, opcje) i woła zniszcz() przy odmontowaniu.
 */
export type Prostokat = { left: number; top: number; width: number; height: number };

/** źródło podglądu: skąd zdjęcie przypływa i dokąd wraca (kafel szkła, karta siatki, mur nowości) */
export type Zrodlo = {
  rect(): Prostokat | null;
  /** promień narożnika w px */
  rad: number;
  /** gładkość squircle źródła */
  sm?: number;
  /** jak bardzo źródło jest szare (odfiltrowane) 0..1 */
  szary?(): number;
  hide?(on: boolean): void;
  release?(): void;
  /** zdjęcie na źródle, gdy inne niż zwykłe zdjęcie kafla (mur nowości) */
  foto?: string;
  /** ujęcie, od którego zaczyna karuzela (hero, przod, bok, detal) */
  ujecie?: string;
};

export type Kafel = Prostokat & { i: number; col: number; row: number; rad: number; sm: number; widok: number; dist: number };

/** coś, co leży na scenie (pasek filtrów, punkt "i"): px względem canvasu; waga 1 = nazwa pod spodem nie do przyjęcia */
export type Przeszkoda = Prostokat & { waga: number };

export type OpcjeSiatki = {
  kafle: KafelAtlasu[];
  napisNowosc: string;
  onOtworz(i: number, zrodlo: Zrodlo): void;
  /** co leży na scenie, gdy sekcja stoi w oknie: w spoczynku nie może zasłaniać nazwy ani ceny */
  przeszkody?(): Przeszkoda[];
  /** brak WebGL albo utracony kontekst: galeria przechodzi na zwykłą siatkę */
  onBrakGL(): void;
  /** dotyk: siatka zwolniła pamięć z dala od ekranu (true) albo znowu jest gotowa (false) */
  onSen?(spi: boolean): void;
  /** palec złapał siatkę przytrzymaniem albo ją puścił */
  onZlapana?(tak: boolean): void;
  /** ktoś pierwszy raz sam przesunął siatkę (palcem, myszą albo strzałkami): podpowiedź nie jest już potrzebna */
  onPrzesunieta?(): void;
};

/** najwyżej tyle modeli w szkle (szerokość tekstury widoczności) */
export const MAKS_KAFLI = 32;
const A = 1.333;
/** siatka płynie sama (tylko komputer): przesunięcie na klatkę 60 Hz */
const DRYF = 0.0011;
/** dotyk: po tylu ms z dala od ekranu siatka zwalnia pamięć karty graficznej */
const SEN = 2500;
/** szerokość kafla w miniaturze atlasu (cała zajmuje około 1 MB) */
const MALY = 160;
/** ile prędkości zostaje po klatce 60 Hz: mysz i palec (palec jedzie dalej, jak lista w telefonie) */
const TLUM = 0.955;
const TLUM_PALCA = 0.965;
/** najszybszy rzut palcem, w komórkach na klatkę */
const RZUT = 0.36;

const GRID_FS = `
#ifdef GL_OES_standard_derivatives
#extension GL_OES_standard_derivatives : enable
#endif
precision highp float;
uniform vec2 res, off, vel, ptr, grid; uniform vec3 hole, hov, mgla; uniform float cell, cnt; uniform sampler2D t, vt;
const vec2 A = vec2(1.333, 1.), B0 = A * .5 - .035;
float sq(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; vec2 m = max(q, 0.); return pow(pow(m.x,2.7)+pow(m.y,2.7),1./2.7) + min(max(q.x,q.y),0.) - r; }
float bx(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x,q.y),0.) - r; }
float prod(vec2 id){ return mod(id.x*3. + id.y*4. + floor(id.y*.5)*3., cnt); }
float same(vec2 a, vec3 b){ return b.z * (1. - step(.5, abs(a.x-b.x) + abs(a.y-b.y))); }
float vis(vec2 id){ return texture2D(vt, vec2((prod(id) + .5) / 32., .5)).r * (1. - same(id, hole)); }
vec3 pic(float n, vec2 uv){ uv = clamp(uv, .004, .996); return texture2D(t, (vec2(mod(n,4.), floor(n/4.)) + uv) / grid).rgb; }
vec2 bend(vec2 f){ vec2 p = (f - .5*res) / res.y; float k = dot(p,p); return p * (1. + .115*k + .05*k*k); }
void main(){
  vec2 f = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y), p0 = (f - .5*res) / res.y; float k0 = dot(p0, p0);
  vec2 p = p0 * (1. + .115*k0 + .05*k0*k0), g = p / cell + off; float px = (1. + .345*k0 + .25*k0*k0) / (res.y * cell);
  float row = floor(g.y), sx = mod(row, 2.) * .5 * A.x, col = floor((g.x + sx) / A.x);
  vec2 id = vec2(col, row), q = vec2(g.x + sx - (col + .5) * A.x, g.y - row - .5);
  vec2 lp = bend(ptr), ld = normalize(lp - p + 1e-5); vec3 wall = vec3(.898, .894, .882);
  float n = prod(id), v = vis(id), k = mix(.84, 1., v) * (1. + .014 * same(id, hov));
  vec2 b = B0 * k; float r = .2 * k, d = sq(q, b, r);
#ifdef GL_OES_standard_derivatives
  float aa = clamp(fwidth(d), .6 * px, 2.5 * px);
#else
  float aa = px;
#endif
  float m = clamp(.5 - d / aa, 0., 1.) * mix(.5, 1., v);
  vec2 e = vec2(.003, 0.), nr = normalize(vec2(sq(q + e.xy, b, r) - sq(q - e.xy, b, r), sq(q + e.yx, b, r) - sq(q - e.yx, b, r)) + 1e-6);
  vec3 o = wall;
  /* tło: cień sąsiednich kafli i boczna ścianka. Pod pełnym kaflem go nie widać, więc się nie liczy; w szczelinie
     liczą się tylko cztery najbliższe kafle, cień dalszych jest niewidoczny */
  if (m < .999) {
    vec2 so = clamp((p - lp) * .05, -.03, .03) + vec2(.004, .014); float sh = 0., zy = q.y < 0. ? -1. : 1.;
    for (int j = 0; j < 2; j++) {
      float r2 = row + float(j) * zy, s2 = mod(r2, 2.) * .5 * A.x, c2 = floor((g.x + s2) / A.x), x2 = g.x + s2 - (c2 + .5) * A.x, zx = x2 < 0. ? -1. : 1.;
      for (int i = 0; i < 2; i++) {
        vec2 nid = vec2(c2 + float(i) * zx, r2), nq = vec2(x2 - float(i) * zx * A.x, g.y - r2 - .5);
        float nv = vis(nid), nk = mix(.84, 1., nv), d1 = bx(nq - so, B0 * nk, .2 * nk), d2 = bx(nq - so * .25, B0 * nk, .2 * nk);
        sh = 1. - (1. - sh) * (1. - (.19 * exp(-max(d1, 0.) * 15.) + .13 * exp(-max(d2, 0.) * 60.)) * (.2 + .8 * nv));
      }
    }
    vec3 bg = wall * (1. - sh) * (1. + .035 * exp(-length(p - lp) * 2.2));
    vec2 dl = clamp(p * .034 + vel * .6, -.03, .03); float db = min(bx(q + dl, b, r), bx(q + dl * .5, b, r)), ln = length(dl) + 1e-4, sd = clamp(d / ln, 0., 1.);
    float side = clamp(.5 - db / aa, 0., 1.) * clamp(.5 + d / aa, 0., 1.);
    vec3 sc = mix(vec3(.74, .76, .74), vec3(.40, .43, .41), sd) + .25 * max(dot(nr, ld), 0.) * (1. - sd);
    o = mix(bg, sc, side * (.25 + .6 * v));
  }
  if (m > .001) {
    float w = clamp(1. + d / .085, 0., 1.), a = w * w * w;
    vec2 tilt = p * .05 + vel * .55, uv = q / (2. * b) + .5, shf = (nr * a * .128 + tilt * (1. - w) * .25) / (2. * b);
    float ca = .08 + .8 * length(vel);
    vec3 c = vec3(pic(n, uv - shf * (1. - ca * .5)).r, pic(n, uv - shf).g, pic(n, uv - shf * (1. + ca * .5)).b);
    vec3 N = normalize(vec3(nr * (a * 2.4 + w * w * .35) + p * .16 + vel * 1.6, 1.)), L = normalize(vec3(lp - p, .6)), H = normalize(L + vec3(0., 0., 1.));
    float nh = max(dot(N, H), 0.), sheen = pow(nh, 80.) * .26 + pow(nh, 10.) * .06, glint = pow(nh, 300.) * 1.2 * smoothstep(.2, .75, w), fres = pow(1. - N.z, 2.2);
    c *= 1. - .2 * a;
    c = mix(c, mix(vec3(.80, .80, .79), vec3(1.), clamp(.5 - N.y * 1.5, 0., 1.)), clamp(fres * .7, 0., .6));
    c += vec3(1., .99, .965) * (sheen + glint);
    c += exp(-pow((d + 1.4 * aa) / aa, 2.)) * (.06 + .34 * max(dot(nr, ld), 0.));
    c *= 1. - .07 * exp(-pow((d + .0765) / .012, 2.));
    vec3 ghost = mix(wall * 1.035, vec3(dot(c, vec3(.299, .587, .114))) * .55 + wall * .5, .3) + (sheen + glint) * .4;
    o = mix(o, mix(ghost, c, v), m);
  }
  float vg = smoothstep(1.35, .55, length(p * vec2(.82, 1.15))); o = mix(wall, o, smoothstep(0., .5, vg));
  /* góra i dół rozpływają się w tło strony: miękka rampa bez widocznego początku i końca; pasma i całość prowadzi przewijanie */
  float yy = f.y / res.y, al = smoothstep(0., 1., clamp(yy / mgla.x, 0., 1.)) * smoothstep(0., 1., clamp((1. - yy) / mgla.y, 0., 1.));
  al = al * mix(al, 1., .35) * mgla.z; gl_FragColor = vec4(o * al, al);
}`;

const VS = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const NAZWY = ["res", "off", "vel", "ptr", "grid", "hole", "hov", "mgla", "cell", "cnt", "t", "vt"] as const;
type Uniformy = Record<(typeof NAZWY)[number], WebGLUniformLocation | null>;

const modulo = (a: number, b: number) => ((a % b) + b) % b;
const zz = (q: number) => 1 + 0.115 * q + 0.05 * q * q;
const io = (q: number) => (q < 0.5 ? 4 * q * q * q : 1 - (-2 * q + 2) ** 3 / 2);

type Tween = { a: number; b: number; t0: number; ms: number };

export class SiatkaSzkla {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null = null;
  private u: Uniformy | null = null;
  private o: OpcjeSiatki;
  private N: number;
  private reduced = czyMniejRuchu();
  private vb = new Uint8Array(32).fill(255);
  private S = { x: 0.35, y: 0.2, vx: 0, vy: 0, hold: false };
  /* palec: gest prowadzi palec.ts, a nie wskaźnik; t: kiedy ostatnio był ruch */
  private D = { on: false, palec: false, id: 0, x: 0, y: 0, t: 0, moved: 0 };
  /* dotyk: skąd palec ostatnio jechał (prędkość po puszczeniu) i czy siatka jedzie teraz z tego rozpędu */
  private slad: { t: number; x: number; y: number }[] = [];
  private rzucona = false;
  /* spoczynek w pionie: ruszone = trzeba policzyć od nowa, cisza = dokąd siatka spokojnie dojeżdża */
  private ruszone = true;
  private cisza: number | null = null;
  private wymiar = "";
  /* góra, dół i wysokość sceny w oknie z ostatniej klatki (faza czytaj) */
  private gora = NaN;
  private dol = 0;
  private wys = 0;
  /* clientWidth i clientHeight płótna z ResizeObservera: klatka ich nie mierzy */
  private cw = 0;
  private ch = 0;
  /* podpowiedź (reka.tsx): wirtualny palec prowadzi siatkę jak prawdziwy; on = dryf oddany, dotyk = trzyma siatkę */
  private R = { on: false, dotyk: false, x: 0, y: 0, t: 0 };
  private przesunieta = false;
  private vis: Float32Array;
  private cel: Float32Array;
  private tw: (Tween | null)[];
  private hole = { x: 0, y: 0, a: 0, tw: null as Tween | null };
  private hov = { x: 0, y: 0, a: 0, to: 0 };
  private P = { x: -1, y: -1, tx: 0, ty: 0, in: false };
  /* rozpływanie: pasmo u góry i u dołu (ułamek wysokości), siła całej sceny; a < 0 = jeszcze nie policzone */
  private M = { g: 0, d: 0, a: -1 };
  private lx = 0;
  private ly = 0;
  private last = 0;
  private wolne = 0;
  private cap = 1;
  private raf = 0;
  private widac = false;
  /* dotyk albo mniej ruchu: nic nie płynie samo, a gdy nic się nie rusza, nic się nie rysuje */
  private dotyk = matchMedia("(pointer: coarse)").matches;
  private spokojna = this.dotyk || this.reduced;
  private spi = false;
  private atlas: { tex: WebGLTexture; w: number; h: number } | null = null;
  /* dotyk: cały atlas w miniaturze, w zwykłej pamięci; po przebudzeniu siatka stoi od razu, a potem się wyostrza */
  private zapas: HTMLCanvasElement | null = null;
  private obs: IntersectionObserver | null = null;
  private sprzataj: (() => void)[] = [];
  private zniszczona = false;
  private atlasTok = 0;

  constructor(canvas: HTMLCanvasElement, o: OpcjeSiatki) {
    this.canvas = canvas;
    this.o = o;
    this.N = Math.min(MAKS_KAFLI, Math.max(1, o.kafle.length));
    this.vis = new Float32Array(this.N).fill(1);
    this.cel = new Float32Array(this.N).fill(1);
    this.tw = new Array<Tween | null>(this.N).fill(null);
    this.S.vx = this.spokojna ? 0 : DRYF;
    this.cap = Math.min(devicePixelRatio || 1, 2);
  }

  /** Startuje WebGL. "brak" = brak WebGL (komponent pokazuje zwykłą siatkę), "stop" = zniszczona w trakcie startu. */
  async start(): Promise<"ok" | "brak" | "stop"> {
    const c = this.canvas;
    const gl = c.getContext("webgl", { antialias: false, alpha: true, premultipliedAlpha: true });
    if (!gl || gl.isContextLost()) return "brak";
    /* nowy kontekst i kompilacja to osobne zadania, a na wynik shadera nie czekamy w miejscu (lib/gl-program.ts): start
       przypadał w środku przewijania i zatrzymywał stronę na 0,4 do 0,9 s */
    await new Promise((r) => setTimeout(r, 0));
    if (this.zniszczona) return "stop";
    gl.getExtension("OES_standard_derivatives");
    const p = await programWTle(gl, VS, GRID_FS, "galeria", () => this.zniszczona);
    if (this.zniszczona) return "stop";
    if (!p) return "brak";
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const l = gl.getAttribLocation(p, "p");
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    const u = Object.fromEntries(NAZWY.map((n) => [n, gl.getUniformLocation(p, n)])) as Uniformy;
    this.gl = gl;
    this.u = u;
    /* tekstura 0: atlas zdjęć (wgraj) */
    gl.uniform1i(u.t, 0);
    /* tekstura 1: widoczność (filtry) */
    gl.uniform1i(u.vt, 1);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    this.parametry(gl.NEAREST);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 32, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, this.vb);
    gl.activeTexture(gl.TEXTURE0);
    const utrata = (e: Event) => {
      e.preventDefault();
      this.o.onBrakGL();
    };
    c.addEventListener("webglcontextlost", utrata);
    this.sprzataj.push(() => c.removeEventListener("webglcontextlost", utrata));
    await this.wgraj(this.o.kafle, this.o.napisNowosc);
    if (this.zniszczona) return "stop";
    this.S.y = this.spoczynek() ?? this.S.y;
    this.zdarzenia();
    this.obs = new IntersectionObserver(
      (es) => {
        this.widac = es[es.length - 1].isIntersecting;
        if (this.widac) this.budz();
        else this.stop();
      },
      { rootMargin: "80px" },
    );
    this.obs.observe(c);
    /* po układzie wymiary są już policzone, więc odczyt tu nic nie kosztuje */
    const ro = new ResizeObserver(() => {
      this.mierz();
      this.budz();
    });
    ro.observe(c);
    this.sprzataj.push(() => ro.disconnect());
    if (this.dotyk) this.pilnujSnu();
    return "ok";
  }

  private parametry(filtr: number) {
    const gl = this.gl;
    if (!gl) return;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filtr);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filtr);
  }

  /**
   * Jest co rysować: rusza pętla klatek (sama staje, gdy na dotyku nic się już nie rusza). Pętla żyje we wspólnej klatce
   * strony (lib/klatka.ts): pozycję sceny mierzy w fazie czytaj, a rysuje w fazie pisz, więc nie wymusza układu.
   */
  private zad: Zadanie = { czytaj: () => this.czytaj(), pisz: (n) => this.klatka(n) };
  private budz = () => {
    if (this.raf || !this.widac || this.spi || this.zniszczona) return;
    this.last = 0;
    this.raf = 1;
    wKlatce(this.zad);
  };
  private stop() {
    bezKlatki(this.zad);
    this.raf = 0;
  }
  private mierz() {
    this.cw = this.canvas.clientWidth;
    this.ch = this.canvas.clientHeight;
  }
  /** szerokość i wysokość płótna; do pierwszego pomiaru ResizeObservera (i gdy scena jest schowana) prosto z układu */
  private get W() {
    if (!this.cw) this.mierz();
    return this.cw;
  }
  private get H() {
    if (!this.cw) this.mierz();
    return this.ch;
  }

  /** Nowy atlas: zmiana języka (znak "Nowość"), ceny albo listy oprawek. Liczba kafli zostaje z konstruktora. */
  async wgraj(kafle: KafelAtlasu[], napisNowosc: string) {
    const gl = this.gl;
    if (!gl) return;
    const my = ++this.atlasTok;
    this.wgrane = { kafle, napis: napisNowosc };
    const w = this.wariant();
    this.war = w.klucz;
    /* atlas mieści się w największej teksturze karty */
    const maks = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
      rzedy = Math.max(1, Math.ceil(this.N / KOLUMNY)),
      k = Math.min(w.k, maks / (640 * KOLUMNY), maks / (480 * rzedy)),
      kw = Math.floor(640 * k),
      kh = Math.floor(480 * k);
    /* ten sam rozmiar: kafle podmieniają się w miejscu, bez drugiej tekstury */
    const stary = this.atlas,
      nowy = stary?.w === kw && stary.h === kh ? stary : { tex: gl.createTexture(), w: kw, h: kh };
    gl.activeTexture(gl.TEXTURE0);
    if (nowy !== stary) {
      gl.bindTexture(gl.TEXTURE_2D, nowy.tex);
      this.parametry(gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, kw * KOLUMNY, kh * rzedy, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
      if (stary) gl.bindTexture(gl.TEXTURE_2D, stary.tex);
    }
    let maly: HTMLCanvasElement | null = null;
    if (this.dotyk) {
      maly = document.createElement("canvas");
      maly.width = MALY * KOLUMNY;
      maly.height = MALY * 0.75 * rzedy;
    }
    const mx = maly?.getContext("2d", { willReadFrequently: true });
    const ok = await rysujAtlas(kafle.slice(0, this.N), napisNowosc, kw / 640, w.pn, w.pc, (i, c) => {
      if (my !== this.atlasTok || this.zniszczona || !this.gl) return false;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, nowy.tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, (i % KOLUMNY) * kw, Math.floor(i / KOLUMNY) * kh, gl.RGB, gl.UNSIGNED_BYTE, c);
      if (this.atlas) gl.bindTexture(gl.TEXTURE_2D, this.atlas.tex);
      mx?.drawImage(c, (i % KOLUMNY) * MALY, Math.floor(i / KOLUMNY) * MALY * 0.75, MALY, MALY * 0.75);
      return true;
    });
    if (!ok) {
      if (nowy !== stary) gl.deleteTexture(nowy.tex);
      return;
    }
    this.atlas = nowy;
    this.zapas = maly;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, nowy.tex);
    if (stary && stary !== nowy) gl.deleteTexture(stary.tex);
    gl.uniform2f(this.u!.grid, KOLUMNY, rzedy);
    this.budz();
  }

  /* ---------- sen: na telefonie atlas i płótno żyją tylko w pobliżu ekranu ---------- */
  private pilnujSnu() {
    let zegar = 0;
    const io = new IntersectionObserver(
      (es) => {
        window.clearTimeout(zegar);
        if (es[es.length - 1].isIntersecting) void this.obudz();
        else zegar = window.setTimeout(this.uspij, SEN);
      },
      { rootMargin: "200% 0px" },
    );
    io.observe(this.canvas);
    this.sprzataj.push(() => {
      window.clearTimeout(zegar);
      io.disconnect();
    });
  }
  private uspij = () => {
    const gl = this.gl;
    if (!gl || this.spi || this.S.hold || !this.canvas.offsetWidth) return;
    this.spi = true;
    this.atlasTok++;
    this.stop();
    if (this.atlas) gl.deleteTexture(this.atlas.tex);
    this.atlas = null;
    this.canvas.width = this.canvas.height = 1;
    this.o.onSen?.(true);
  };
  private async obudz() {
    const gl = this.gl;
    if (!this.spi || !this.wgrane || !gl) return;
    this.spi = false;
    const tex = this.zapas && gl.createTexture();
    if (this.zapas && tex) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      this.parametry(gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, this.zapas);
      this.atlas = { tex, w: MALY, h: MALY * 0.75 };
      this.budz();
      this.o.onSen?.(false);
    }
    await this.wgraj(this.wgrane.kafle, this.wgrane.napis);
    if (!tex && !this.spi && this.atlas && !this.zniszczona) this.o.onSen?.(false);
  }

  /**
   * Wysokość komórki jako ułamek wysokości sceny. Liczy się szerokość: na telefonie widać około 1,8 kafla w poziomie,
   * od 846 px około 2,1. W szerokim i niskim oknie pilnuje wysokość: kafel ma najwyżej 0,6 tego, co widać, więc jeden
   * wiersz mieści się cały między paskiem filtrów a dołem sceny.
   */
  private cell = () => {
    const W = this.W,
      H = this.H || 1,
      n = W < 700 ? 1.8 + clamp((W - 390) / 480, 0, 0.083) : 1.883 + 0.217 * clamp((W - 700) / 146) + 0.1 * clamp((W - 846) / 354);
    return Math.min((0.6 * Math.min(H, okno().h || H)) / H, W ? W / (n * A * H) : 0.6);
  };
  /** napisy i rozdzielczość atlasu pod wielkość kafla: mały kafel dostaje większy stopień, a tekstura nie ząbkuje */
  private wariant() {
    const sk = Math.max(0.2, (A * 0.95 * this.cell() * (this.H || 1)) / 640),
      pn = clamp(Math.round(8.2 / sk) * 2, 42, 52),
      pc = clamp(Math.round(8.2 / sk) * 2, 24, 40),
      /* zdjęcia mają 1080 px szerokości, więc większy atlas (gęsty ekran) bierze z nich więcej, a pobrane pliki są te same;
         na dotyku dokładniejszy krok i mniejszy zapas, bo każdy megabajt tekstury się liczy */
      gest = Math.min(devicePixelRatio || 1, 2),
      k = this.dotyk ? clamp(Math.ceil(sk * gest * 1.12 * 8) / 8, 0.5, 1.5) : clamp(Math.ceil(sk * gest * 1.25 * 4) / 4, 0.5, 1.5);
    return { pn, pc, k, klucz: `${pn}|${pc}|${k}` };
  }
  private wgrane: { kafle: KafelAtlasu[]; napis: string } | null = null;
  private war = "";
  private warOd = 0;
  private prod = (col: number, row: number) => modulo(col * 3 + row * 4 + Math.floor(row / 2) * 3, this.N);

  /** ekran (px w canvasie) -> siatka bez przesunięcia: to samo odwzorowanie co w shaderze */
  private wSiatce(cx: number, cy: number): [number, number] {
    const H = this.H || 1,
      x = (cx - this.W / 2) / H,
      y = (cy - H / 2) / H,
      z = zz(x * x + y * y) / this.cell();
    return [x * z, y * z];
  }

  /** ekran (px w canvasie) -> komórka */
  komorka(cx: number, cy: number) {
    const [gx, gy] = this.wSiatce(cx, cy),
      x = gx + this.S.x,
      row = Math.floor(gy + this.S.y),
      col = Math.floor((x + modulo(row, 2) * 0.5 * A) / A);
    return { col, row, i: this.prod(col, row) };
  }

  /**
   * Spoczynek w pionie: pasek filtrów i punkt "i" nie stoją na nazwie ani na cenie. Zwraca najbliższe przesunięcie
   * (licząc od od, najwyżej maks wiersza dalej), przy którym napisy wierszy mijają wszystkie przeszkody, albo null, gdy
   * już jest dobrze.
   * W poziomie siatka cały czas płynie, więc liczy się tylko wysokość wierszy w miejscu przeszkody.
   */
  private spoczynek(od = this.S.y, maks = 0.5): number | null {
    const W = this.W,
      H = this.H,
      lista = this.o.przeszkody?.() ?? [];
    if (!W || !H || !lista.length) return null;
    const sc = this.cell(),
      w = this.wariant(),
      n = napis(w.pn, w.pc),
      /* góra nazwy i dół ceny w komórce (kafel zajmuje jej środkowe 0,93) */
      g0 = 0.5 + ((n.nazwa - w.pn * 0.62) / 480 - 0.5) * 0.93,
      g1 = 0.5 + ((n.cena + w.pc * 0.28) / 480 - 0.5) * 0.93,
      ile = Math.ceil(0.5 / sc) + 1;
    /* wysokość na ekranie w danej kolumnie pikseli: soczewka sceny lekko ugina wiersze */
    const ekran = (gy: number, x: number) => {
      const t = gy * sc;
      let y = t;
      for (let k = 0; k < 5; k++) y = t / zz(x * x + y * y);
      return y * H + H / 2;
    };
    const koszt = (sy: number) => {
      let suma = 0;
      for (const p of lista) {
        /* telefon: pasek filtrów zajmuje całą szerokość, więc napis schowany pod nim cały razi mniej niż wystający do połowy */
        const szeroka = p.waga === 1 && p.width > W * 0.8;
        for (const u of [0, 0.5, 1]) {
          const x = (clamp(p.left + p.width * u, 0, W) - W / 2) / H;
          for (let r = Math.floor(sy) - ile; r <= Math.floor(sy) + ile; r++) {
            const a = ekran(r + g0 - sy, x),
              b = ekran(r + g1 - sy, x),
              wspolne = Math.min(b, p.top + p.height + 8) - Math.max(a, p.top - 8);
            if (wspolne > 0) suma += wspolne * p.waga * (szeroka && a >= p.top && b <= p.top + p.height ? 0.5 : 1);
          }
        }
      }
      return suma;
    };
    const tu = koszt(od);
    let naj = tu,
      dokad: number | null = null;
    for (let d = 0.02; d <= maks; d += 0.02)
      for (const z of [-d, d]) {
        /* droga też kosztuje, więc z równie dobrych miejsc wygrywa bliższe */
        const q = koszt(od + z) + d * sc * H * 0.04;
        if (q < naj - 4) {
          naj = q;
          dokad = od + z;
        }
      }
    return dokad;
  }

  /**
   * Komórka -> prostokąt na ekranie. Narożnik kafla to superelipsa (n = 2,7, promień .215 h); squircle(w, h, .166 h, .3)
   * zaczyna łuk w tym samym miejscu i ma ten sam środek łuku, więc zdjęcie siada na kafel bez uskoku.
   */
  rectOf(col: number, row: number): Kafel {
    const c = this.canvas,
      W = this.W,
      H = this.H,
      sc = this.cell(),
      i = this.prod(col, row),
      s = 0.84 + 0.16 * this.cel[i],
      px = ((col + 0.5) * A - modulo(row, 2) * 0.5 * A - this.S.x) * sc,
      py = (row + 0.5 - this.S.y) * sc,
      R = Math.hypot(px, py);
    let r0 = R;
    for (let n = 0; n < 6; n++) r0 -= (r0 * zz(r0 * r0) - R) / (1 + 0.345 * r0 * r0 + 0.25 * r0 ** 4);
    const f = R ? r0 / R : 1,
      z = zz(r0 * r0),
      b = c.getBoundingClientRect(),
      cx = b.left + W / 2 + px * f * H,
      cy = b.top + H / 2 + py * f * H,
      w = (((A - 0.07) * sc * H) / z) * s,
      h = ((0.93 * sc * H) / z) * s;
    return { left: cx - w / 2, top: cy - h / 2, width: w, height: h, i, col, row, rad: h * 0.166, sm: 0.3, widok: 1, dist: 0 };
  }

  /** kafle widoczne na ekranie (z ułamkiem widoczności i odległością od środka) */
  tiles(): Kafel[] {
    const c = this.canvas.getBoundingClientRect();
    if (!c.width || !this.canvas.offsetWidth) return [];
    const W = c.width,
      H = c.height,
      sc = this.cell(),
      out: Kafel[] = [];
    const g = [
      [0, 0],
      [W, 0],
      [0, H],
      [W, H],
    ].map(([x, y]) => {
      const a = (x - W / 2) / H,
        b = (y - H / 2) / H,
        z = zz(a * a + b * b);
      return [(a * z) / sc + this.S.x, (b * z) / sc + this.S.y];
    });
    const xs = g.map((q) => q[0]),
      ys = g.map((q) => q[1]);
    const vx = Math.max(c.left, 0),
      vy = Math.max(c.top, 0),
      vX = Math.min(c.right, innerWidth),
      vY = Math.min(c.bottom, innerHeight);
    for (let row = Math.floor(Math.min(...ys)) - 1; row <= Math.ceil(Math.max(...ys)); row++)
      for (let col = Math.floor(Math.min(...xs) / A) - 1; col <= Math.ceil(Math.max(...xs) / A) + 1; col++) {
        const r = this.rectOf(col, row),
          iw = Math.min(r.left + r.width, vX) - Math.max(r.left, vx),
          ih = Math.min(r.top + r.height, vY) - Math.max(r.top, vy);
        if (iw > 0 && ih > 0) {
          r.widok = (iw * ih) / (r.width * r.height);
          r.dist = Math.hypot(r.left + r.width / 2 - (vx + vX) / 2, r.top + r.height / 2 - (vy + vY) / 2);
          out.push(r);
        }
      }
    return out;
  }

  nearest(i: number): Kafel | null {
    return (
      this.tiles()
        .filter((t) => t.i === i && t.widok > 0.6)
        .sort((a, b) => a.dist - b.dist)[0] ?? null
    );
  }

  private dziura(on: boolean) {
    this.budz();
    if (this.reduced) {
      this.hole.tw = null;
      this.hole.a = on ? 1 : 0;
      return;
    }
    this.hole.tw = { a: this.hole.a, b: on ? 1 : 0, t0: performance.now(), ms: on ? 520 : 640 };
  }

  /**
   * Źródło podglądu: pozycję kafla liczymy na nowo przy zamknięciu, a na czas podglądu siatka stoi i ma w tym miejscu
   * dziurę. Dziura otwiera się i zamyka płynnie (kafel szarzeje pod zdjęciem i wraca do koloru, zanim zdjęcie usiądzie).
   */
  zrodlo(col: number, row: number): Zrodlo {
    return {
      rad: this.rectOf(col, row).rad,
      sm: 0.3,
      rect: () => {
        if (!this.canvas.offsetWidth) return null;
        const r = this.rectOf(col, row),
          c = this.canvas.getBoundingClientRect(),
          x = r.left + r.width / 2,
          y = r.top + r.height / 2;
        return x > c.left && x < c.right && y > Math.max(0, c.top) && y < Math.min(innerHeight, c.bottom) ? r : null;
      },
      szary: () => 1 - this.vis[this.prod(col, row)],
      hide: (on) => {
        if (on) {
          this.S.hold = true;
          this.hole.x = col;
          this.hole.y = row;
        }
        this.dziura(on);
      },
      release: () => this.hold(false),
    };
  }

  /** filtry: true = widoczna. Szary <-> kolor powoli (1150 ms do koloru, 820 ms do szarości). */
  ustaw(maska: boolean[]) {
    for (let i = 0; i < this.N; i++) {
      const b = maska[i] ? 1 : 0;
      if (this.cel[i] === b) continue;
      this.cel[i] = b;
      if (this.reduced) {
        this.vis[i] = b;
        this.tw[i] = null;
      } else this.tw[i] = { a: this.vis[i], b, t0: performance.now(), ms: b ? 1150 : 820 };
    }
    this.budz();
  }

  hold(on: boolean) {
    this.S.hold = on;
    this.budz();
  }

  private otworz(h: { col: number; row: number; i: number }) {
    this.o.onOtworz(h.i, this.zrodlo(h.col, h.row));
  }

  /** punkt siatki złapany w (D.x, D.y) zostaje pod wskaźnikiem, także przy brzegu, gdzie soczewka sceny zmienia skalę */
  private prowadz(cx: number, cy: number, t: number) {
    const r = this.canvas.getBoundingClientRect(),
      D = this.D,
      S = this.S,
      P = this.P;
    P.tx = cx - r.left;
    P.ty = cy - r.top;
    P.in = true;
    const [ax, ay] = this.wSiatce(D.x - r.left, D.y - r.top),
      [bx, by] = this.wSiatce(P.tx, P.ty),
      dx = bx - ax,
      dy = by - ay,
      /* prędkość na klatkę 60 Hz, niezależnie od tego, jak gęsto ekran zgłasza ruch */
      k = 16.67 / clamp(t - D.t, 4, 60);
    D.moved += Math.abs(cx - D.x) + Math.abs(cy - D.y);
    D.x = cx;
    D.y = cy;
    D.t = t;
    S.x -= dx;
    S.y -= dy;
    S.vx = S.vx * 0.5 - dx * k * 0.5;
    S.vy = S.vy * 0.5 - dy * k * 0.5;
    if (D.palec || D.moved >= 6) this.sama();
    this.budz();
  }
  /* ktoś sam przesunął siatkę: wie już, że się da */
  private sama() {
    if (this.przesunieta) return;
    this.przesunieta = true;
    this.o.onPrzesunieta?.();
  }

  /* ---------- podpowiedź (reka.tsx): wirtualny palec w px płótna, z tej samej klatki co dłoń na ekranie ---------- */
  get wymiary() {
    return { w: this.W, h: this.H };
  }
  /** nikt jej nie trzyma i nie jedzie z rozpędu (komputer: tylko dryfuje), podgląd zamknięty */
  get stoi() {
    const S = this.S;
    return !this.D.on && !S.hold && !this.hole.a && this.cisza === null && Math.hypot(S.vx - (this.spokojna ? 0 : DRYF), S.vy) < 0.002;
  }
  get przesuwana() {
    return this.przesunieta;
  }
  /** podpowiedź bierze siatkę (dryf gaśnie) albo ją oddaje (dryf wraca); oddana w trakcie dotyku staje, gdzie jest */
  rekaWez(on: boolean) {
    const R = this.R;
    if (!on && R.dotyk) {
      R.dotyk = false;
      this.S.vx = this.S.vy = 0;
      this.ruszone = !this.reduced;
    }
    R.on = on;
    if (!on && !this.dotyk) this.P.in = false;
    this.budz();
  }
  rekaDotyk(x: number, y: number, t: number) {
    const R = this.R;
    Object.assign(R, { dotyk: true, x, y, t });
    this.S.vx = this.S.vy = 0;
    this.rzucona = false;
    this.cisza = null;
    this.slad = [];
    this.budz();
  }
  /** jak prowadz(): punkt siatki pod palcem zostaje pod palcem, także tam, gdzie soczewka sceny zmienia skalę */
  rekaRuch(x: number, y: number, t: number) {
    const R = this.R,
      S = this.S,
      P = this.P;
    if (!R.dotyk) return;
    const [ax, ay] = this.wSiatce(R.x, R.y),
      [bx, by] = this.wSiatce(x, y),
      dx = bx - ax,
      dy = by - ay,
      k = 16.67 / clamp(t - R.t, 4, 60);
    Object.assign(R, { x, y, t });
    S.x -= dx;
    S.y -= dy;
    S.vx = S.vx * 0.5 - dx * k * 0.5;
    S.vy = S.vy * 0.5 - dy * k * 0.5;
    /* światło szkła idzie za palcem, jak za kursorem */
    P.tx = x;
    P.ty = y;
    P.in = true;
    this.slad.push({ t, x: S.x, y: S.y });
    if (this.slad.length > 12) this.slad.shift();
    this.budz();
  }
  /** palec puszcza siatkę w ruchu: jedzie dalej z rozpędu i staje z odsłoniętymi napisami (rzuc) */
  rekaPusc(t: number) {
    const R = this.R,
      S = this.S;
    if (!R.dotyk) return;
    R.dotyk = false;
    const ost = this.slad[this.slad.length - 1],
      od = ost && this.slad.find((q) => ost.t - q.t <= 80);
    if (!ost || !od || od === ost || t - ost.t > 90) {
      S.vx = S.vy = 0;
      this.ruszone = !this.reduced;
    } else {
      const k = 16.67 / Math.max(32, ost.t - od.t),
        vx = (ost.x - od.x) * k,
        vy = (ost.y - od.y) * k,
        v = Math.hypot(vx, vy),
        m = v > RZUT ? RZUT / v : 1;
      this.rzuc(vx * m, vy * m);
    }
    this.budz();
  }

  /**
   * Siatka puszczona w ruchu. Wiadomo od razu, gdzie stanie, więc prędkość w pionie poprawia się o tyle, żeby napisy
   * wylądowały obok tego, co leży na scenie: jeden ruch aż do postoju, bez dosuwania na końcu.
   */
  private rzuc(vx: number, vy: number) {
    const S = this.S,
      droga = 1 / (1 - (this.dotyk ? TLUM_PALCA : TLUM));
    S.vx = vx;
    S.vy = vy;
    this.rzucona = true;
    /* góra sceny jest już za oknem: napisy ustawią się, gdy siatka wróci na ekran */
    this.ruszone = !this.reduced && this.canvas.getBoundingClientRect().top < -2;
    if (this.reduced || this.ruszone) return;
    const cel = this.spoczynek(S.y + vy * droga, 0.3);
    if (cel !== null) S.vy = (cel - S.y) / droga;
  }

  /** palec: kto prowadzi gest, rozstrzyga palec.ts; tu siatka staje, idzie za palcem i jedzie dalej z rozpędu */
  private podepnijPalec() {
    const D = this.D,
      S = this.S,
      hov = this.hov;
    const puszczona = () => {
      if (hov.to > 0) this.o.onZlapana?.(false);
      hov.to = 0;
    };
    this.sprzataj.push(
      palecNaSiatce(this.canvas, {
        jedzie: () => this.rzucona && Math.hypot(S.vx, S.vy) > 0.004,
        onDotyk: () => {
          D.on = D.palec = true;
          hov.to = 0;
          this.slad = [];
        },
        onZlap: (x, y, trzyma) => {
          D.x = x;
          D.y = y;
          D.t = performance.now();
          S.vx = S.vy = 0;
          this.rzucona = false;
          this.cisza = null;
          if (trzyma) {
            /* znak, że siatka jest złapana: kafel pod palcem lekko rośnie, Android odzywa się krótkim drgnięciem */
            const r = this.canvas.getBoundingClientRect(),
              h = this.komorka(x - r.left, y - r.top);
            Object.assign(hov, { x: h.col, y: h.row, a: 0, to: 3 });
            this.o.onZlapana?.(true);
            if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(8);
          }
          this.budz();
        },
        onRuch: (x, y, t) => {
          this.prowadz(x, y, t);
          this.slad.push({ t, x: S.x, y: S.y });
          if (this.slad.length > 12) this.slad.shift();
        },
        onKoniec: (rzut, t) => {
          D.on = D.palec = false;
          puszczona();
          const ost = this.slad[this.slad.length - 1],
            od = ost && this.slad.find((q) => ost.t - q.t <= 80);
          /* palec stał, zanim się oderwał: siatka zostaje dokładnie tam, gdzie ją zostawiono */
          if (!rzut || !ost || !od || t - ost.t > 90) {
            if (rzut) this.ruszone = false;
            S.vx = S.vy = 0;
          } else {
            if (od !== ost) {
              /* zdarzenia sklejone przez przyciętą stronę mają prawie ten sam czas: bez dolnej granicy siatka by wystrzeliła */
              const k = 16.67 / Math.max(32, ost.t - od.t);
              S.vx = (ost.x - od.x) * k;
              S.vy = (ost.y - od.y) * k;
            }
            /* najszybszy rzut to około dwóch ekranów; skraca się cała prędkość, więc kierunek zostaje */
            const v = Math.hypot(S.vx, S.vy),
              m = v > RZUT ? RZUT / v : 1;
            this.rzuc(S.vx * m, S.vy * m);
          }
          this.budz();
        },
        onStuk: (x, y) => {
          const r = this.canvas.getBoundingClientRect();
          this.otworz(this.komorka(x - r.left, y - r.top));
        },
      }),
    );
  }

  private zdarzenia() {
    const c = this.canvas,
      D = this.D,
      S = this.S,
      P = this.P,
      hov = this.hov;
    const dodaj = <K extends keyof HTMLElementEventMap>(typ: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      c.addEventListener(typ, fn);
      this.sprzataj.push(() => c.removeEventListener(typ, fn));
    };
    this.podepnijPalec();
    /* mniej ruchu na komputerze: pętla stoi, więc rozpływanie brzegów przelicza się przy przewijaniu */
    if (this.spokojna && !this.dotyk) {
      addEventListener("scroll", this.budz, { passive: true });
      this.sprzataj.push(() => removeEventListener("scroll", this.budz));
    }
    /* mysz i rysik; palec ma swoje zdarzenia (palec.ts) */
    dodaj("pointerdown", (e) => {
      if (e.pointerType === "touch" || e.button || D.on) return;
      D.on = true;
      D.id = e.pointerId;
      D.x = e.clientX;
      D.y = e.clientY;
      D.t = e.timeStamp;
      D.moved = 0;
      this.cisza = null;
      this.rzucona = false;
      try {
        c.setPointerCapture(e.pointerId);
      } catch {
        /* wskaźnik już zniknął */
      }
      c.style.cursor = "grabbing";
      hov.to = 0;
      this.budz();
    });
    dodaj("pointermove", (e) => {
      if (e.pointerType === "touch" || D.palec) return;
      if (D.on) {
        if (e.pointerId === D.id) this.prowadz(e.clientX, e.clientY, e.timeStamp);
        return;
      }
      const r = c.getBoundingClientRect();
      P.tx = e.clientX - r.left;
      P.ty = e.clientY - r.top;
      P.in = true;
      if (e.pointerType === "mouse") {
        const h = this.komorka(P.tx, P.ty);
        if (h.col !== hov.x || h.row !== hov.y) {
          hov.a = 0;
          hov.x = h.col;
          hov.y = h.row;
        }
        hov.to = 1;
      }
      this.budz();
    });
    dodaj("pointerleave", (e) => {
      if (e.pointerType === "touch") return;
      P.in = false;
      hov.to = 0;
      this.budz();
    });
    const up = (e: PointerEvent) => {
      if (!D.on || D.palec || e.pointerType === "touch" || e.pointerId !== D.id) return;
      D.on = false;
      c.style.cursor = "";
      /* mniej ruchu: siatka zostaje dokładnie tam, gdzie ją puszczono */
      this.ruszone = !this.reduced;
      /* ręka stała, zanim puściła: siatka zostaje, gdzie jest */
      if (e.timeStamp - D.t > 90) S.vx = S.vy = 0;
      S.vx = clamp(S.vx, -0.5, 0.5);
      S.vy = clamp(S.vy, -0.5, 0.5);
      this.budz();
      if (e.type !== "pointerup" || D.moved >= 6) return;
      const r = c.getBoundingClientRect();
      this.otworz(this.komorka(e.clientX - r.left, e.clientY - r.top));
    };
    dodaj("pointerup", up);
    dodaj("pointercancel", up);
    /* w trakcie przeciągania myszą drugi przycisk nie otwiera menu */
    dodaj("contextmenu", (e) => {
      if (D.on) e.preventDefault();
    });
    dodaj("keydown", (e) => {
      const q = ({ ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -0.03], ArrowDown: [0, 0.03] } as Record<string, [number, number]>)[e.key];
      if (q) {
        e.preventDefault();
        S.vx += q[0];
        S.vy += q[1];
        this.cisza = null;
        this.ruszone = !this.reduced;
        this.sama();
        this.budz();
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        this.otworz(this.komorka(this.W / 2, this.H / 2));
      }
    });
  }

  /**
   * Scena nie ma brzegu: im dalej jej krawędź jest od krawędzi okna, tym szersze pasmo rozpływania po tej stronie,
   * a cała scena pojawia się i znika razem z tym, ile jej widać. Działa tak samo przy przewijaniu w dół i w górę.
   * Na dotyku pasma są stałe: strona przewija się wtedy bez rysowania siatki od nowa w każdej klatce.
   */
  private mgla(dt: number) {
    const M = this.M;
    if (this.dotyk) {
      M.g = M.d = 0.17;
      M.a = 1;
      return;
    }
    /* pozycja sceny zmierzona w fazie czytaj tej klatki */
    const top = this.gora,
      vh = okno().h,
      gl = (q: number) => q * q * (3 - 2 * q),
      widac = (Math.min(this.dol, vh) - Math.max(top, 0)) / Math.min(this.wys || 1, vh),
      g = 0.17 + 0.3 * gl(clamp(top / (vh * 0.8))),
      d = 0.17 + 0.3 * gl(clamp((vh - this.dol) / (vh * 0.8))),
      a = this.reduced ? 1 : gl(clamp((widac - 0.04) / 0.5));
    const k = this.reduced || M.a < 0 ? 1 : 1 - Math.exp(-dt * 7);
    M.g += (g - M.g) * k;
    M.d += (d - M.d) * k;
    M.a = M.a < 0 ? a : M.a + (a - M.a) * k;
  }

  /* faza czytaj wspólnej klatki: pomiary na czystym układzie, zanim ktokolwiek coś zapisze */
  private czytaj() {
    const S = this.S,
      spocznie = this.ruszone && !S.hold && !this.D.on && !this.R.dotyk && Math.abs(S.vy) < 0.0015;
    /* dotyk: scena mierzona tylko po ruchu, aż napisy staną na miejscu (komputer potrzebuje jej co klatkę do mgły) */
    if (this.dotyk && !this.ruszone) return;
    const r = this.canvas.getBoundingClientRect();
    this.gora = r.top;
    this.dol = r.bottom;
    this.wys = r.height;
    /* siatka zwalnia w pionie i jej góra jest w oknie: dokąd dojechać, żeby napisy minęły pasek filtrów i punkt "i" */
    if (spocznie && this.gora > -2) {
      this.ruszone = false;
      this.cisza = this.spoczynek();
    }
  }

  /* rozdzielczość: do 2x, a gdy klatki zwalniają, schodzimy w dół, żeby zostało 60 fps; na dotyku tylko w ruchu,
     ostatnia klatka przed postojem zawsze ma pełną ostrość */
  private klatka = (n: number) => {
    this.raf = 0;
    const gl = this.gl,
      u = this.u;
    if (!this.widac || this.spi || this.zniszczona || !gl || !u || !this.atlas || gl.isContextLost()) return;
    const raw = this.last ? (n - this.last) / 1000 : 0.016,
      dt = Math.min(0.05, raw);
    this.last = n;
    if (raw > 0.021 && raw < 0.2 && this.cap > 1) {
      if (++this.wolne > 45) {
        this.cap = Math.max(this.dotyk ? 1.25 : 1, this.cap - 0.25);
        this.wolne = 0;
      }
    } else this.wolne = Math.max(0, this.wolne - 1);
    const S = this.S,
      P = this.P,
      hov = this.hov,
      hole = this.hole;
    const c = this.canvas,
      W = this.W,
      H = this.H,
      R = this.R,
      /* krok w klatkach 60 Hz: na ekranie 120 Hz siatka jedzie tak samo szybko */
      kl = dt * 60;
    /* czy następna klatka będzie inna niż ta */
    let zywa = !this.spokojna;
    if (S.hold) {
      S.vx = S.vy = 0;
    } else if (!this.D.on && !R.dotyk) {
      const tlum = (this.dotyk ? TLUM_PALCA : TLUM) ** kl;
      S.x += S.vx * kl;
      S.y += S.vy * kl;
      /* podpowiedź przejmuje dryf: siatka zwalnia, zanim palec jej dotknie */
      S.vx += ((this.spokojna || R.on ? 0 : DRYF) - S.vx) * (1 - tlum);
      S.vy *= tlum;
      if (this.spokojna) {
        if (Math.hypot(S.vx, S.vy) > 0.0003) zywa = true;
        else {
          S.vx = S.vy = 0;
          this.rzucona = false;
        }
      }
      /* inna wielkość okna: napisy stoją gdzie indziej, więc spoczynek liczy się od nowa */
      const wym = `${W}x${H}`;
      if (wym !== this.wymiar) {
        this.wymiar = wym;
        this.ruszone = true;
      }
      /* zwolniła, a góra sceny jest w oknie: dokąd dojechać, liczy faza czytaj następnej klatki */
      if (this.ruszone && Math.abs(S.vy) < 0.0015 && this.gora > -2) zywa = true;
      if (this.cisza !== null) {
        const d = this.cisza - S.y;
        S.y += d * (this.reduced ? 1 : 1 - Math.exp(-dt * 3));
        if (Math.abs(d) < 0.0004) this.cisza = null;
        zywa = true;
      }
    } else if (performance.now() - (R.dotyk ? R.t : this.D.t) > 50) {
      /* palec trzyma siatkę w miejscu: szkło prostuje się, a puszczone nie rusza samo */
      S.vx *= 0.8;
      S.vy *= 0.8;
    }
    const gladko = 1 - 0.8 ** kl;
    this.lx += (S.vx - this.lx) * gladko;
    this.ly += (S.vy - this.ly) * gladko;
    if (Math.hypot(this.lx, this.ly) > 1e-4) zywa = true;
    /* światło idzie za kursorem; bez kursora krąży powoli, nigdy nie staje. Na dotyku zostaje tam, gdzie był palec. */
    const t = this.spokojna ? 0 : n / 1000,
      tx = P.in ? P.tx : W * (0.32 + 0.16 * Math.sin(t * 0.21)),
      ty = P.in ? P.ty : H * (0.26 + 0.12 * Math.sin(t * 0.17 + 1.3));
    if (P.x < 0) {
      P.x = tx;
      P.y = ty;
    }
    const kk = this.reduced ? 1 : 1 - Math.exp(-dt * (P.in ? 7 : 1.6));
    P.x += (tx - P.x) * kk;
    P.y += (ty - P.y) * kk;
    if (Math.abs(tx - P.x) + Math.abs(ty - P.y) > 0.5) zywa = true;
    hov.a += (hov.to - hov.a) * (1 - Math.exp(-dt * 9));
    if (Math.abs(hov.to - hov.a) > 0.004) zywa = true;
    for (let i = 0; i < this.N; i++) {
      const z = this.tw[i];
      if (z) {
        const q = clamp((n - z.t0) / z.ms);
        this.vis[i] = z.a + (z.b - z.a) * io(q);
        if (q >= 1) this.tw[i] = null;
        else zywa = true;
      }
      this.vb[i] = (this.vis[i] * 255 + 0.5) | 0;
    }
    if (hole.tw) {
      const q = clamp((n - hole.tw.t0) / hole.tw.ms);
      hole.a = hole.tw.a + (hole.tw.b - hole.tw.a) * io(q);
      if (q >= 1) hole.tw = null;
      else zywa = true;
    }
    /* okno zmieniło szerokość na dłużej niż chwilę: atlas z napisami pod nową wielkość kafla */
    if (this.wgrane && this.wariant().klucz !== this.war) {
      zywa = true;
      if (!this.warOd) this.warOd = n;
      else if (n - this.warOd > 350) {
        this.warOd = 0;
        void this.wgraj(this.wgrane.kafle, this.wgrane.napis);
      }
    } else this.warOd = 0;
    gl.activeTexture(gl.TEXTURE1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 32, 1, gl.LUMINANCE, gl.UNSIGNED_BYTE, this.vb);
    gl.activeTexture(gl.TEXTURE0);
    const gest = devicePixelRatio || 1,
      d = Math.min(gest, this.dotyk && !zywa ? 2 : this.cap),
      w = Math.round(W * d),
      h = Math.round(H * d);
    if (w && h) {
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(u.res, w, h);
      gl.uniform2f(u.off, S.x, S.y);
      gl.uniform2f(u.vel, this.lx * 3, this.ly * 3);
      gl.uniform1f(u.cell, this.cell());
      gl.uniform1f(u.cnt, this.N);
      gl.uniform2f(u.ptr, P.x * d, P.y * d);
      gl.uniform3f(u.hole, hole.x, hole.y, hole.a);
      gl.uniform3f(u.hov, hov.x, hov.y, hov.a);
      this.mgla(dt);
      gl.uniform3f(u.mgla, this.M.g, this.M.d, this.M.a);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    /* postój: chwilowe przycięcie nie zabiera ostrości w ruchu na stałe, następny ruch próbuje o stopień wyżej */
    if (zywa) {
      this.raf = 1;
      wKlatce(this.zad);
    } else this.cap = Math.min(this.cap + 0.25, gest, 2);
  };
  zniszcz() {
    this.zniszczona = true;
    this.stop();
    this.obs?.disconnect();
    this.sprzataj.forEach((f) => f());
    this.sprzataj = [];
    if (this.atlas) this.gl?.deleteTexture(this.atlas.tex);
    this.atlas = this.zapas = null;
    /* bez loseContext(): ten sam canvas dostałby potem martwy kontekst (React w trybie strict montuje dwa razy) */
    this.gl = null;
  }
}
