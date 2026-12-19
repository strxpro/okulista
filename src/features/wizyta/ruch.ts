"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { flushSync } from "react-dom";
import { squircle } from "@/lib/squircle";
import { czyMniejRuchu, EXPO, RAMPA_CSS } from "@/lib/ruch";
import { przewinDo } from "@/lib/przewijanie";
import { menuDol } from "@/lib/skocz";

/*
 * Ruch i kształty dla wizyty, soczewek, salonów i kontaktu (port gladko, przejscie, duch, wejdz, morf z rozpiski).
 * Zasady: expo-out na wejścia, rampa na wyjścia i zmiany wysokości, przy prefers-reduced-motion od razu stan końcowy.
 */
export const WYJSCIE = "cubic-bezier(.7,0,.84,0)"; /* --ease-wejscie z globals.css: szybkie zejście duchów */

/* ---------- gładkie narożniki (.sq) ---------- */
/* najpierw wszystkie odczyty, potem zapisy: przy hydratacji kilkadziesiąt .sq naraz liczyło styl i układ po każdym zapisie */
function tnijWiele(els: Iterable<HTMLElement>) {
  const pomiar = Array.from(els, (el) => ({ el, w: el.offsetWidth, h: el.offsetHeight, r: 28 }));
  for (const p of pomiar) if (p.w && p.h) p.r = parseFloat(getComputedStyle(p.el).getPropertyValue("--r")) || 28;
  for (const { el, w, h, r } of pomiar) {
    if (!w || !h) continue;
    const d = squircle(w, h, r);
    el.style.clipPath = `path("${d}")`;
    const k = el.querySelector<SVGSVGElement>(":scope > .wz-kontur");
    if (k) {
      k.setAttribute("width", String(w));
      k.setAttribute("height", String(h));
      k.setAttribute("viewBox", `0 0 ${w} ${h}`);
      k.firstElementChild?.setAttribute("d", d);
    }
  }
}

export function tnij(el: HTMLElement) {
  tnijWiele([el]);
}

export function tnijWszystko(root: HTMLElement) {
  tnijWiele([...(root.classList.contains("sq") ? [root] : []), ...root.querySelectorAll<HTMLElement>(".sq")]);
}

/** Wszystkie .sq w środku (także dorysowane później) dostają squircle przez clip-path. Kontur: <svg className="wz-kontur"><path/></svg> jako dziecko. */
export function useGladkie(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const widziane = new WeakSet<Element>();
    /* pierwsze cięcie robi już pierwsze zgłoszenie obserwatora (po układzie, przed malowaniem tej samej klatki) */
    const ro = new ResizeObserver((es) => tnijWiele(es.map((e) => e.target as HTMLElement)));
    const zbierz = () => {
      const lista = [...(root.classList.contains("sq") ? [root] : []), ...root.querySelectorAll<HTMLElement>(".sq")];
      for (const el of lista) {
        if (widziane.has(el)) continue;
        widziane.add(el);
        ro.observe(el);
      }
    };
    zbierz();
    const mo = new MutationObserver(zbierz);
    mo.observe(root, { childList: true, subtree: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [ref]);
}

/* ---------- czy animować ---------- */
export function naEkranie(el: Element | null): boolean {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.bottom > -40 && r.top < innerHeight + 40;
}
export const ruchOk = (el: Element | null) => !czyMniejRuchu() && naEkranie(el);

/** Kafelki wpływają falą (wejdz z rozpiski). kier: -1 z lewej, 1 z prawej, 0 z dołu. */
export function wejdz(els: Iterable<Element>, kier = 0, d0 = 70, krok = 19) {
  let i = 0;
  for (const c of els) {
    (c as HTMLElement).animate(
      [
        { opacity: 0, transform: `translate(${kier * 24}px,${kier ? 0 : 12}px) scale(.94)`, filter: "blur(6px)" },
        { opacity: 1, transform: "none", filter: "blur(0)" },
      ],
      { duration: 540, delay: d0 + i++ * krok, easing: EXPO, fill: "backwards" },
    );
  }
}

/** Duch: kopia starej zawartości stoi chwilę w tym samym miejscu i odpływa w stronę kier. */
function wypuscDucha(duch: HTMLElement, box: HTMLElement, kier: number) {
  duch.removeAttribute("id");
  duch.removeAttribute("role");
  duch.removeAttribute("aria-labelledby");
  duch.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
  duch.classList.add("wz-duch");
  duch.setAttribute("aria-hidden", "true");
  duch.inert = true;
  Object.assign(duch.style, { left: box.offsetLeft + "px", top: box.offsetTop + "px", width: box.offsetWidth + "px" });
  box.before(duch);
  const dzieci = [...duch.children] as HTMLElement[];
  if (!dzieci.length) {
    duch.remove();
    return;
  }
  let ostatnia: Animation | null = null;
  dzieci.forEach((c, i) => {
    ostatnia = c.animate(
      [
        { opacity: 1, transform: "none", filter: "blur(0)" },
        { opacity: 0, transform: `translate(${kier * -20}px,${kier ? 0 : -10}px) scale(.94)`, filter: "blur(6px)" },
      ],
      { duration: 210, delay: i * 13, easing: WYJSCIE, fill: "forwards" },
    );
  });
  const usun = () => duch.remove();
  (ostatnia as Animation | null)?.finished.then(usun, usun);
}

/**
 * Wymiana zawartości pudełka (dni, godziny): przy zmianie klucza stara zawartość odpływa jako duch, nowa wpływa falą.
 * kier i d0 czytane w chwili zmiany (ref), np. kierunek zmiany salonu.
 */
export type OpcjeWymiany = { kier: number; d0: number; cicho?: boolean };
export function useWymiana(
  box: RefObject<HTMLElement | null>,
  klucz: string,
  opcje: RefObject<OpcjeWymiany>,
  wejscie: (box: HTMLElement, kier: number, d0: number) => void = (b, k, d) => wejdz(b.children, k, d),
) {
  const zdjecie = useRef<HTMLElement | null>(null);
  const k0 = useRef(klucz);
  const ostatni = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    /* pudełko zamontowane od nowa (inny widok karty): bez duchów, zawartość wchodzi razem z kartą */
    if (ostatni.current !== el) {
      ostatni.current = el;
      k0.current = klucz;
    }
    if (k0.current !== klucz) {
      const stary = zdjecie.current;
      const { kier, d0, cicho } = opcje.current ?? { kier: 0, d0: 70 };
      if (!cicho && !el.hidden && ruchOk(el)) {
        if (stary) wypuscDucha(stary, el, kier);
        tnijWszystko(el);
        wejscie(el, kier, d0);
      }
    }
    k0.current = klucz;
    tnijWszystko(el);
    zdjecie.current = el.cloneNode(true) as HTMLElement;
  });
}

