/*
 * Tkanina zdjęcia "Bądź na bieżąco": siatka punktów Verleta z więzami (sąsiedzi, przekątne, co drugi punkt jako sztywność
 * zgięcia). Każdy punkt wisi na sprężynie do swojego miejsca (kotwicy): środek trzyma się mocniej, brzegi luźniej, więc to
 * brzegi łapią wiatr i się zawijają, a zdjęcie nie odjeżdża ze swojego miejsca. Jednostki: piksele CSS płótna, oś y w dół,
 * oś z w stronę widza. Krok stały 1/120 s. Czysta matematyka, bez DOM, bez alokacji w kroku.
 */
export const KROK = 1 / 120;

const K0 = 150; // sprężyna kotwicy (1/s²): ok. 2 drgania na sekundę
const TLUMIENIE = 4.4; // 1/s: wytłumiony "oddech" po zatrzymaniu

export type Sily = {
  /** wiatr od przewijania, -1..1 (dodatni: strona jedzie w górę, czyli przewijanie w dół) */
  wiatr: number;
  /** czas fal (s) */
  t: number;
  /** wgniecenie pod kursorem albo palcem: miejsce w px płótna i siła 0..1 */
  kx: number;
  ky: number;
  ks: number;
  /** fala oderwania przy otwieraniu: siła 0..1, źródło fali (px płótna), czas od początku fali (s) */
  zryw: number;
  zx: number;
  zy: number;
  zt: number;
  /** podniesienie całej tkaniny w stronę widza (lot), w ułamkach wysokości */
  lot: number;
  /** uniesienie pod kursorem (0..ok. 1,3): ta sama siła na każdy punkt, więc luźniejsze brzegi idą wyżej niż środek */
  unies: number;
  /** mnożnik sprężyn kotwic (w locie mocniej, żeby tkanina nadążała za kształtem) */
  sztywnosc: number;
};

export function noweSily(): Sily {
  return { wiatr: 0, t: 0, kx: 0, ky: 0, ks: 0, zryw: 0, zx: 0, zy: 0, zt: 0, lot: 0, unies: 0, sztywnosc: 1 };
}

export class Tkanina {
  readonly nx: number;
  readonly ny: number;
  readonly n: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly px: Float32Array;
  readonly py: Float32Array;
  readonly pz: Float32Array;
  /** kotwice (miejsce punktu na ścianie) */
  readonly ax: Float32Array;
  readonly ay: Float32Array;
  /** współrzędne materiału 0..1 */
  readonly u: Float32Array;
  readonly v: Float32Array;
  /** mnożnik sprężyny kotwicy: środek mocniej, brzegi luźniej */
  readonly kot: Float32Array;
  /** odwrotność masy: 0 = punkt trzymany palcem albo myszą */
  readonly w: Float32Array;
  private readonly pary: Uint16Array;
  private readonly dl: Float32Array;
  private readonly sz: Float32Array;
  iteracje: number;
  szer = 1;
  wys = 1;
  cx = 0;
  cy = 0;
  trzymany = -1;
  tx = 0;
  ty = 0;
  tz = 0;
  /** po kroku: największy kwadrat prędkości (px na krok) i wychylenia z kotwicy, średnie podniesienie */
  maxV2 = 0;
  maxD2 = 0;
  srZ = 0;

