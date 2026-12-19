import type { Kadr } from "@/lib/galeria";
import { clamp, czyMniejRuchu, mix, rampa, ss } from "@/lib/ruch";
import { obrazWTle } from "@/lib/obraz-w-tle";
import { Przechyl } from "./przechyl";
import type { Prostokat } from "./siatka-gl";

/*
 * Scena podglądu (port Viewer z rozpiski, grid.js): karty ujęć w 3D (coverflow) z rampą prędkości, głębia z mapy
 * z Blendera (paralaksa jak tapeta w iPhonie), kolory z płynnym przenikaniem. Bez WebGL: zwykłe zdjęcie z przenikaniem.
 * Paralaksa idzie za kursorem, palcem albo przechyłem telefonu; bez nich powoli krąży, żeby obraz nigdy nie zamarł.
 * Karuzela sama przechodzi do następnego ujęcia (co 3,8 s), czeka, gdy kursor jest nad zdjęciem, palec go trzyma
 * albo fokus stoi na miniaturach.
 * Płótno i kontekst WebGL żyją tylko między start() a zwolnij(): telefon ma ich mało, więc po zamknięciu oddajemy wszystko.
 * Powiększenie (szczypanie.ts) to dodatkowa skala i przesunięcie zdjęcia na pełnym ekranie, liczone w shaderze.
 */
const VS = "attribute vec2 p;uniform mat4 M;uniform vec2 sz;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=M*vec4(p*sz,0.,1.);}";
const FS = `
#ifdef GL_OES_standard_derivatives
#extension GL_OES_standard_derivatives : enable
#endif
precision highp float;
varying vec2 uv; uniform sampler2D tF, tD, tP, tB; uniform vec2 sz, par, roz; uniform vec4 kadr, brzeg; uniform float mixP, dim, zoom, rad, alfa, piv, ostro;
float rb(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float dep(vec2 q){ vec2 a = vec2(.009, .012), b = vec2(.018, .024); float s = texture2D(tD, q).r * 2.;
  s += texture2D(tD, q + vec2(a.x, 0.)).r + texture2D(tD, q - vec2(a.x, 0.)).r + texture2D(tD, q + vec2(0., a.y)).r + texture2D(tD, q - vec2(0., a.y)).r;
  s += texture2D(tD, q + b).r + texture2D(tD, q - b).r + texture2D(tD, q + vec2(b.x, -b.y)).r + texture2D(tD, q + vec2(-b.x, b.y)).r; return s / 10.; }
/* powiększone zdjęcie: Catmull-Rom zamiast zwykłego rozciągania, krawędzie oprawki zostają ostre */
vec3 ost(vec2 q){ vec2 p = q * roz, c = floor(p - .5) + .5, f = p - c;
  vec2 a = f * (-.5 + f * (1. - .5 * f)), b = 1. + f * f * (-2.5 + 1.5 * f), d = f * (.5 + f * (2. - 1.5 * f)), e = f * f * (-.5 + .5 * f), m = b + d;
  vec2 x = (c - 1.) / roz, y = (c + d / m) / roz, z = (c + 2.) / roz;
  vec4 s = vec4(texture2D(tF, y).rgb, 1.) * m.x * m.y;
  s += vec4(texture2D(tF, vec2(y.x, x.y)).rgb, 1.) * m.x * a.y + vec4(texture2D(tF, vec2(y.x, z.y)).rgb, 1.) * m.x * e.y;
  s += vec4(texture2D(tF, vec2(x.x, y.y)).rgb, 1.) * a.x * m.y + vec4(texture2D(tF, vec2(z.x, y.y)).rgb, 1.) * e.x * m.y;
  return clamp(s.rgb / s.a, 0., 1.); }
/* ściana i podłoga poza zdjęciem: bardzo rozmyta miniatura 16x12, wygładzona splajnem */
vec3 tlo(vec2 q){ vec2 s = vec2(16., 12.), p = q * s - .5, i = floor(p), f = p - i, g = 1. - f;
  vec2 a = g * g * g / 6., d = f * f * f / 6., b = (4. - 6. * f * f + 3. * f * f * f) / 6., c = 1. - a - b - d;
  vec2 k = a + b, l = c + d, x = (i - .5 + b / k) / s, y = (i + 1.5 + d / l) / s;
  return k.y * (k.x * texture2D(tB, x).rgb + l.x * texture2D(tB, vec2(y.x, x.y)).rgb) + l.y * (k.x * texture2D(tB, vec2(x.x, y.y)).rgb + l.x * texture2D(tB, y).rgb); }
void main(){
  vec2 u = .5 + (kadr.zw + uv * kadr.xy - .5) / zoom, q = u;
  if (par.x != 0. || par.y != 0.) for (int k = 0; k < 5; k++) q = u + par * (dep(q) - piv);
  vec2 w0 = q;
  q = clamp(q, .001, .999);
  vec3 c = mix(texture2D(tP, q).rgb, ostro > .5 ? ost(q) : texture2D(tF, q).rgb, mixP);
  if (brzeg.x + brzeg.y + brzeg.z + brzeg.w > 0.) {
    vec4 o = smoothstep(vec4(0.), max(brzeg, 1e-4), vec4(w0, 1. - w0));
    float szum = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5;
    /* im dalej od zdjęcia, tym szerzej rozlewa się kolor jego brzegu, więc nie robią się z niego smugi */
    vec2 b = clamp(u, .03, .97), dal = exp(-2.2 * abs(u - b));
    b = vec2(.5 + (b.x - .5) * dal.y, .5 + (b.y - .5) * dal.x);
    c = mix(tlo(b) + szum / 160., c, o.x * o.y * o.z * o.w);
  }
  c *= dim;
  float d = rb((uv - .5) * 2. * sz, sz, rad);
#ifdef GL_OES_standard_derivatives
  float w = max(fwidth(d), 1e-4);
#else
  float w = .004;
#endif
  float a = (rad > 0. ? clamp(.5 - d / w, 0., 1.) : 1.) * alfa; gl_FragColor = vec4(c * a, a);
}`;

