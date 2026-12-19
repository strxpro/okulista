import { okno, przewiniecie, wKlatce, type Zadanie } from "./klatka";
import { clamp, czyDotyk, czyMniejRuchu, mix } from "./ruch";

/*
 * Światło na szkle (Blask z rozpiski, core.js). Nad ekranem wisi miękkie źródło światła: gdy przewijasz, blask
 * ślizga się po szkle, a krawędź z tęczą obraca jasny róg w stronę światła. Kursor działa jak druga lampa.
 * Jedna wspólna pętla requestAnimationFrame dla całej strony, liczy tylko szkło widoczne na ekranie
 * (IntersectionObserver) i pisze wyłącznie zmienne CSS (--bx, --by, --bi) oraz obrót gradientu krawędzi.
 * Komponent Szklo rejestruje się sam; ręcznie: const odpisz = dodajBlask(el, gradient).
 *
 * Na dotyku światło stoi: --bx i --by daje globals.css ("lekka strona"), a krawędź dostaje raz kąt ze środka ekranu.
 * Goniąc przewijanie, pętla co klatkę przemalowywała każdą kartę na ekranie i sama zjadała trzecią część czasu telefonu.
 */
/* g: gradient krawędzi; cel: gdzie piszemy zmienne. Standardowe szkło ma blask w warstwie .g-blask i tylko ona ich
   używa: zmienna ustawiona na samym szkle kazała przeliczać style całej jego treści w każdej klatce przewijania. */
type Stan = { g: SVGLinearGradientElement | null; cel: HTMLElement; x?: number; y?: number; i?: number; a?: number; pa: number; px: number; py: number; pi: number };

const widac = new Set<Element>();
const stan = new WeakMap<Element, Stan>();
let px = -1e4,
  py = -1e4,
  zamowione = false,
  io: IntersectionObserver | null = null,
  start = false;

const kat = (a: number, b: number) => ((((b - a + 270) % 180) + 180) % 180) - 90; /* najkrótsza droga, krawędź symetryczna co 180° */
const plan = () => {
  if (!zamowione && widac.size) {
    zamowione = true;
    wKlatce(zadanie);
  }
};

/* wspólna klatka (lib/klatka.ts): prostokąty wszystkich szkieł razem z innymi pomiarami, zmienne po nich */
let lista: [Element, Stan, DOMRect][] = [];
const zadanie: Zadanie = {
  czytaj: () => {
    lista = [];
    for (const el of widac) {
      const s = stan.get(el);
      if (!el.isConnected || !s) widac.delete(el);
      else lista.push([el, s, el.getBoundingClientRect()]);
    }
  },
  pisz: () => {
    zamowione = false;
    klatka();
  },
};

function klatka() {
  const mniej = czyMniejRuchu();
  const { w: vw, h: vh } = okno(),
    fala = mniej ? 0 : Math.sin(przewiniecie() / 560),
    Lx = vw * (0.5 + 0.3 * fala),
    Ly = vh * 0.3,
    Rx = vw * (-0.3 + 0.3 * fala);
  let dalej = false;
  for (const [, s, r] of lista) {
    if (!r.width) continue;
    const cx = r.left + r.width / 2,
      cy = r.top + r.height / 2,
      d = Math.hypot(px - cx, py - cy),
      w = mniej ? 0 : 0.75 * Math.exp(-d / 380);
    const lx = mix(Lx, px, w),
      ly = mix(Ly, py, w);
    const bx = 50 + clamp((lx - cx) / (vw * 0.55), -1, 1) * 62,
      by = 50 + clamp((ly - cy) / (vh * 0.55), -1, 1) * 78,
      bi = 0.55 + 0.45 * clamp(w / 0.5);
    const DEG = 180 / Math.PI,
      aL = Math.atan2(-0.35 * vh - cy, Rx - cx) * DEG,
      aP = Math.atan2(py - cy, px - cx) * DEG,
      a = aL + 135 + kat(aL, aP) * Math.min(1, w * 1.25);
    if (s.x == null || s.y == null || s.i == null || s.a == null) {
      s.x = bx;
      s.y = by;
      s.i = bi;
      s.a = a;
    } else {
      s.x += (bx - s.x) * 0.2;
      s.y += (by - s.y) * 0.2;
      s.i += (bi - s.i) * 0.2;
      s.a += kat(s.a, a) * 0.2;
    }
    if (Math.abs(bx - s.x) + Math.abs(by - s.y) > 0.3 || Math.abs(bi - s.i) > 0.005 || Math.abs(kat(s.a, a)) > 0.3) dalej = true;
    const st = s.cel.style;
    if (Math.abs(s.x - s.px) > 0.15 || Math.abs(s.y - s.py) > 0.15 || Math.abs(s.i - s.pi) > 0.004) {
      s.px = s.x;
      s.py = s.y;
      s.pi = s.i;
      st.setProperty("--bx", s.x.toFixed(1) + "%");
      st.setProperty("--by", s.y.toFixed(1) + "%");
      st.setProperty("--bi", s.i.toFixed(3));
    }
    if (s.g && Math.abs(kat(s.pa, s.a)) > 0.25) {
      s.pa = s.a;
      s.g.setAttribute("gradientTransform", `rotate(${s.a.toFixed(1)} .5 .5)`);
    }
  }
  if (dalej) plan();
}

function uruchom() {
  if (start || typeof window === "undefined") return;
  start = true;
  io = new IntersectionObserver(
    (es) => {
      for (const e of es) {
        if (e.isIntersecting) widac.add(e.target);
        else widac.delete(e.target);
      }
      plan();
    },
    { rootMargin: "40px" },
  );
  addEventListener("scroll", plan, { passive: true });
  addEventListener("resize", plan);
  addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      px = e.clientX;
      py = e.clientY;
      plan();
    },
    { passive: true },
  );
  document.documentElement.addEventListener("pointerleave", () => {
    px = py = -1e4;
    plan();
  });
}

/** Dodaj element szkła do wspólnej pętli światła. Zwraca funkcję, która go wypisuje. */
export function dodajBlask(el: Element, gradient: SVGLinearGradientElement | null): () => void {
  if (czyDotyk()) {
    gradient?.setAttribute("gradientTransform", "rotate(19 .5 .5)");
    return () => {};
  }
  uruchom();
  if (!stan.has(el)) {
    const cel = el.querySelector<HTMLElement>(":scope > .g-blask") ?? (el as HTMLElement);
    stan.set(el, { g: gradient, cel, pa: 1e9, px: -1, py: -1, pi: -1 });
    io?.observe(el);
  }
  return () => {
    io?.unobserve(el);
    widac.delete(el);
    stan.delete(el);
  };
}

/** Wymuś przeliczenie światła (np. po animacji, która przesunęła szkło bez scrolla). */
export function odswiezBlask() {
  plan();
}
