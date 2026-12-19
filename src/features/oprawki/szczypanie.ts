import { clamp, czyMniejRuchu } from "@/lib/ruch";
import { stronaPowiekszona, type PelnyEkran } from "./podglad-ruch";
import type { ScenaKart, Zoom } from "./scena";

/*
 * Powiększanie zdjęcia na pełnym ekranie. Dwa palce: od 1x do 4x dokładnie w punkcie między nimi (skala i przesunięcie
 * naraz). Jeden palec: przesuwa powiększone zdjęcie, na brzegach z oporem, po puszczeniu z krótkim rozpędem; mocno
 * przeciągnięte za brzeg zmienia zdjęcie. Dwa szybkie stuknięcia: 1x albo 2,5x w miejscu stuknięcia. Jedno przy 1x
 * wraca na kartę. Komputer: kółko powiększa pod kursorem, a powiększone zdjęcie przesuwa mysz; klik zamyka jak zawsze.
 * Powiększa się tylko rysunek w scenie (ScenaKart.zoom), więc krzyżyk i miniatury stoją w miejscu. Strona nie może się
 * przy tym powiększyć sama, także od palców na opisie karty, bo krzyżyk uciekłby za ekran: na iPhonie zatrzymują ją
 * gesturestart i touchmove z dwoma palcami, gdzie indziej touch-action. Wyjątek: ktoś powiększył stronę wcześniej. Wtedy
 * wszystkie gesty oddajemy przeglądarce (data-strona-duza), bo inaczej nie dałoby się jej już zmniejszyć.
 * Wszystko z touch events: jedno zdarzenie niesie oba palce naraz, więc skala i środek nigdy się nie rozjadą.
 */
const MAX = 4,
  DWA = 2.5,
  /** ile ms po stuknięciu czekamy na drugie (od oderwania palca do następnego dotknięcia) */
  CZEKAJ = 210;
const PRZYCISK = "button:not(.op-v-pow)";

export type OpcjeSzczypania = {
  warstwa: HTMLElement;
  fig: HTMLElement;
  scena(): ScenaKart | null;
  ekran(): PelnyEkran | null;
  /** na cały ekran albo z powrotem na kartę */
  powieksz(on: boolean): void;
};

type Punkt = { x: number; y: number };
/** sprężyna krytyczna: p teraz, c cel, v prędkość (px/s), w częstość */
type Spr = { p: number; c: number; v: number; w: number };
type Kl = keyof Zoom;

const srodek = (t: TouchList): Punkt => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });
const odstep = (t: TouchList) => Math.max(1, Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY));
/** opór za brzegiem jak w iPhonie: im dalej, tym wolniej */
const opor = (v: number, a: number, b: number, dl: number) => {
  const za = v < a ? v - a : v > b ? v - b : 0;
  return za ? v - za + Math.sign(za) * (1 - 1 / ((Math.abs(za) * 0.55) / dl + 1)) * dl : v;
};

export class Szczypanie {
  private gest: "nic" | "jeden" | "dwa" | "karta" = "nic";
  /** stan na początku gestu */
  private z0: Zoom = { k: 1, x: 0, y: 0 };
  private p0: Punkt = { x: 0, y: 0 };
  private d0 = 1;
  private ogn: Punkt = { x: 0, y: 0 };
  private slad: { t: number; x: number; y: number }[] = [];
  private spr: Record<Kl, Spr> | null = null;
  /** stuknięcie w toku i poprzednie */
  private stuk: { x: number; y: number; t: number; drugi: boolean } | null = null;
  private bylo: { x: number; y: number; t: number } | null = null;
  private zeg = 0;
  private mysz = false;
  private duzy = false;
  private stop = new AbortController();

  constructor(private o: OpcjeSzczypania) {
    const s = { signal: this.stop.signal },
      w = o.warstwa;
    w.addEventListener("touchstart", this.start, { passive: true, ...s });
    w.addEventListener("touchmove", this.ruch, { passive: false, ...s });
    w.addEventListener("touchend", this.koniec, { passive: false, ...s });
    w.addEventListener("touchcancel", this.koniec, { passive: false, ...s });
    /* tylko Safari: jego własne powiększanie strony */
    for (const n of ["gesturestart", "gesturechange"]) w.addEventListener(n, this.safari, { passive: false, ...s });
    visualViewport?.addEventListener("resize", this.strona, s);
    this.strona();
    o.fig.addEventListener("wheel", this.kolko, { passive: false, ...s });
    o.fig.addEventListener("pointerdown", this.lap, s);
  }