const m4 = {
  mul(a: Float32Array, b: Float32Array) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++) {
        let s = 0;
        for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
        o[c * 4 + r] = s;
      }
    return o;
  },
  persp: (f: number, A: number, n: number, d: number) => new Float32Array([f / A, 0, 0, 0, 0, f, 0, 0, 0, 0, (d + n) / (n - d), -1, 0, 0, (2 * d * n) / (n - d), 0]),
  tr: (x: number, y: number, z: number) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]),
  ry: (a: number) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
  },
};

const PIV = 0.67,
  DWELL = 3800,
  R = 40;
const NAZWY = ["M", "sz", "tF", "tD", "tP", "tB", "par", "roz", "kadr", "brzeg", "mixP", "dim", "zoom", "rad", "alfa", "piv", "ostro"] as const;
type Uniformy = Record<(typeof NAZWY)[number], WebGLUniformLocation | null>;
/** t: zdjęcie na karcie graficznej, b: jego miniatura 16x12 (tło poza zdjęciem na pełnym ekranie), w/h: wymiary zdjęcia */
type Tekstura = {
  t: WebGLTexture | null;
  b?: WebGLTexture | null;
  ok: boolean;
  zly?: boolean;
  im?: HTMLImageElement | ImageBitmap;
  w?: number;
  h?: number;
  p: Promise<Tekstura>;
};

/* zdjęcie rozpakowane w osobnym wątku; texImage2D z <img> rozpakowywał je w klatce sceny (na telefonie 100-200 ms postoju
   zaraz po przylocie karty i przy każdym nowym ujęciu) */
async function bitmapa(src: string): Promise<ImageBitmap | null> {
  try {
    const r = await fetch(src);
    return r.ok ? await obrazWTle(await r.blob(), undefined, true) : null;
  } catch {
    return null;
  }
}

/** Zdjęcie w drodze między kartą a pełnym ekranem: r = okienko zdjęcia teraz, m = postęp, dol = miejsce na miniatury. */
export type Pelny = { r: Prostokat; karta: Prostokat; m: number; W: number; H: number; dol: number };
/** powiększenie na pełnym ekranie: punkt ekranu p rysuje się w p * k + (x, y) */
export type Zoom = { k: number; x: number; y: number };

/** gdzie na zdjęciu stoi oprawka (lewo, góra, prawo, dół 0..1): to musi być widać na każdym ekranie, także w pionie */
const OPRAWKA: Record<string, [number, number, number, number]> = {
  hero: [0.065, 0.15, 0.955, 0.85],
  przod: [0.095, 0.24, 0.905, 0.7],
  bok: [0.07, 0.3, 0.935, 0.8],
  /* zbliżenie: oprawka i tak wychodzi poza zdjęcie, więc wypełnia ekran także w pionie; widać zawias (środek kadru) */
  detal: [0.33, 0.22, 0.67, 0.78],
};

/** Prostokąt całego zdjęcia (4:3) na pełnym ekranie: wypełnia ekran, chyba że ucięłoby oprawkę; wtedy się zmniejsza. */
function naEkranie(kat: string, { W, H, dol }: Pelny): Prostokat {
  const [a, b, c, d] = OPRAWKA[kat] ?? OPRAWKA.hero,
    bok = Math.max(10, W * 0.022),
    gora = 20,
    wypelnia = Math.max(W, (H * 4) / 3),
    miesci = Math.min((W - 2 * bok) / (c - a), ((H - gora - dol) / (d - b)) * (4 / 3)),
    /* o włos za duże: niech wypełni, najniższy brzeg oprawki zajdzie najwyżej na rząd miniatur */
    w = wypelnia <= miesci * 1.12 && ((wypelnia * 3) / 4) * (d - b) <= H - 2 * gora ? wypelnia : Math.min(wypelnia, miesci),
    h = (w * 3) / 4,
    os = (caly: number, ile: number, srodek: number, cel: number) => (ile >= caly ? clamp(cel - srodek * ile, caly - ile, 0) : cel - srodek * ile);
  return { left: os(W, w, (a + c) / 2, W / 2), top: os(H, h, (b + d) / 2, (gora + H - dol) / 2), width: w, height: h };
}

const czekaj = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** prawdziwe przyciski na zdjęciu; przycisk powiększania leży na całym zdjęciu i nie zabiera scenie kursora ani palca */
const PRZYCISK = "button:not(.op-v-pow)";
const ES = "cubic-bezier(.16,1,.3,1)";