/* ---------- migawka: kopia elementu z ostatniego renderu (do duchów, gdy element znika z układu) ---------- */
export type Migawka = { el: HTMLElement; left: number; top: number; width: number };
export function useMigawka(ref: RefObject<HTMLElement | null>) {
  const m = useRef<Migawka | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || el.hidden || !el.offsetWidth) return;
    tnijWszystko(el);
    m.current = { el: el.cloneNode(true) as HTMLElement, left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth };
  });
  return m;
}

/** Wypuszcza migawkę jako ducha przed elementem obok. calosc: cały blok gaśnie naraz (kalendarz); dzieci: fala kafelków. */
export function puscDucha(m: Migawka | null, obok: HTMLElement, calosc: boolean) {
  if (!m) return;
  const d = m.el.cloneNode(true) as HTMLElement;
  d.hidden = false;
  d.removeAttribute("id");
  d.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
  d.classList.add("wz-duch");
  d.setAttribute("aria-hidden", "true");
  d.inert = true;
  Object.assign(d.style, { left: m.left + "px", top: m.top + "px", width: m.width + "px" });
  obok.before(d);
  const usun = () => d.remove();
  if (calosc) {
    d.animate(
      [
        { opacity: 1, transform: "none", filter: "blur(0)" },
        { opacity: 0, transform: "translateY(-8px) scale(.97)", filter: "blur(6px)" },
      ],
      { duration: 230, easing: WYJSCIE, fill: "forwards" },
    ).finished.then(usun, usun);
    return;
  }
  let ostatnia: Animation | null = null;
  ([...d.children] as HTMLElement[]).forEach((c, i) => {
    ostatnia = c.animate(
      [
        { opacity: 1, transform: "none", filter: "blur(0)" },
        { opacity: 0, transform: "translateY(-10px) scale(.94)", filter: "blur(6px)" },
      ],
      { duration: 210, delay: i * 13, easing: WYJSCIE, fill: "forwards" },
    );
  });
  if (ostatnia) (ostatnia as Animation).finished.then(usun, usun);
  else usun();
}

/* ---------- płynna wysokość karty (przejscie z rozpiski) ---------- */
type Przed = { h: number; y: Map<Element, number> };
/**
 * const zapamietaj = usePlynnaWysokosc(karta, tresc); w obsłudze kliknięcia: zapamietaj(); setStan(...).
 * Po renderze bloki treści dojeżdżają na nowe miejsca, a karta płynnie zmienia wysokość.
 */