  /** zdjęcie stoi na całym ekranie i słucha palców */
  private get pelny() {
    const e = this.o.ekran();
    return !!e && e.wl && e.m === 1;
  }
  private zoom(): Zoom {
    return this.o.scena()?.zoom ?? { k: 1, x: 0, y: 0 };
  }
  private naZdjeciu = (t: EventTarget | null) => t instanceof Element && this.o.fig.contains(t) && !t.closest(PRZYCISK);

  private strona = () => {
    this.o.warstwa.toggleAttribute("data-strona-duza", stronaPowiekszona());
  };
  /** cała karta albo pełny ekran: dwa palce nigdzie nie powiększają strony */
  private okno = () => this.o.warstwa.getAttribute("role") === "dialog" && !stronaPowiekszona();
  private safari = (e: Event) => {
    if (this.okno() || (this.naZdjeciu(e.target) && !stronaPowiekszona())) e.preventDefault();
  };

  /* ---------- palce ---------- */
  private start = (e: TouchEvent) => {
    const t = e.touches;
    if (stronaPowiekszona() || !Array.from(t).some((q) => this.naZdjeciu(q.target))) {
      this.gest = "nic";
      this.stuk = null;
      return;
    }
    if (!this.pelny) {
      /* dwa palce na zdjęciu w karcie: rozsunięte otwierają pełny ekran */
      this.gest = t.length === 2 && !this.o.ekran()?.wl ? "karta" : "nic";
      this.stuk = null;
      if (this.gest === "karta") {
        this.d0 = odstep(t);
        this.o.scena()?.puscPalec();
      }
      return;
    }
    clearTimeout(this.zeg);
    const z = this.zoom();
    if (t.length === 1) {
      const p = { x: t[0].clientX, y: t[0].clientY },
        b = this.bylo;
      this.stuk = { ...p, t: e.timeStamp, drugi: !!b && e.timeStamp - b.t < 320 && Math.hypot(p.x - b.x, p.y - b.y) < 48 };
      this.bylo = null;
      if (z.k > 1.01) this.lapJeden(p, e.timeStamp);
      else this.gest = "nic";
    } else if (t.length === 2) this.lapDwa(t);
  };

  private lapJeden(p: Punkt, t: number) {
    this.spr = null;
    this.gest = "jeden";
    this.p0 = p;
    this.z0 = { ...this.zoom() };
    this.slad = [{ t, x: p.x, y: p.y }];
  }
  private lapDwa(t: TouchList) {
    this.spr = null;
    this.stuk = null;
    this.gest = "dwa";
    this.p0 = this.ogn = srodek(t);
    this.d0 = odstep(t);
    this.z0 = { ...this.zoom() };
    this.o.scena()?.puscPalec();
  }

  private ruch = (e: TouchEvent) => {
    const t = e.touches;
    if (t.length > 1 && (this.gest !== "nic" || this.okno()) && e.cancelable) e.preventDefault();
    if (this.stuk && Math.hypot(t[0].clientX - this.stuk.x, t[0].clientY - this.stuk.y) > 10) this.stuk = null;
    if (this.gest === "karta" && t.length > 1) {
      if (this.pelny) this.lapDwa(t);
      else if (!this.o.ekran()?.wl && odstep(t) > this.d0 * 1.12) this.o.powieksz(true);
      return;
    }
    if (this.gest === "dwa" && t.length > 1) {
      const z = this.z0,
        sur = (z.k * odstep(t)) / this.d0,
        k = sur < 1 ? 1 - (1 - sur) * 0.45 : sur > MAX ? MAX + (sur - MAX) * 0.22 : sur,
        m = srodek(t);
      this.ogn = m;
      /* punkt zdjęcia, który był między palcami na początku, jest między nimi dalej */
      this.ustaw({ k, x: m.x - ((this.p0.x - z.x) / z.k) * k, y: m.y - ((this.p0.y - z.y) / z.k) * k });
      return;
    }
    if (this.gest !== "jeden") return;
    if (e.cancelable) e.preventDefault();
    this.przesun(t[0].clientX, t[0].clientY, e.timeStamp);
  };

  private przesun(x: number, y: number, t: number) {
    const z = this.z0,
      g = this.o.scena()?.granice(z.k);
    if (!g) return;
    this.slad.push({ t, x, y });
    if (this.slad.length > 24) this.slad.shift();
    this.ustaw({ k: z.k, x: opor(z.x + x - this.p0.x, g.x0, g.x1, innerWidth), y: opor(z.y + y - this.p0.y, g.y0, g.y1, innerHeight) });
  }