export type OpcjeSceny = {
  /** element, nad którym kursor zatrzymuje karuzelę i steruje głębią */
  fig: HTMLElement;
  /** zdjęcie pod sceną (pierwsze ujęcie albo kafel), zapas bez WebGL; płótno sceny staje zaraz za nim */
  img: HTMLImageElement;
  /** zmiana bieżącego ujęcia (miniatury) */
  onIndeks(k: number): void;
  /** postęp czekania na następne ujęcie 0..1 (pasek na bieżącej miniaturze) */
  onPostep(f: number): void;
  /** pierwsze ujęcie gotowe (klasa "gotowy") */
  onGotowa?(): void;
};

export class ScenaKart {
  private o: OpcjeSceny;
  private gl: WebGLRenderingContext | null | undefined = undefined;
  private G: { u: Uniformy; plaska: WebGLTexture | null; szara: WebGLTexture | null } | null = null;
  private TX = new Map<string, Tekstura>();
  private kadry: Kadr[] = [];
  private zapas = "";
  private raf = 0;
  private last = 0;
  private pos = 0;
  private anim: { a: number; b: number; t0: number; ms: number } | null = null;
  private czas = 0;
  private fade: { i: number; t: WebGLTexture | null; t0: number; ms: number } | null = null;
  private wl = false;
  private nad = false;
  private fokus = false;
  private dotyk: { id: number; x0: number; y0: number; t0: number; ox: number; oy: number; px: number; py: number } | null = null;
  private tilt = new Przechyl();
  private P3 = { x: 0, y: 0, mx: 0, my: 0, a: 0 };
  private tok = 0;
  private reduced = czyMniejRuchu();
  private sprzataj: (() => void)[] = [];
  private ostatniIdx = -1;
  private pelny: Pelny | null = null;
  /** zdjęcie leci: rysuje je przelot, klatka tylko liczy */
  private wLocie = false;
  private cv: HTMLCanvasElement | null = null;
  private utraty = 0;
  private stoi = false;
  private stoiOd = 0;
  /** duża gęstość płótna na czas powiększenia */
  private gesto = false;
  private podpis = "";
  zoom: Zoom = { k: 1, x: 0, y: 0 };
  /** przed każdą klatką (sprężyny powiększenia) */
  przedKlatka: ((dt: number) => void) | null = null;
  /** ktoś wybrał inne ujęcie */
  naZmiane: (() => void) | null = null;

  constructor(o: OpcjeSceny) {
    this.o = o;
    this.zdarzenia();
  }