export function usePlynnaWysokosc(karta: RefObject<HTMLElement | null>, tresc: RefObject<HTMLElement | null>) {
  const przed = useRef<Przed | null>(null);
  const biegnace = useRef<Animation[]>([]);
  useLayoutEffect(() => {
    const p = przed.current;
    przed.current = null;
    const K = karta.current,
      T = tresc.current;
    if (!p || !K || !T || !ruchOk(K)) return;
    biegnace.current.forEach((a) => a.cancel());
    biegnace.current = [];
    const h1 = K.getBoundingClientRect().height,
      rosnie = h1 > p.h,
      D = 660,
      opo = rosnie ? 0 : 110;
    for (const b of T.children) {
      const y0 = p.y.get(b);
      if (y0 == null) continue;
      const dy = y0 - b.getBoundingClientRect().top;
      if (Math.abs(dy) > 0.5)
        biegnace.current.push(
          (b as HTMLElement).animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: D, delay: opo, easing: EXPO, fill: "backwards" }),
        );
    }
    if (Math.abs(h1 - p.h) > 0.5) {
      biegnace.current.push(K.animate([{ height: p.h + "px" }, { height: h1 + "px" }], { duration: D, delay: opo, easing: EXPO, fill: "backwards" }));
    }
  });
  return () => {
    const K = karta.current,
      T = tresc.current;
    if (!K || !T) return;
    przed.current = { h: K.getBoundingClientRect().height, y: new Map([...T.children].map((b) => [b, b.getBoundingClientRect().top])) };
  };
}

/* ---------- morf: zmiana całej treści karty bez skoku wysokości ---------- */
/**
 * Stara treść rozmywa się, karta płynie do nowej wysokości (rampa), nowa treść łapie ostrość.
 * zmien() ustawia stan Reacta; flushSync wymusza render przed pomiarem.
 * naGore: krótsza karta nie zostaje nad ekranem. cala: wyższa karta podjeżdża, żeby jej dół stanął nad dolnym paskiem.
 */
export async function morf(karta: HTMLElement | null, zmien: () => void, o: { naGore?: boolean; cala?: boolean } = {}) {
  const tresc = karta?.querySelector<HTMLElement>(":scope > .wz-tresc");
  if (!karta || !tresc || !ruchOk(karta)) {
    flushSync(zmien);
    if (karta && o.naGore) podjedz(karta);
    if (karta && o.cala) zmiescKarte(karta);
    return;
  }
  const a = karta.offsetHeight;
  const zn = tresc.animate([{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(12px)" }], { duration: 180, easing: RAMPA_CSS, fill: "forwards" });
  await zn.finished.catch(() => {});
  flushSync(zmien);
  zn.cancel();
  const t = karta.querySelector<HTMLElement>(":scope > .wz-tresc");
  const b = karta.offsetHeight;
  if (t) {
    tnijWszystko(t);
    t.animate(
      [
        { opacity: 0, filter: "blur(12px)", transform: "translateY(12px)" },
        { opacity: 1, filter: "blur(0)", transform: "none" },
      ],
      { duration: 520, delay: 120, easing: EXPO, fill: "backwards" },
    );
  }
  if (o.naGore) podjedz(karta);
  if (o.cala) zmiescKarte(karta);
  karta.style.overflow = "hidden";
  await karta
    .animate([{ height: a + "px" }, { height: b + "px" }], { duration: 600, easing: RAMPA_CSS })
    .finished.catch(() => {});
  karta.style.overflow = "";
}

/** Krótsza karta nie może zostać nad ekranem: łagodnie podjeżdża pod menu. */
export function podjedz(el: HTMLElement) {
  const t = el.getBoundingClientRect().top,
    gora = menuDol() + 16;
  if (t < gora) przewinDo(scrollY + t - gora, { natychmiast: czyMniejRuchu() });
}

/** Element, który wychodzi pod dolną krawędź ekranu, łagodnie podjeżdża (ale nie chowa się pod menu). */
export function pokazCaly(el: HTMLElement, dolnyMargines = 100) {
  const r = el.getBoundingClientRect(),
    dol = r.bottom - (innerHeight - dolnyMargines),
    dy = Math.min(dol, r.top - menuDol() - 16);
  if (dy > 4) przewinDo(scrollY + dy, { natychmiast: czyMniejRuchu() });
}

/** Karta, która po zmianie widoku nie mieści się nad dolnym paskiem, staje tuż pod menu (nagłówek sekcji nie zostaje ucięty w pół). */
function zmiescKarte(el: HTMLElement) {
  const r = el.getBoundingClientRect(),
    dy = r.top - menuDol() - 16;
  if (dy > 4 && r.bottom > innerHeight - 100) przewinDo(scrollY + dy, { natychmiast: czyMniejRuchu() });
}

/** Klucz idempotencji dla formularzy */
export const nowyKlucz = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