  private koniec = (e: TouchEvent) => {
    const t = e.touches,
      s = this.stuk;
    if (t.length) {
      /* został jeden palec: od tego miejsca przesuwa */
      if (this.gest === "dwa" && t.length === 1) {
        if (this.zoom().k > 1.01) this.lapJeden({ x: t[0].clientX, y: t[0].clientY }, e.timeStamp);
        else {
          this.gest = "nic";
          this.usiadz(0, 0);
        }
      }
      return;
    }
    this.stuk = null;
    const g = this.gest;
    this.gest = "nic";
    if (g === "karta") return;
    /* stuknięcie tuż po powiększeniu z karty to drugie z pary: nie zawraca */
    const ek = this.o.ekran();
    if (ek?.wl && ek.m < 1) {
      if (performance.now() - ek.od < 420 && e.cancelable) e.preventDefault();
      return;
    }
    if (!this.pelny || e.type === "touchcancel") {
      if (this.pelny) this.usiadz(0, 0);
      return;
    }
    if (s && e.timeStamp - s.t < 450) {
      /* kliknięcie, które dosłałaby przeglądarka, zamknęłoby zdjęcie od razu: o stuknięciach decydujemy tu */
      if (e.cancelable) e.preventDefault();
      this.stukniecie(s.x, s.y, s.drugi, e.timeStamp);
      return;
    }
    /* palec był na krzyżyku albo na miniaturze: klik jest ich */
    if (g === "nic") return;
    if (e.cancelable) e.preventDefault();
    const [vx, vy] = g === "jeden" ? this.predkosc(e.timeStamp) : [0, 0];
    this.usiadz(vx, vy, g === "jeden");
  };

  private predkosc(t: number): [number, number] {
    const s = this.slad,
      b = s[s.length - 1],
      a = s.find((q) => b.t - q.t < 90) ?? b,
      d = b.t - a.t;
    return t - b.t > 80 || d < 8 ? [0, 0] : [((b.x - a.x) / d) * 1000, ((b.y - a.y) / d) * 1000];
  }

  private stukniecie(x: number, y: number, drugi: boolean, t: number) {
    const k = this.zoom().k;
    if (drugi) {
      if (k > 1.01) this.jedz(1, 0, 0);
      else this.przybliz(x, y, DWA);
      return;
    }
    this.bylo = { x, y, t };
    if (k > 1.01) this.usiadz(0, 0);
    else this.zeg = window.setTimeout(() => this.pelny && this.o.powieksz(false), CZEKAJ);
  }

  /* ---------- cele ruchu ---------- */
  /** skala k tak, żeby punkt ekranu (x, y) został na swoim miejscu, o ile pozwala brzeg zdjęcia */
  private przybliz(x: number, y: number, k: number, od = this.zoom(), w = 11) {
    const g = this.o.scena()?.granice(k);
    if (!g) return;
    this.jedz(k, clamp(x - ((x - od.x) / od.k) * k, g.x0, g.x1), clamp(y - ((y - od.y) / od.k) * k, g.y0, g.y1), 0, 0, w);
  }

  /** koniec gestu: skala wraca do 1..4, zdjęcie do brzegów ekranu, rozpęd kończy się przed nimi */
  private usiadz(vx: number, vy: number, jeden = false) {
    const sc = this.o.scena(),
      z = this.zoom();
    if (!sc || z.k === 1) return;
    if (z.k <= 1.04) {
      this.jedz(1, 0, 0);
      return;
    }
    if (z.k > MAX) {
      this.przybliz(this.ogn.x, this.ogn.y, MAX);
      return;
    }
    const g = sc.granice(z.k);
    if (jeden) {
      /* za brzegiem: dość daleko albo z machnięciem, więc chodzi o następne zdjęcie */
      const za = z.x < g.x0 ? z.x - g.x0 : z.x > g.x1 ? z.x - g.x1 : 0;
      if (za && (Math.abs(za) > 52 || (Math.abs(za) > 8 && Math.abs(vx) > 450 && Math.sign(vx) === Math.sign(za)))) {
        sc.idz(sc.idx() + (za < 0 ? 1 : -1));
        return;
      }
    }
    const ROZ = 5.5,
      os = (p: number, v: number, a: number, b: number): Spr => {
        const c = p + v / ROZ;
        return c >= a && c <= b && p >= a && p <= b ? { p, c, v, w: ROZ } : { p, c: clamp(c, a, b), v: clamp(v, -1600, 1600), w: 13 };
      };
    this.spr = { k: { p: z.k, c: z.k, v: 0, w: 13 }, x: os(z.x, vx, g.x0, g.x1), y: os(z.y, vy, g.y0, g.y1) };
    if (czyMniejRuchu()) this.naCel();
  }

