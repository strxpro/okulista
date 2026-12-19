import { clamp } from "@/lib/ruch";

/*
 * BAŃKA HASŁA: jasne płynne szkło, którego kontur liczymy co klatkę. Szerokość goni szerokość hasła na sprężynie
 * (lekko przestrzela i siada), przy rozciąganiu bańka robi się niższa, a po obwodzie biegną fale: duże tuż po przemianie,
 * w spoczynku około 2 px oddechu. Ten sam kształt dostają cień, tafla, blask i krawędź z tęczą.
 */
const N = 72;

export type WarstwyBanki = { szklo: HTMLElement; ciecia: HTMLElement[]; sciezki: SVGPathElement[]; svg: SVGSVGElement[] };

export class Banka {
  private e: WarstwyBanki;
  private w = 0;
  private v = 0;
  private cel = 0;
  private h = 0;
  private hv = 0;
  private hb = 0;
  private energia = 0;
  private faza = 0;
  /** czas od ostatniego rysunku (s); Infinity = rysuj w najbliższej klatce */
  private zaleg = Infinity;
  /** pole rysowania: cały blok z zapasem na fale */
  private pole: [number, number] = [0, 0];

  constructor(e: WarstwyBanki) {
    this.e = e;
  }

  /** wymiary pola rysowania (z zapasem na fale) i wysokość bańki w spoczynku */
  rozmiar(w: number, h: number, baza: number) {
    this.pole = [w, h];
    this.hb = this.h = baza;
    this.zaleg = Infinity;
    for (const s of this.e.svg) s.setAttribute("viewBox", `0 0 ${w} ${h}`);
  }

  /** nowa szerokość; od razu = bez ruchu (pierwszy pomiar, zmiana okna) */
  szerokosc(w: number, odRazu = false) {
    this.cel = w;
    if (odRazu || !this.w) {
      this.w = w;
      this.v = 0;
      this.zaleg = Infinity;
    }
  }

  /** szturchnięcie na początku przemiany */
  porusz() {
    this.energia = 1;
  }

  klatka(dt: number) {
    if (!this.hb || !this.cel) return;
    /* sprężyny w krokach po najwyżej 8 ms: ten sam ruch przy 60 i 120 Hz */
    for (let z = Math.min(dt, 0.064); z > 0; z -= 0.008) {
      const s = Math.min(z, 0.008);
      this.v += ((this.cel - this.w) * 62 - this.v * 8.6) * s;
      this.w += this.v * s;
      /* objętość zostaje: szybkie rozciąganie spłaszcza, zwężanie podnosi */
      const hc = this.hb * (1 - clamp(this.v / (this.cel * 14), -0.1, 0.13));
      this.hv += ((hc - this.h) * 130 - this.hv * 12) * s;
      this.h += this.hv * s;
    }
    this.energia *= Math.exp(-dt * 1.75);
    this.faza += dt * (0.85 + this.energia * 3.4);
    /* w spoczynku (sam oddech ok. 2 px, ok. 0,07 px na klatkę) kontur wystarczy 30 razy na sekundę: każdy rysunek to nowe
       "d" na ścieżkach i clip-path, czyli malowanie bloku; przy przemianie i sprężynie dalej każda klatka */
    this.zaleg += dt;
    const spokoj = this.energia < 0.03 && Math.abs(this.cel - this.w) < 0.5 && Math.abs(this.v) < 3 && Math.abs(this.hv) < 3;
    if (spokoj && this.zaleg < 1 / 30 - 0.004) return;
    this.zaleg = 0;
    this.rysuj();
  }

  private rysuj() {
    const [pw, ph] = this.pole,
      w = Math.max(this.h, this.w),
      h = this.h,
      R = h / 2,
      prosta = w - h,
      luk = Math.PI * R,
      obwod = 2 * prosta + 2 * luk,
      cx = pw / 2,
      cy = ph / 2,
      a = 1.9 + this.energia * Math.min(9, h * 0.085),
      f = this.faza,
      X = new Float64Array(N),
      Y = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const u = i / N,
        k = u * Math.PI * 2;
      let d = u * obwod,
        x: number,
        y: number,
        nx: number,
        ny: number;
      if (d < prosta) [x, y, nx, ny] = [cx - prosta / 2 + d, cy - R, 0, -1];
      else if ((d -= prosta) < luk) {
        const q = d / R - Math.PI / 2;
        [nx, ny] = [Math.cos(q), Math.sin(q)];
        [x, y] = [cx + prosta / 2 + nx * R, cy + ny * R];
      } else if ((d -= luk) < prosta) [x, y, nx, ny] = [cx + prosta / 2 - d, cy + R, 0, 1];
      else {
        const q = (d - prosta) / R + Math.PI / 2;
        [nx, ny] = [Math.cos(q), Math.sin(q)];
        [x, y] = [cx - prosta / 2 + nx * R, cy + ny * R];
      }
      const fala = (Math.sin(2 * k + f * 1.1) * 0.5 + Math.sin(3 * k - f * 1.45 + 1.3) * 0.32 + Math.sin(5 * k + f * 1.9 + 0.4) * 0.18) * a;
      X[i] = x + nx * fala;
      Y[i] = y + ny * fala;
    }
    /* gładka zamknięta krzywa przez punkty (Catmull-Rom) */
    let p = `M${X[0].toFixed(1)} ${Y[0].toFixed(1)}`;
    for (let i = 0; i < N; i++) {
      const o = (i + N - 1) % N,
        n = (i + 1) % N,
        m = (i + 2) % N;
      p += `C${(X[i] + (X[n] - X[o]) / 6).toFixed(1)} ${(Y[i] + (Y[n] - Y[o]) / 6).toFixed(1)} ${(X[n] - (X[m] - X[i]) / 6).toFixed(1)} ${(Y[n] - (Y[m] - Y[i]) / 6).toFixed(1)} ${X[n].toFixed(1)} ${Y[n].toFixed(1)}`;
    }
    p += "Z";
    for (const s of this.e.sciezki) s.setAttribute("d", p);
    for (const c of this.e.ciecia) c.style.clipPath = `path("${p}")`;
  }
}
