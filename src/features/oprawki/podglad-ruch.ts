import { clamp, mix } from "@/lib/ruch";
import { squircle } from "@/lib/squircle";
import type { ScenaKart } from "./scena";
import type { Prostokat } from "./siatka-gl";

/*
 * Ruch podglądu (port Viewer z rozpiski, grid.js): układ zdjęcia i opisu, przelot z kafla na środek i z powrotem.
 * Narożnik płynnie przechodzi z krzywizny kafla w promień podglądu (40 px), kolor szarego (odfiltrowanego) kafla
 * nabiera barw w locie. Przelot: mieszanka mocnego in-out i ease-out z lekkim "oddechem" (bulge) w połowie drogi.
 */
export const R_PODGLADU = 40;
/** wysokość opisu pod zdjęciem, w której mieszczą się nazwa z ceną, kolory i pasek przycisków */
const POD_OPIS = 290;
/** o tyle opis na telefonie sięga pod dolny brzeg ekranu: kolor nie kończy się, gdy okno rośnie albo karta się odbija */
const ZAPAS = 200;

export type Uklad = {
  /** "na": zdjęcie i opis obok siebie, miniatury na zdjęciu; "pod": zdjęcie, pod nim miniatury, niżej opis */
  tryb: "na" | "pod";
  /** mało miejsca na opis: przyciski w jednym rzędzie (AkcjeOprawki) */
  zwarty: boolean;
  f: Prostokat;
  /** opis: tyle, ile widać */
  o: Prostokat;
  /** ile opisu jest jeszcze pod ekranem */
  zapas: number;
  p?: Prostokat;
};

/** strona powiększona dwoma palcami: gesty należą wtedy do przeglądarki, inaczej nie dałoby się jej zmniejszyć */
export const stronaPowiekszona = () => (visualViewport?.scale ?? 1) > 1.05;
/** wielkość okna bez tego powiększenia: na iPhonie innerWidth i innerHeight maleją razem z widoczną częścią strony */
function okno(): [number, number] {
  const v = visualViewport;
  return v && v.scale > 1.01 ? [Math.round(v.width * v.scale), Math.round(v.height * v.scale)] : [innerWidth, innerHeight];
}

/** obok siebie (także telefon poziomo): opis ma wysokość zdjęcia co do piksela. Na telefonie pionowo: pod spodem. */
export function uklad(N: number): Uklad {
  const [W, H] = okno(),
    m = W < 560 ? 12 : 20;
  if (W >= 600 && W / H > 1.15) {
    const P = W >= 820 ? clamp(W * 0.3, 330, 430) : clamp(W * 0.4, 260, 330),
      g = 20,
      w = Math.min(W - P - g - 2 * m - 24, ((H - 2 * m) * 4) / 3, 980),
      h = Math.round(w * 0.75),
      L = (W - w - g - P) / 2,
      T = Math.round((H - h) / 2);
    /* poniżej 660 px (laptopy 1280 i 1366) duże przyciski przy dłuższej nazwie zakrywały cały opis razem z zakładkami */
    return { tryb: "na", zwarty: h < 660, zapas: 0, f: { left: L, top: T, width: w, height: h }, o: { left: L + w + g, top: T, width: P, height: h } };
  }
  const gp = 8,
    waski = W < 600,
    /* nad zdjęciem stoi uchwyt arkusza */
    T = m + 8,
    /* okno szerokie, ale niewysokie: zdjęcie oddaje tyle miejsca, żeby nad przyciskami stały w całości nazwa, cena i kolory */
    wolne = H - T - 10 - POD_OPIS,
    ciasno = waski ? Infinity : Math.max(N > 1 ? (wolne - gp + (0.75 * gp * (N - 1)) / N) / (0.75 + 0.75 / N) : wolne / 0.75, (H * 0.4 * 4) / 3),
    w = Math.min(W - 2 * m, 640, (H * 0.5 * 4) / 3, ciasno),
    h = w * 0.75,
    L = (W - w) / 2,
    th = N > 1 ? ((w - gp * (N - 1)) / N) * 0.75 : 0,
    y = T + h + (th ? gp + th : 0) + 10;
  return {
    tryb: "pod",
    zwarty: true,
    zapas: ZAPAS,
    f: { left: L, top: T, width: w, height: h },
    p: { left: L, top: T + h + gp, width: w, height: th },
    /* na telefonie opis idzie od brzegu do brzegu i do samego dołu ekranu */
    o: { left: waski ? 0 : L, top: y, width: waski ? W : w, height: H - y },
  };
}

export function poloz(fig: HTMLElement, r: Prostokat, rad: number, sm = 0.6) {
  fig.style.width = `${r.width}px`;
  fig.style.height = `${r.height}px`;
  fig.style.transform = `translate(${r.left}px,${r.top}px)`;
  fig.style.clipPath = rad > 0.05 ? `path("${squircle(r.width, r.height, rad, sm)}")` : "none";
}