  private jedz(k: number, x: number, y: number, vx = 0, vy = 0, w = 11) {
    const z = this.zoom();
    /* ta sama częstość na trzech osiach: punkt, w którym się powiększa, cały czas stoi */
    this.spr = { k: { p: z.k, c: k, v: 0, w }, x: { p: z.x, c: x, v: vx, w }, y: { p: z.y, c: y, v: vy, w } };
    if (czyMniejRuchu()) this.naCel();
  }
  private naCel() {
    const s = this.spr;
    if (!s) return;
    this.spr = null;
    this.ustaw({ k: s.k.c, x: s.x.c, y: s.y.c });
  }

  private ustaw(z: Zoom) {
    this.o.scena()?.ustawZoom(z);
    const d = z.k > 1.02;
    if (d !== this.duzy) this.o.warstwa.toggleAttribute("data-zoom", (this.duzy = d));
  }

  /** z pętli sceny, przed rysowaniem */
  krok(dt: number) {
    const s = this.spr;
    if (!s) return;
    let stoi = true;
    const osie: Kl[] = ["k", "x", "y"];
    for (const n of osie) {
      const q = s[n],
        d = q.p - q.c,
        b = q.v + q.w * d,
        e = Math.exp(-q.w * dt);
      q.p = q.c + (d + b * dt) * e;
      q.v = (q.v - q.w * b * dt) * e;
      const e1 = n === "k" ? 0.0006 : 0.15;
      if (Math.abs(q.p - q.c) > e1 || Math.abs(q.v) > e1 * 20) stoi = false;
    }
    if (stoi) this.naCel();
    else this.ustaw({ k: s.k.p, x: s.x.p, y: s.y.p });
  }

  /** inne zdjęcie: powiększenie wraca do 1x */
  zmiana() {
    if (this.zoom().k !== 1) this.jedz(1, 0, 0, 0, 0, 14);
  }

  /** od razu 1x: zdjęcie wróciło na kartę albo okno zmieniło rozmiar */
  zeruj() {
    this.spr = null;
    this.gest = "nic";
    this.bylo = null;
    clearTimeout(this.zeg);
    if (this.zoom().k !== 1 || this.duzy) this.ustaw({ k: 1, x: 0, y: 0 });
  }

  /* ---------- mysz ---------- */
  private kolko = (e: WheelEvent) => {
    if (!this.o.ekran()?.wl) return;
    e.preventDefault();
    if (!this.pelny) return;
    const z = this.spr ? { k: this.spr.k.c, x: this.spr.x.c, y: this.spr.y.c } : this.zoom(),
      d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1),
      /* ctrlKey: szczypanie na gładziku, dużo drobnych kroków */
      k = clamp(z.k * Math.exp(-clamp(d, -160, 160) * (e.ctrlKey ? 0.011 : 0.0024)), 1, MAX);
    if (k < 1.02) this.jedz(1, 0, 0, 0, 0, 14);
    else this.przybliz(e.clientX, e.clientY, k, z, 14);
  };

  private lap = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.button || !this.pelny || this.mysz || this.zoom().k < 1.02 || !this.naZdjeciu(e.target)) return;
    this.mysz = true;
    this.lapJeden({ x: e.clientX, y: e.clientY }, e.timeStamp);
    this.gest = "nic";
    const s = new AbortController(),
      o = { signal: s.signal };
    addEventListener("pointermove", (q) => q.pointerType === "mouse" && this.przesun(q.clientX, q.clientY, q.timeStamp), o);
    const pusc = (q: PointerEvent) => {
      s.abort();
      this.mysz = false;
      if (!this.pelny) return;
      const [vx, vy] = this.predkosc(q.timeStamp);
      this.usiadz(vx, vy, true);
    };
    addEventListener("pointerup", pusc, o);
    addEventListener("pointercancel", pusc, o);
  };

  zniszcz() {
    this.stop.abort();
    clearTimeout(this.zeg);
    this.spr = null;
  }
}