  constructor(nx: number, ny: number, iteracje: number) {
    this.nx = nx;
    this.ny = ny;
    this.n = nx * ny;
    this.iteracje = iteracje;
    const f = () => new Float32Array(this.n);
    this.x = f();
    this.y = f();
    this.z = f();
    this.px = f();
    this.py = f();
    this.pz = f();
    this.ax = f();
    this.ay = f();
    this.u = f();
    this.v = f();
    this.kot = f();
    this.w = f().fill(1);
    const pary: number[] = [],
      sz: number[] = [];
    const dodaj = (a: number, b: number, s: number) => {
      pary.push(a, b);
      sz.push(s);
    };
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i,
          u = i / (nx - 1),
          v = j / (ny - 1);
        this.u[k] = u;
        this.v[k] = v;
        /* odległość od środka w normie "kwadratowej": brzegi i rogi są wolniejsze */
        const e = Math.max(Math.abs(2 * u - 1), Math.abs(2 * v - 1));
        this.kot[k] = 1.7 - 1.25 * e * e;
        if (i + 1 < nx) dodaj(k, k + 1, 1);
        if (j + 1 < ny) dodaj(k, k + nx, 1);
        if (i + 1 < nx && j + 1 < ny) {
          dodaj(k, k + nx + 1, 0.7);
          dodaj(k + 1, k + nx, 0.7);
        }
        if (i + 2 < nx) dodaj(k, k + 2, 0.32);
        if (j + 2 < ny) dodaj(k, k + 2 * nx, 0.32);
      }
    this.pary = new Uint16Array(pary);
    this.sz = new Float32Array(sz);
    this.dl = new Float32Array(sz.length);
  }

  /** Kotwice na prostokącie (środek cx, cy, rozmiar w x h). odNowa: tkanina od razu leży płasko na miejscu. */
  uloz(cx: number, cy: number, w: number, h: number, odNowa = false) {
    this.cx = cx;
    this.cy = cy;
    this.szer = w;
    this.wys = h;
    const { ax, ay, u, v } = this;
    for (let k = 0; k < this.n; k++) {
      ax[k] = cx + (u[k] - 0.5) * w;
      ay[k] = cy + (v[k] - 0.5) * h;
    }
    /* sqrt zamiast Math.hypot: w locie to ok. 1500 par w każdej klatce, a hypot (dowolna liczba argumentów) jest
       kilka razy wolniejszy, zwłaszcza w pierwszych, jeszcze nieoptymalizowanych klatkach */
    const p = this.pary,
      dl = this.dl;
    for (let c = 0; c < dl.length; c++) {
      const a = p[2 * c],
        b = p[2 * c + 1],
        dx = ax[b] - ax[a],
        dy = ay[b] - ay[a];
      dl[c] = Math.sqrt(dx * dx + dy * dy);
    }
    if (odNowa) this.zeruj();
  }

  /** Tkanina płasko na kotwicach, bez ruchu. */
  zeruj() {
    this.x.set(this.ax);
    this.px.set(this.ax);
    this.y.set(this.ay);
    this.py.set(this.ay);
    this.z.fill(0);
    this.pz.fill(0);
    this.maxV2 = this.maxD2 = this.srZ = 0;
  }

  /** Całość w inne miejsce płótna (płótno zmieniło położenie na ekranie), bez zmiany ruchu. */
  przesun(dx: number, dy: number) {
    for (let k = 0; k < this.n; k++) {
      this.x[k] += dx;
      this.px[k] += dx;
      this.ax[k] += dx;
      this.y[k] += dy;
      this.py[k] += dy;
      this.ay[k] += dy;
    }
    this.cx += dx;
    this.cy += dy;
    this.tx += dx;
    this.ty += dy;
  }

  /** Najbliższy punkt pod wskaźnikiem (sx, sy) z perspektywą: środek rzutu (cx, cy), ogniskowa f. */
  najblizszy(sx: number, sy: number, cx: number, cy: number, f: number): number {
    let naj = 0,
      d = Infinity;
    for (let k = 0; k < this.n; k++) {
      const s = f / Math.max(f - this.z[k], f * 0.2),
        qx = cx + (this.x[k] - cx) * s - sx,
        qy = cy + (this.y[k] - cy) * s - sy,
        q = qx * qx + qy * qy;
      if (q < d) {
        d = q;
        naj = k;
      }
    }
    return naj;
  }

  zlap(k: number) {
    if (this.trzymany >= 0) this.w[this.trzymany] = 1;
    this.trzymany = k;
    this.w[k] = 0;
    this.tx = this.x[k];
    this.ty = this.y[k];
    this.tz = this.z[k];
  }

  pusc() {
    if (this.trzymany >= 0) this.w[this.trzymany] = 1;
    this.trzymany = -1;
  }

  /** Pchnięcie w głąb (stuknięcie): punkty wokół (x, y) dostają prędkość, z której idzie fala. */
  pchnij(x: number, y: number, sila: number) {
    const r = 0.16 * this.wys;
    for (let k = 0; k < this.n; k++) {
      const dx = this.ax[k] - x,
        dy = this.ay[k] - y;
      this.pz[k] = this.z[k] + sila * this.wys * Math.exp(-(dx * dx + dy * dy) / (r * r));
    }
  }

  krok(s: Sily) {
    const { n, x, y, z, px, py, pz, ax, ay, u, v, kot, w } = this;
    const h2 = KROK * KROK,
      tl = 1 - TLUMIENIE * KROK,
      S = this.wys,
      aw = Math.abs(s.wiatr),
      zn = s.wiatr < 0 ? -1 : 1,
      K = K0 * s.sztywnosc,
      F = K0 * S,
      rk = 0.18 * S,
      rk2 = 1 / (rk * rk),
      un = s.unies * F * 0.0105;
    for (let k = 0; k < n; k++) {
      if (!w[k]) continue;
      const kk = K * kot[k];
      const fx = -kk * (x[k] - ax[k]);
      let fy = -kk * (y[k] - ay[k]),
        fz = -kk * 1.15 * z[k];
      if (aw > 1e-4) {
        /* tr: współrzędna "z prądem" (dolny brzeg przy przewijaniu w dół); fale płyną z prądem, brzegi i tył się podnoszą */
        const tr = zn > 0 ? v[k] : 1 - v[k],
          e = Math.max(Math.abs(2 * u[k] - 1), Math.abs(2 * v[k] - 1)),
          fala = Math.sin(6.2832 * (1.25 * tr - 1.15 * s.t) + 2.4 * u[k] + 0.8 * Math.sin(3.3 * v[k] + 1.7 * s.t));
        fy += zn * aw * F * 0.02 * (0.3 + 0.7 * tr);
        fz += aw * F * (0.06 * tr * tr + 0.055 * e * e * e + 0.042 * fala * (0.3 + 0.7 * Math.max(tr, e)));
      }
      if (s.ks > 0) {
        /* dołek ok. 2x głębszy niż w pierwszej wersji (na środku ok. 4% wysokości), przy luźnych brzegach tylko trochę głębszy */
        const dx = ax[k] - s.kx,
          dy = ay[k] - s.ky;
        fz -= s.ks * F * 0.085 * (0.5 + 0.294 * kot[k]) * Math.exp(-(dx * dx + dy * dy) * rk2);
      }
      fz += un;
      if (s.zryw > 0) {
        const dx = ax[k] - s.zx,
          dy = ay[k] - s.zy,
          d = Math.sqrt(dx * dx + dy * dy) / S;
        fz += s.zryw * F * 0.1 * Math.sin(6.2832 * (d * 1.15 - s.zt * 2.1)) * Math.exp(-d * 0.7);
      }
      if (s.lot) fz += s.lot * kk * S;
      const vx = (x[k] - px[k]) * tl,
        vy = (y[k] - py[k]) * tl,
        vz = (z[k] - pz[k]) * tl;
      px[k] = x[k];
      py[k] = y[k];
      pz[k] = z[k];
      x[k] += vx + fx * h2;
      y[k] += vy + fy * h2;
      z[k] += vz + fz * h2;
    }
    const t = this.trzymany;
    if (t >= 0) {
      px[t] = x[t];
      py[t] = y[t];
      pz[t] = z[t];
      x[t] = this.tx;
      y[t] = this.ty;
      z[t] = this.tz;
    }
    const p = this.pary,
      dl = this.dl,
      sz = this.sz,
      m = dl.length;
    for (let it = 0; it < this.iteracje; it++)
      for (let c = 0; c < m; c++) {
        const a = p[2 * c],
          b = p[2 * c + 1],
          wa = w[a],
          wb = w[b],
          ws = wa + wb;
        if (!ws) continue;
        const dx = x[b] - x[a],
          dy = y[b] - y[a],
          dz = z[b] - z[a],
          d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < 1e-6) continue;
        const r = ((d - dl[c]) / d) * (sz[c] / ws);
        x[a] += dx * r * wa;
        y[a] += dy * r * wa;
        z[a] += dz * r * wa;
        x[b] -= dx * r * wb;
        y[b] -= dy * r * wb;
        z[b] -= dz * r * wb;
      }
    let mv = 0,
      md = 0,
      sr = 0;
    for (let k = 0; k < n; k++) {
      const qx = x[k] - px[k],
        qy = y[k] - py[k],
        qz = z[k] - pz[k],
        q = qx * qx + qy * qy + qz * qz,
        ex = x[k] - ax[k],
        ey = y[k] - ay[k],
        e = ex * ex + ey * ey + z[k] * z[k];
      if (q > mv) mv = q;
      if (e > md) md = e;
      if (z[k] > 0) sr += z[k];
    }
    this.maxV2 = mv;
    this.maxD2 = md;
    this.srZ = sr / n;
  }

  /**
   * Pozycje do tekstury (nx + 2) x (ny + 2) RGBA: z obwódką punktów przedłużonych na zewnątrz, żeby gładka krzywa w shaderze
   * miała przy brzegu sąsiadów i nie spłaszczała się na końcach.
   */
  doTekstury(out: Float32Array) {
    const { nx, ny, x, y, z } = this,
      W = nx + 2;
    for (let J = 0; J < ny + 2; J++)
      for (let I = 0; I < W; I++) {
        const i = I - 1,
          j = J - 1,
          ci = i < 0 ? 0 : i >= nx ? nx - 1 : i,
          cj = j < 0 ? 0 : j >= ny ? ny - 1 : j,
          a = cj * nx + ci,
          o = (J * W + I) * 4;
        if (ci !== i || cj !== j) {
          const b = (cj - (j - cj)) * nx + (ci - (i - ci));
          out[o] = 2 * x[a] - x[b];
          out[o + 1] = 2 * y[a] - y[b];
          out[o + 2] = 2 * z[a] - z[b];
        } else {
          out[o] = x[a];
          out[o + 1] = y[a];
          out[o + 2] = z[a];
        }
      }
  }
}