export function polozPanel(pan: HTMLElement, o: Prostokat, zapas: number) {
  const h = o.height + zapas;
  pan.style.setProperty("--zapas", `${zapas}px`);
  Object.assign(pan.style, {
    left: `${o.left}px`,
    top: `${o.top}px`,
    width: `${o.width}px`,
    height: `${h}px`,
    clipPath: `path("${squircle(o.width, h, 34)}")`,
  });
}

export function polozPasek(pas: HTMLElement | null, p: Prostokat | undefined) {
  if (!pas) return;
  if (!p) {
    pas.removeAttribute("style");
    return;
  }
  Object.assign(pas.style, { left: `${p.left}px`, top: `${p.top}px`, width: `${p.width}px`, height: `${p.height}px` });
}

/** kafel odfiltrowany jest szary: zdjęcie z niego startuje szare i nabiera koloru w locie (i odwrotnie) */
export function szarosc(fig: HTMLElement, g: number) {
  fig.style.filter = g > 0.004 ? `grayscale(${g.toFixed(3)}) contrast(${(1 - 0.35 * g).toFixed(3)}) brightness(${(1 + 0.2 * g).toFixed(3)})` : "";
}

/** rampa przelotu: rusza od razu, w środku najszybciej, na końcu miękko siada */
export const rampaLotu = (t: number) => mix(t < 0.5 ? 16 * t ** 5 : 1 - 16 * (1 - t) ** 5, 1 - (1 - t) ** 4, 0.45);

export type OpcjePrzelotu = {
  ms: number;
  ra: number;
  rb: number;
  g0?: number;
  g1?: number;
  sa?: number;
  sb?: number;
  co?: (t: number) => void;
  reduced: boolean;
};

export function przelot(fig: HTMLElement, a: Prostokat, b: Prostokat, o: OpcjePrzelotu): Promise<void> {
  const { ms, ra, rb, g0 = 0, g1 = 0, sa = 0.6, sb = 0.6, co, reduced } = o;
  return new Promise((res) => {
    if (reduced) {
      poloz(fig, b, rb, sb);
      szarosc(fig, g1);
      co?.(1);
      res();
      return;
    }
    const t0 = performance.now();
    const f = (n: number) => {
      const t = clamp((n - t0) / ms),
        m = rampaLotu(t),
        bulge = Math.sin(t * Math.PI) * 0.05;
      const r = {
        left: mix(a.left, b.left, m),
        top: mix(a.top, b.top, m),
        width: mix(a.width, b.width, m),
        height: mix(a.height, b.height, m),
      };
      r.left -= (r.width * bulge) / 2;
      r.top += (r.height * bulge) / 3;
      r.width *= 1 + bulge;
      r.height *= 1 - bulge * 0.7;
      poloz(fig, r, mix(ra, rb, m), mix(sa, sb, m));
      if (g0 || g1) szarosc(fig, mix(g0, g1, t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2));
      co?.(t);
      if (t < 1) requestAnimationFrame(f);
      else res();
    };
    requestAnimationFrame(f);
  });
}

/* ---------- zdjęcie na cały ekran ---------- */
const mixR = (a: Prostokat, b: Prostokat, t: number): Prostokat => ({
  left: mix(a.left, b.left, t),
  top: mix(a.top, b.top, t),
  width: mix(a.width, b.width, t),
  height: mix(a.height, b.height, t),
});

/** rząd miniatur na dole pełnego ekranu: mniejszy niż w podglądzie, ale dalej na palec (44 px) */
export function pasekPelny(N: number, W: number, H: number): Prostokat {
  const maly = W < 600 || H < 500,
    h = maly ? 44 : 48,
    w = N * Math.round((h * 4) / 3) + (N - 1) * 8;
  return { left: (W - w) / 2, top: H - h - (maly ? 16 : 22), width: w, height: h };
}

export type OpcjePelnego = {
  /** warstwa, która dostaje data-nad (zdjęcie leży nad opisem); --pm (postęp 0..1) dostaje samo zdjęcie */
  warstwa: HTMLElement;
  fig: HTMLElement;
  scena(): ScenaKart | null;
  /** gdzie zdjęcie stoi w karcie, w tej chwili */
  karta(): Prostokat;
  rad(): number;
  ile(): number;
  /** miniatury poza zdjęciem (telefon): lecą razem z nim na dół ekranu */
  mini?(): { el: HTMLElement; r: Prostokat } | null;
  /** zdjęcie wróciło na kartę */
  naKarcie?(): void;
};