  /* ---------- WebGL ---------- */
  private par() {
    const gl = this.gl;
    if (!gl) return;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  private initGL() {
    if (this.gl !== undefined) return this.G;
    const cv = document.createElement("canvas");
    cv.className = "op-v-gl";
    cv.setAttribute("aria-hidden", "true");
    this.cv?.remove();
    this.cv = cv;
    this.o.img.after(cv);
    /* brzegi kart wygładza shader; wygładzanie płótna kosztowałoby telefon cztery razy więcej pamięci */
    const gl = cv.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: !matchMedia("(pointer: coarse)").matches });
    this.gl = gl && !gl.isContextLost() ? gl : null;
    if (!this.gl) return (this.G = null);
    const g = this.gl;
    g.getExtension("OES_standard_derivatives");
    const p = g.createProgram();
    if (!p) return (this.G = null);
    for (const [typ, zrodlo] of [
      [g.VERTEX_SHADER, VS],
      [g.FRAGMENT_SHADER, FS],
    ] as const) {
      const h = g.createShader(typ);
      if (!h) return (this.G = null);
      g.shaderSource(h, zrodlo);
      g.compileShader(h);
      if (!g.getShaderParameter(h, g.COMPILE_STATUS)) {
        console.warn("[podglad] shader:", g.getShaderInfoLog(h));
        this.gl = null;
        return (this.G = null);
      }
      g.attachShader(p, h);
    }
    g.linkProgram(p);
    g.useProgram(p);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
    const l = g.getAttribLocation(p, "p");
    g.enableVertexAttribArray(l);
    g.vertexAttribPointer(l, 2, g.FLOAT, false, 0, 0);
    const u = Object.fromEntries(NAZWY.map((n) => [n, g.getUniformLocation(p, n)])) as Uniformy;
    g.uniform1i(u.tF, 0);
    g.uniform1i(u.tD, 1);
    g.uniform1i(u.tP, 2);
    g.uniform1i(u.tB, 3);
    g.uniform1f(u.piv, PIV);
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true);
    g.enable(g.BLEND);
    g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
    g.enable(g.DEPTH_TEST);
    g.depthFunc(g.LEQUAL);
    const plaska = (v: number[]) => {
      const t = g.createTexture();
      g.bindTexture(g.TEXTURE_2D, t);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([...v, 255]));
      this.par();
      return t;
    };
    cv.addEventListener("webglcontextlost", () => {
      if (cv !== this.cv) return;
      /* system zabrał kartę graficzną (telefon wraca z tła): zostaje zdjęcie, a scena wstaje na nowym płótnie */
      this.G = null;
      cv.classList.remove("pokaz");
      /* zdjęcia, których bitmapy już oddaliśmy, wczytają się jeszcze raz */
      this.TX.forEach((e, k) => {
        e.t = e.b = null;
        if (e.ok && !e.im) this.TX.delete(k);
      });
      if (this.wl && this.utraty++ < 3)
        setTimeout(() => {
          if (!this.wl || cv !== this.cv) return;
          this.gl = undefined;
          this.fade = null;
          this.initGL();
          if (this.pelny) this.ustawPelny(this.pelny, this.wLocie);
        }, 400);
    });
    return (this.G = { u, plaska: plaska([171, 171, 171]), szara: plaska([207, 205, 200]) });
  }

  /** tekstury: wczytane raz, do karty GPU trafiają dopiero przy pierwszym użyciu */
  private tx(s: string | null | undefined): Tekstura | null {
    if (!s) return null;
    const byla = this.TX.get(s);
    if (byla) return byla;
    const e = { t: null, ok: false } as unknown as Tekstura;
    const zwykly = () =>
      new Promise<Tekstura>((res) => {
        const im = new Image();
        im.decoding = "async";
        im.onload = () =>
          im
            .decode()
            .catch(() => undefined)
            .then(() => {
              e.im = im;
              e.w = im.naturalWidth;
              e.h = im.naturalHeight;
              e.ok = true;
              res(e);
            });
        im.onerror = () => {
          e.zly = true;
          res(e);
        };
        im.src = s;
      });
    e.p = bitmapa(s).then((b) => {
      /* scena zwolniona w międzyczasie: bitmapa nikomu się nie przyda */
      if (this.TX.get(s) !== e) {
        b?.close();
        return e;
      }
      if (!b) return zwykly();
      e.im = b;
      e.w = b.width;
      e.h = b.height;
      e.ok = true;
      return e;
    });
    this.TX.set(s, e);
    return e;
  }

  private tex(e: Tekstura | null, zMala = true): WebGLTexture | null {
    const gl = this.gl;
    if (!e || !e.ok || !this.G || !gl) return null;
    if (!e.t && e.im) {
      const im = e.im;
      e.t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, e.t);
      if (im instanceof HTMLImageElement) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
      else {
        /* ImageBitmap nie słucha UNPACK_FLIP_Y_WEBGL: przez płótno obraz odwraca się tak samo w każdej przeglądarce */
        const c = document.createElement("canvas");
        c.width = im.width;
        c.height = im.height;
        c.getContext("2d")?.drawImage(im, 0, 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c);
        c.width = c.height = 0;
        this.par();
        /* miniatura od razu, potem bitmapa do oddania: zdjęcie zostaje już tylko na karcie graficznej */
        if (zMala) this.mala(e);
        im.close();
        e.im = undefined;
      }
      this.par();
    }
    return e.t;
  }

  /** miniatura 16x12 tego samego zdjęcia: z niej powstaje rozmyte tło poza zdjęciem */
  private mala(e: Tekstura | null): WebGLTexture | null {
    const gl = this.gl;
    if (!e || !e.ok || !gl) return null;
    if (!e.b && e.im) {
      let z: CanvasImageSource = e.im;
      /* schodkami, bo od razu z 1200 na 16 przeglądarka gubi większość pikseli */
      for (const w of [256, 64, 16]) {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = w * 0.75;
        const x = c.getContext("2d");
        if (!x) return null;
        x.imageSmoothingQuality = "high";
        x.drawImage(z, 0, 0, c.width, c.height);
        z = c;
      }
      e.b = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, e.b);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, z as HTMLCanvasElement);
      this.par();
    }
    return e.b ?? null;
  }

  /** po zamknięciu oddajemy tekstury, zdjęcia, kontekst i płótno: inaczej po kilku oprawkach byłoby tego kilkaset MB */
  zwolnij() {
    const gl = this.gl,
      cv = this.cv;
    this.TX.forEach((e) => {
      if (gl && e.t) gl.deleteTexture(e.t);
      if (gl && e.b) gl.deleteTexture(e.b);
      if (e.im && !(e.im instanceof HTMLImageElement)) e.im.close();
    });
    this.TX.clear();
    this.kadry = [];
    this.cv = null;
    this.gl = undefined;
    this.G = null;
    this.utraty = 0;
    this.gesto = false;
    this.zoom = { k: 1, x: 0, y: 0 };
    if (!cv) return;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    cv.width = cv.height = 0;
    cv.remove();
  }

  /** scena gaśnie, pod nią zostaje zwykłe zdjęcie */
  schowaj() {
    this.cv?.classList.remove("pokaz");
  }

  /* ---------- powiększenie (szczypanie.ts) ---------- */
  ustawZoom(z: Zoom) {
    this.zoom = z;
    if (z.k > 1.12) this.gesto = true;
    else if (z.k === 1) this.gesto = false;
    /* bez WebGL powiększa się zwykłe zdjęcie */
    if (!this.G && this.pelny) this.ustawPelny(this.pelny, this.wLocie);
  }

  /** dokąd wolno przesunąć zdjęcie przy skali k: do brzegów ekranu, a w osi, w której jest mniejsze, stoi na środku */
  granice(k: number) {
    const p = this.pelny,
      W = p?.W ?? 1,
      H = p?.H ?? 1,
      t = p ? naEkranie(this.kadry[this.idx()]?.kat ?? "hero", p) : { left: 0, top: 0, width: 1, height: 1 },
      os = (od: number, ile: number, caly: number): [number, number] => {
        const s = ile * k;
        if (s >= caly) return [caly - (od + ile) * k, -od * k];
        const c = od + ile / 2,
          v = mix(c, caly / 2, clamp((s - ile) / Math.max(1, caly - ile))) - c * k;
        return [v, v];
      },
      [x0, x1] = os(t.left, t.width, W),
      [y0, y1] = os(t.top, t.height, H);
    return { x0, x1, y0, y1 };
  }

  /** palec robi teraz coś innego (arkusz, dwa palce): scena go puszcza i nie zmienia ujęcia */
  puscPalec() {
    this.dotyk = null;
  }

  /**
   * Powiększanie na cały ekran. Scena dostaje wtedy płótno wielkości okna (jeden raz, nie co klatkę) i rysuje w nim
   * okienko zdjęcia; null: z powrotem zwykłe płótno na kartę. ruch: leci, kolejne wywołanie przyjdzie w następnej klatce.
   */
  ustawPelny(p: Pelny | null, ruch = false) {
    const cv = this.cv,
      img = this.o.img;
    this.pelny = p;
    this.wLocie = ruch;
    if (!p) {
      this.zoom = { k: 1, x: 0, y: 0 };
      this.gesto = false;
      cv?.removeAttribute("style");
      img.removeAttribute("style");
      this.czas = Math.min(this.czas, 0);
    } else {
      if (cv) Object.assign(cv.style, { inset: "auto", left: `${-p.r.left}px`, top: `${-p.r.top}px`, width: `${p.W}px`, height: `${p.H}px` });
      /* zapas bez WebGL (i zanim scena wstanie): to samo ujęcie, tylko zwykłym zdjęciem */
      const z = this.zdjecie(this.idx(), p.r.width, p.r.height);
      Object.assign(img.style, { position: "absolute", left: `${z.left}px`, top: `${z.top}px`, width: `${z.width}px`, height: `${z.height}px`, maxWidth: "none" });
      /* w pionie nad i pod zdjęciem zostaje miejsce: brzegi rozpływają się w tle, jak w scenie */
      if (!this.G) {
        const g = clamp(z.top / z.height, 0, 0.17) * 100,
          d = clamp((p.r.height - z.top - z.height) / z.height, 0, 0.17) * 100;
        img.style.maskImage = `linear-gradient(transparent, #000 ${g.toFixed(1)}%, #000 ${(100 - d).toFixed(1)}%, transparent)`;
      }
    }
    if (this.G && this.wl) this.rysuj();
  }

  /** całe zdjęcie względem okienka (w x h): na karcie wypełnia je, na pełnym ekranie stoi tak, żeby było widać oprawkę */
  private zdjecie(i: number, w: number, h: number): Prostokat {
    const p = this.pelny;
    if (p) {
      const t = naEkranie(this.kadry[i]?.kat ?? "hero", p),
        k = p.karta,
        kw = Math.max(k.width, (k.height * 4) / 3),
        kh = (kw * 3) / 4,
        q = this.zoom;
      return {
        left: mix(k.left + (k.width - kw) / 2, t.left * q.k + q.x, p.m) - p.r.left,
        top: mix(k.top + (k.height - kh) / 2, t.top * q.k + q.y, p.m) - p.r.top,
        width: mix(kw, t.width * q.k, p.m),
        height: mix(kh, t.height * q.k, p.m),
      };
    }
    const c = Math.max(w, (h * 4) / 3);
    return { left: (w - c) / 2, top: (h - (c * 3) / 4) / 2, width: c, height: (c * 3) / 4 };
  }

  private ile = () => this.kadry.length;
  idx(): number {
    const N = this.ile() || 1;
    return (((Math.round(this.anim ? this.anim.b : this.pos) % N) + N) % N) | 0;
  }

  /** miejsce karty: s = 0 wypełnia kadr, |s| = 1 stoi z boku, obrócona do środka */
  private slot(s: number, sx: number) {
    const t = Math.min(Math.abs(s), 1.6),
      g = Math.sign(s),
      e = Math.min(t, 1),
      z = Math.max(0, t - 1);
    return { x: g * (e * 1.3 + z * 0.45) * sx, z: -(e * 1.9 + z * 0.5), r: -g * Math.pow(e, 0.8), dim: 1 - 0.5 * e, alfa: clamp((1.6 - t) / 0.35) };
  }

  private rysuj() {
    const gl = this.gl,
      G = this.G,
      cv = this.cv;
    if (!gl || !G || !cv) return;
    const p = this.pelny,
      cw = p ? p.W : cv.clientWidth,
      ch = p ? p.H : cv.clientHeight,
      /* zdjęcie ma 1200 px: na dużym ekranie gęstsze płótno niczego nie wyostrzy, a kosztuje. Powiększone: cała gęstość
         ekranu, bo głębia jest wtedy wyłączona i rysowanie tanieje */
      d = Math.min(devicePixelRatio || 1, p && this.gesto ? 3 : 2, p ? Math.max(1, Math.sqrt((this.gesto ? 3.4e6 : 3.8e6) / (cw * ch))) : 2),
      w = Math.round(cw * d),
      h = Math.round(ch * d);
    if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    /* okienko zdjęcia: całe płótno albo (w drodze na pełny ekran) jego część */
    const ow = p ? p.r.width : cw,
      oh = p ? p.r.height : ch;
    if (p) gl.viewport(Math.round(p.r.left * d), h - Math.round((p.r.top + oh) * d), Math.round(ow * d), Math.round(oh * d));
    else gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const A = ow / oh,
      D = 3.2,
      Pm = m4.persp(D, A, 0.1, 40),
      sx = A,
      N = this.ile(),
      u = G.u,
      P3 = this.P3;
    gl.uniform2f(u.sz, A, 1);
    const gl3d = this.glebia();
    gl.uniform2f(u.par, P3.x * 0.026 * P3.a * gl3d, -P3.y * 0.026 * P3.a * gl3d);
    gl.uniform1f(u.zoom, 1 + 0.04 * P3.a);
    const L: [number, number][] = [];
    for (let i = 0; i < N; i++) {
      const s = N > 1 ? ((((i - this.pos) % N) + N + N / 2) % N) - N / 2 : 0;
      if (Math.abs(s) < 1.6) L.push([i, s]);
    }
    L.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    const fb = this.tex(this.tx(this.zapas)) || G.szara,
      now = performance.now();
    for (const [i, s] of L) {
      const c = this.slot(s, sx),
        e = this.tx(this.kadry[i].src),
        f = this.tex(e),
        z = this.zdjecie(i, ow, oh),
        /* wolne miejsce obok zdjęcia (lewo, dół, prawo, góra) jako część jego boku: tyle zajmuje miękkie wtopienie w tło */
        luz = [z.left / z.width, (oh - z.top - z.height) / z.height, (ow - z.left - z.width) / z.width, z.top / z.height].map((x) => (p && f ? clamp(x, 0, 0.17) : 0)),
        wtopione = luz.some((x) => x > 0.0005);
      gl.uniform4f(u.kadr, ow / z.width, oh / z.height, -z.left / z.width, 1 - (oh - z.top) / z.height);
      if (wtopione) {
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, this.mala(e) || G.szara);
      }
      gl.uniform4f(u.brzeg, ...((wtopione ? luz : [0, 0, 0, 0]) as [number, number, number, number]));
      const px = e?.w ?? 1200;
      gl.uniform1f(u.ostro, p && f && z.width * d > px * 1.08 ? 1 : 0);
      gl.uniform2f(u.roz, px, e?.h ?? 900);
      /* na pełnym ekranie narożniki wracają dopiero, gdy ujęcie odjeżdża na bok */
      gl.uniform1f(u.rad, (p ? R * Math.max(1 - p.m, Math.min(1, Math.abs(s) * 5)) : R) / (oh / 2));
      gl.uniformMatrix4fv(u.M, false, m4.mul(Pm, m4.mul(m4.tr(c.x, 0, c.z - D), m4.ry(c.r))));
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, f || fb);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, (f && this.tex(this.tx(this.kadry[i].glebia), false)) || G.plaska);
      let mp = 1;
      gl.activeTexture(gl.TEXTURE2);
      if (this.fade && this.fade.i === i) {
        const q = clamp((now - this.fade.t0) / this.fade.ms);
        mp = 1 - (1 - q) ** 3;
        gl.bindTexture(gl.TEXTURE_2D, this.fade.t || f || fb);
        if (q >= 1) this.fade = null;
      } else gl.bindTexture(gl.TEXTURE_2D, f || fb);
      gl.uniform1f(u.mixP, mp);
      gl.uniform1f(u.dim, c.dim);
      gl.uniform1f(u.alfa, c.alfa);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.activeTexture(gl.TEXTURE0);
  }

  /** ile głębi: przy powiększeniu łagodnie się wyłącza, bo przesunięcia byłyby za duże, a obraz ma stać pod palcami */
  private glebia() {
    return this.pelny ? (1 - ss(1.2, 2, this.zoom.k)) / Math.max(1, this.zoom.k) : 1;
  }

  /** powiększone i nieruchome zdjęcie nie musi się rysować w każdej klatce */
  private bezZmian() {
    const z = this.zoom;
    if (!this.pelny || this.anim || this.fade || this.glebia() > 0) {
      this.podpis = "";
      return false;
    }
    const e = this.TX.get(this.kadry[this.idx()]?.src ?? ""),
      p = [z.k, z.x, z.y, this.pos, this.pelny.m, this.pelny.W, this.pelny.H, devicePixelRatio, !!e?.ok].join();
    if (p === this.podpis) return true;
    this.podpis = p;
    return false;
  }

  private klatka = (t: number) => {
    this.raf = 0;
    if (!this.wl) return;
    const raw = this.last ? t - this.last : 16,
      dt = Math.min(0.05, raw / 1000);
    this.last = t;
    const P3 = this.P3;
    let tx = 0,
      ty = 0,
      szybko = true;
    if (this.dotyk) {
      tx = this.dotyk.px;
      ty = this.dotyk.py;
    } else if (this.nad) {
      tx = P3.mx;
      ty = P3.my;
    } else if (this.tilt.jest) {
      tx = this.tilt.x;
      ty = this.tilt.y;
    } else {
      szybko = false;
      if (!this.reduced) {
        tx = Math.sin(t / 2600) * 0.34;
        ty = Math.sin(t / 3700 + 1.1) * 0.22;
      }
    }
    /* czujnik jest już wygładzony u siebie, więc zdjęcie idzie za telefonem szybciej niż za kursorem */
    const kk = 1 - Math.exp(-dt * (szybko ? (this.tilt.jest && !this.dotyk ? 11 : 6) : 1.4));
    P3.x += (tx - P3.x) * kk;
    P3.y += (ty - P3.y) * kk;
    P3.a += ((this.reduced || !this.G ? 0 : 1) - P3.a) * (1 - Math.exp(-dt * 2.5));
    if (this.anim) {
      const q = clamp((t - this.anim.t0) / this.anim.ms);
      this.pos = this.anim.a + (this.anim.b - this.anim.a) * rampa(q);
      if (q >= 1) {
        this.pos = this.anim.b;
        this.anim = null;
        this.czas = 0;
      }
    } else if (this.ile() > 1 && !this.reduced && !this.pelny && !this.nad && !this.dotyk && !this.fokus && !document.hidden) {
      this.czas += Math.min(250, raw);
      if (this.czas >= DWELL) this.idz(this.idx() + 1, true);
    }
    /* pierwsze ujęcie przyszło po czasie (wolne łącze): scena pokazuje się, gdy tylko ma co pokazać */
    const cv = this.cv;
    if (this.G && cv && !cv.classList.contains("pokaz")) {
      const q = this.kadry[this.idx()] && this.TX.get(this.kadry[this.idx()].src);
      if (q && q.ok) cv.classList.add("pokaz");
    }
    this.o.onPostep(this.anim ? 0 : clamp(this.czas / DWELL));
    this.przedKlatka?.(dt);
    if (this.G && !this.wLocie && !this.bezZmian()) this.rysuj();
    this.raf = requestAnimationFrame(this.klatka);
  };

  /** następne ujęcie: obrót kart z rampą prędkości; bez WebGL zwykłe przenikanie */
  idz(k: number, auto = false) {
    const N = this.ile();
    if (N < 2) return;
    k = ((k % N) + N) % N;
    const baza = this.anim ? this.anim.b : Math.round(this.pos),
      c = ((baza % N) + N) % N;
    let d = k - c;
    if (d > N / 2) d -= N;
    if (d < -N / 2) d += N;
    if (!d) return;
    this.naZmiane?.();
    this.czas = 0;
    this.oznacz(k);
    if (this.reduced || !this.G) {
      this.pos = baza + d;
      this.anim = null;
      if (!this.G) {
        this.o.img.src = this.kadry[k].src;
        if (this.pelny) this.ustawPelny(this.pelny, this.wLocie);
        if (!this.reduced) this.o.img.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 420, easing: ES });
      }
      return;
    }
    this.anim = { a: this.pos, b: baza + d, t0: performance.now(), ms: auto ? 1750 : 1150 };
  }

  private oznacz(k: number) {
    if (k === this.ostatniIdx) return;
    this.ostatniIdx = k;
    this.o.onIndeks(k);
  }

  /** Zdjęcia ujęć wczytują się i rozpakowują w tle, zanim scena ruszy (karta jeszcze leci z kafla). */
  przygotuj(kadry: Kadr[]) {
    for (const k of kadry) {
      this.tx(k.src);
      this.tx(k.glebia);
    }
  }

  /** Zaczyna scenę dla ujęć (pierwszy kolor albo wybrany). zapas = zdjęcie kafla, od = numer pierwszego ujęcia. */
  async start(kadry: Kadr[], zapas: string, od = 0): Promise<void> {
    const my = ++this.tok;
    this.kadry = kadry;
    this.zapas = zapas;
    this.pos = od;
    this.anim = null;
    this.fade = null;
    this.czas = -500;
    this.ostatniIdx = -1;
    this.oznacz(od);
    this.initGL();
    let e: Tekstura | null;
    /* kolor zmieniony w trakcie ładowania: czekamy na nowe pierwsze ujęcie */
    do {
      this.kadry.forEach((k) => {
        this.tx(k.src);
        this.tx(k.glebia);
      });
      const k0 = this.kadry[od] ?? this.kadry[0];
      e = this.tx(k0.src);
      await Promise.race([Promise.all([e?.p, k0.glebia ? this.tx(k0.glebia)?.p : undefined]), czekaj(1800)]);
      if (my !== this.tok) return;
    } while (e !== this.tx((this.kadry[od] ?? this.kadry[0]).src));
    this.wl = true;
    this.last = 0;
    this.P3.a = 0;
    this.nad = this.o.fig.matches(":hover");
    if (this.G && e?.ok) {
      this.rysuj();
      this.cv?.classList.add("pokaz");
    } else if (!this.G && e?.ok && !e.zly) this.o.img.src = (this.kadry[od] ?? this.kadry[0]).src;
    this.o.onGotowa?.();
    if (this.stoi) return;
    if (!this.raf) this.raf = requestAnimationFrame(this.klatka);
    this.tilt.wlacz();
  }

  stop() {
    this.wl = false;
    this.tok++;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.anim = null;
    this.fade = null;
    this.dotyk = null;
    this.stoi = false;
    this.tilt.wylacz();
  }

  /** wstrzymaj pętlę i czujnik bez zapominania ujęć (zdjęcie poza ekranem albo karta jedzie za palcem) */
  wstrzymaj(on: boolean) {
    const n = performance.now();
    if (on && !this.stoi) this.stoiOd = n;
    else if (!on && this.stoi) {
      /* obrót kart i przenikanie koloru ruszają z miejsca, w którym stanęły */
      for (const a of [this.anim, this.fade]) if (a) a.t0 += n - this.stoiOd;
    }
    this.stoi = on;
    if (on) {
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.tilt.wylacz();
    } else if (this.wl && !this.raf) {
      this.last = 0;
      this.raf = requestAnimationFrame(this.klatka);
      this.tilt.wlacz();
    }
  }

  /** kolor: nowe ujęcia, ta sama pozycja karuzeli, zdjęcie przenika się w miejscu */
  async kolor(kadry: Kadr[]): Promise<void> {
    const stare = this.kadry,
      i = this.idx();
    this.kadry = kadry;
    /* scena jeszcze się ładuje: start() sam weźmie nowe ujęcia */
    if (!this.wl) return;
    const my = ++this.tok,
      j = Math.min(i, this.ile() - 1),
      e = this.tx(kadry[j].src);
    kadry.forEach((k) => {
      this.tx(k.src);
      this.tx(k.glebia);
    });
    await Promise.race([Promise.all([e?.p, kadry[j].glebia ? this.tx(kadry[j].glebia)?.p : undefined]), czekaj(2200)]);
    if (my !== this.tok) return;
    if (this.ile() !== stare.length) {
      this.anim = null;
      this.pos = j;
      this.ostatniIdx = -1;
      this.oznacz(j);
    }
    if (this.G) this.fade = { i: j, t: stare[i] ? this.tex(this.tx(stare[i].src)) : null, t0: performance.now(), ms: this.reduced ? 180 : 900 };
    else {
      this.o.img.src = kadry[j].src;
      if (!this.reduced) this.o.img.animate([{ opacity: 0.3 }, { opacity: 1 }], { duration: 520, easing: ES });
    }
    this.czas = Math.min(this.czas, 0);
  }

  ustawFokus(on: boolean) {
    this.fokus = on;
  }

  /* ---------- kursor, palec, przechył ---------- */
  private zdarzenia() {
    const fig = this.o.fig;
    const dodaj = <K extends keyof HTMLElementEventMap>(typ: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      fig.addEventListener(typ, fn);
      this.sprzataj.push(() => fig.removeEventListener(typ, fn));
    };
    dodaj("pointerenter", (e) => {
      if (e.pointerType !== "touch") this.nad = true;
    });
    dodaj("pointerleave", (e) => {
      if (e.pointerType !== "touch") this.nad = false;
    });
    dodaj("pointermove", (e) => {
      const r = fig.getBoundingClientRect();
      if (e.pointerType !== "touch") {
        this.nad = true;
        const naX = e.target instanceof Element && !!e.target.closest(PRZYCISK);
        this.P3.mx = naX ? 0 : clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
        this.P3.my = naX ? 0 : clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
        return;
      }
      const d = this.dotyk;
      if (d && e.pointerId === d.id) {
        d.px = clamp(d.ox - (e.clientX - d.x0) / (r.width * 0.4), -1, 1);
        d.py = clamp(d.oy - (e.clientY - d.y0) / (r.height * 0.4), -1, 1);
      }
    });
    dodaj("pointerdown", (e) => {
      /* powiększone zdjęcie prowadzi szczypanie.ts */
      if (e.pointerType !== "touch" || !e.isPrimary || this.zoom.k > 1.01 || (e.target instanceof Element && e.target.closest(PRZYCISK))) return;
      this.dotyk = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), ox: this.P3.x, oy: this.P3.y, px: this.P3.x, py: this.P3.y };
    });
    const pusc = (e: PointerEvent) => {
      const d = this.dotyk;
      if (!d || e.pointerId !== d.id) return;
      const dx = e.clientX - d.x0,
        dy = e.clientY - d.y0,
        ms = performance.now() - d.t0;
      this.dotyk = null;
      this.czas = -1800;
      /* szybkie machnięcie wystarczy krótkie (na pełnym ekranie palec ma dłuższą drogę, więc i więcej czasu), wolne musi być wyraźnie dłuższe */
      const machnal = ms < (this.pelny ? 900 : 450) || Math.abs(dx) > fig.clientWidth * 0.25;
      if (e.type === "pointerup" && machnal && Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.4) this.idz(this.idx() + (dx < 0 ? 1 : -1));
    };
    dodaj("pointerup", pusc);
    dodaj("pointercancel", pusc);
  }

  zniszcz() {
    this.stop();
    this.zwolnij();
    this.sprzataj.forEach((f) => f());
    this.sprzataj = [];
  }
}