/**
 * Powiększanie zdjęcia z karty na cały ekran i z powrotem. Jeden postęp m (0 karta, 1 ekran) prowadzi zdjęcie, narożnik,
 * ujęcie w scenie i miniatury, więc ruch można zawrócić w każdej chwili, a zmiana rozmiaru okna nic nie psuje.
 */
export class PelnyEkran {
  m = 0;
  wl = false;
  /** kiedy ostatnio ruszył (performance.now) */
  od = 0;
  private raf = 0;
  private tok = 0;
  private czeka: (() => void)[] = [];

  constructor(private o: OpcjePelnego) {}

  /** ustawia wszystko wg bieżącego postępu; także po zmianie rozmiaru okna */
  rysuj(ruch = !!this.raf) {
    const { fig, scena, karta, rad, ile, mini } = this.o,
      m = this.m,
      [W, H] = okno(),
      k = karta(),
      r = mixR(k, { left: 0, top: 0, width: W, height: H }, m),
      dol = pasekPelny(ile(), W, H);
    poloz(fig, r, rad() * (1 - m));
    /* --pm czyta tylko pasek miniatur w zdjęciu: zmienna na całej warstwie przeliczała co klatkę styl całego opisu */
    fig.style.setProperty("--pm", m.toFixed(4));
    /* miniatury pół kroku za zdjęciem: cały czas leżą na nim, a nie na tekście opisu */
    const p = mini?.();
    if (p) polozPasek(p.el, mixR(p.r, dol, m ** 1.6));
    scena()?.ustawPelny(m > 0 ? { r, karta: k, m, W, H, dol: ile() > 1 ? H - dol.top + 14 : 24 } : null, ruch);
  }

  /** true: na cały ekran, false: z powrotem na kartę. Wywołane w trakcie ruchu zawraca z miejsca. */
  przelacz(on: boolean, reduced: boolean): Promise<void> {
    if (on === this.wl && !this.raf && !this.czeka.length) return Promise.resolve();
    return new Promise((res) => {
      this.czeka.push(res);
      if (on === this.wl) return;
      this.wl = on;
      this.od = performance.now();
      this.o.warstwa.toggleAttribute("data-nad", true);
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      /* na stronie produktu zdjęcie dopiero teraz odrywa się od układu: od razu staje tam, gdzie było */
      if (!this.m) this.rysuj();
      const my = ++this.tok;
      if (reduced) void this.przenik(my);
      else this.lec(on);
    });
  }

  private lec(on: boolean) {
    const a = this.m,
      b = on ? 1 : 0,
      caly = a === 0 || a === 1,
      ms = (on ? 720 : 640) * (caly ? 1 : Math.max(0.5, Math.sqrt(Math.abs(b - a)))),
      t0 = performance.now();
    const f = (n: number) => {
      const t = clamp((n - t0) / ms);
      /* zawrócone w locie: już jest w ruchu, więc tylko zwalnia do celu */
      this.m = t < 1 ? mix(a, b, caly ? rampaLotu(t) : 1 - (1 - t) ** 3) : b;
      this.rysuj(t < 1);
      if (t < 1) this.raf = requestAnimationFrame(f);
      else this.koniec();
    };
    this.raf = requestAnimationFrame(f);
  }

  /** mniej ruchu: zdjęcie gaśnie i pojawia się już w nowym miejscu */
  private async przenik(my: number) {
    const el = [this.o.fig, this.o.mini?.()?.el].filter((x) => x !== undefined);
    const gas = el.map((x) => x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: "linear", fill: "forwards" }));
    await Promise.all(gas.map((x) => x.finished.catch(() => undefined)));
    if (my === this.tok) {
      this.m = this.wl ? 1 : 0;
      this.rysuj();
      el.forEach((x) => x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "linear" }));
      this.koniec();
    }
    gas.forEach((x) => x.cancel());
  }

  private koniec() {
    this.raf = 0;
    if (!this.m) {
      this.o.warstwa.removeAttribute("data-nad");
      this.o.fig.style.removeProperty("--pm");
      this.o.naKarcie?.();
    }
    this.czeka.splice(0).forEach((f) => f());
  }

  /** od razu na kartę, bez ruchu (znika cała strona) */
  zerwij() {
    cancelAnimationFrame(this.raf);
    this.tok++;
    this.wl = false;
    this.m = 0;
    this.o.scena()?.ustawPelny(null);
    this.koniec();
  }
}

/** prostokąt zaokrąglony do pikseli urządzenia, żeby zdjęcie nie pływało o pół piksela */
export function ramka(r: DOMRect | Prostokat): Prostokat {
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

export function widac(r: Prostokat | null | undefined): r is Prostokat {
  return !!r && r.width > 0 && r.top + r.height > 0 && r.top < innerHeight && r.left + r.width > 0 && r.left < innerWidth;
}
