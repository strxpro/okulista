"use client";

import { useEffect, useRef } from "react";
import { useSlowa } from "@/i18n/klient";
import { slowaPowloki } from "@/i18n/powloka";
import { slowaWspolne } from "@/i18n/wspolne";
import { bezKlatki, przewiniecie, wKlatce, type Zadanie } from "@/lib/klatka";
import { pobierzLenis } from "@/lib/przewijanie";
import { clamp } from "@/lib/ruch";
import { stanStrony, useMagazyn } from "@/lib/szyna";
import { cn } from "@/lib/utils";

/*
 * Pasek przewijania (pasek() z ruch.js): szklana pigułka na prawej krawędzi, bez toru. Pojawia się przy przewijaniu
 * i gdy mysz podejdzie do prawej krawędzi. Złapana albo wskazana pokazuje nazwę miejsca; ciągnięcie przewija od razu.
 * Systemowy pasek strony jest ukryty w powloka.css (html), więc nic nie skacze, gdy strona staje (html.stop).
 *
 * Ciągnięcie: strona idzie o tyle, o ile ruszył palec, licząc od miejsca, w którym stała przy złapaniu, a nie wprost
 * z położenia uchwytu. Gdy w trakcie zmieni się wysokość strony (coś się doczytało) albo okna (pasek adresu), liczymy
 * dalej od bieżącego miejsca: piksel palca to kilkanaście pikseli strony, więc inaczej strona przeskakiwała o ekran.
 * Palec prowadzą zdarzenia dotyku, a nie wskaźnika: Safari potrafi w środku ruchu odwołać wskaźnik (pointercancel).
 */
const M = 10,
  UH = 84,
  /** tyle palec może drgnąć, zanim pasek ruszy */
  LUZ = 3;

type Chwyt = {
  /** numer dotyku; -1: mysz */
  id: number;
  /** palec: teraz i w punkcie, od którego liczymy */
  f: number;
  f0: number;
  /** strona: w punkcie, od którego liczymy, dokąd ma dojechać i gdzie ją ostatnio postawiliśmy */
  y0: number;
  cel: number;
  jest: number;
  /** wysokość dokumentu i okna, dla których to policzono */
  sh: number;
  ih: number;
  ruszyl: boolean;
  puszczony: boolean;
  /** czas ostatniej klatki */
  n: number;
};

export function Pasek() {
  const s = useSlowa(slowaPowloki);
  const w = useSlowa(slowaWspolne);
  const wejscie = useMagazyn(stanStrony, (x) => x.wejscie);
  const P = useRef<HTMLDivElement>(null);
  const U = useRef<HTMLSpanElement>(null);
  const N = useRef<HTMLSpanElement>(null);
  const nazwy = useRef<Record<string, string>>({});
  useEffect(() => {
    nazwy.current = { ...w.sekcje, newsletter: s.newsletter };
  }, [w, s]);

  useEffect(() => {
    const p = P.current,
      u = U.current,
      n = N.current;
    if (!p || !u || !n) return;
    const H = document.documentElement;
    let zeg = 0,
      drag: Chwyt | null = null,
      nad = false,
      petla = 0,
      nazwa = "",
      sekcje: HTMLElement[] = [];
    const maks = () => Math.max(1, H.scrollHeight - innerHeight),
      tor = () => Math.max(1, innerHeight - 2 * M - UH),
      trzyma = () => !!drag && !drag.puszczony;
    const gdzie = () => {
      let t = "";
      for (const el of sekcje) if (el.getBoundingClientRect().top < innerHeight * 0.45) t = nazwy.current[el.id] ?? "";
      return t;
    };
    /* pomiary (wspólna klatka: faza czytania) i zapisy osobno; ostatnia wysokość strony służy też pokaz() przy przewijaniu */
    const pm = { y: 0, m: 1, t: 1, nazwa: null as string | null };
    const mierz = () => {
      /* złapany uchwyt stoi pod palcem, a strona go dogania */
      pm.y = drag ? drag.cel : przewiniecie();
      pm.m = maks();
      pm.t = tor();
      pm.nazwa = p.classList.contains("nazwa") ? gdzie() : null;
    };
    const maluj = () => {
      const y = M + clamp(pm.y / pm.m) * pm.t;
      u.style.transform = `translate3d(0,${y.toFixed(1)}px,0)`;
      if (pm.nazwa !== null) {
        if (pm.nazwa !== nazwa) n.textContent = nazwa = pm.nazwa;
        n.style.transform = `translate3d(0,${(y + UH / 2).toFixed(1)}px,0) translateY(-50%)`;
      }
    };
    const rysuj = () => {
      mierz();
      maluj();
    };
    const zadanie: Zadanie = { czytaj: mierz, pisz: maluj };
    const plan = () => {
      if (!drag) wKlatce(zadanie);
    };
    const schowaj = () => {
      if (drag || nad) {
        zeg = window.setTimeout(schowaj, 600);
        return;
      }
      p.classList.remove("on", "nazwa");
    };
    const pokaz = () => {
      if (H.classList.contains("stop") || pm.m < 40) return;
      p.classList.add("on");
      clearTimeout(zeg);
      zeg = window.setTimeout(schowaj, 1100);
    };
    const zNazwa = () => {
      sekcje = Array.from(document.querySelectorAll<HTMLElement>("[data-sekcja][id]"));
      p.classList.add("nazwa");
      nazwa = "";
      plan();
    };
    const przewin = () => {
      pokaz();
      plan();
    };
    const ruchMyszy = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && !drag && e.clientX > innerWidth - 36) przewin();
    };
    const wejdz = (e: PointerEvent) => {
      if (e.pointerType === "touch" || drag?.puszczony) return;
      nad = true;
      zNazwa();
      pokaz();
    };
    const wyjdz = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      nad = false;
      if (!drag) p.classList.remove("nazwa");
      pokaz();
    };

    const postaw = (y: number) => {
      const lenis = pobierzLenis();
      if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
      else scrollTo({ top: y, behavior: "instant" });
    };
    /* jedno przewinięcie na klatkę; dopóki palec stoi, strona stoi co do piksela, także złapana w rozpędzie */
    const prowadz = (teraz: number) => {
      petla = 0;
      const d = drag;
      if (!d) return;
      const dt = clamp((teraz - d.n) / 1000, 0, 0.05),
        sh = H.scrollHeight,
        ih = innerHeight,
        m = maks(),
        y = scrollY;
      d.n = teraz;
      if (sh !== d.sh || ih !== d.ih) {
        /* coś doczytało się wyżej, a przeglądarka sama przesunęła stronę, żeby treść została na miejscu: idziemy za nią */
        const kotwica = sh !== d.sh && Math.abs(y - d.jest) > 1 ? y - d.jest : 0;
        d.jest += kotwica;
        d.y0 = d.cel = clamp(d.cel + kotwica, 0, m);
        d.f0 = d.f;
        d.sh = sh;
        d.ih = ih;
      }
      if (d.ruszyl) d.cel = clamp(d.y0 + ((d.f - d.f0) / tor()) * m, 0, m);
      const r = d.cel - d.jest;
      /* palec: strona płynnie dogania uchwyt, bo piksel palca to kilkanaście pikseli strony; mysz prowadzi wprost */
      d.jest = d.id < 0 || Math.abs(r) < 0.5 ? d.cel : d.jest + r * (1 - Math.exp(-dt * 30));
      if (Math.abs(y - d.jest) > 0.5) postaw(d.jest);
      rysuj();
      if (d.puszczony && d.jest === d.cel) drag = null;
      else petla = requestAnimationFrame(prowadz);
    };
    const zlap = (id: number, f: number) => {
      const y = scrollY;
      drag = { id, f, f0: f, y0: y, cel: y, jest: y, sh: H.scrollHeight, ih: innerHeight, ruszyl: false, puszczony: false, n: performance.now() };
      bezKlatki(zadanie);
      p.classList.add("ciagnie");
      p.classList.toggle("palec", id >= 0);
      zNazwa();
      pokaz();
      if (!petla) petla = requestAnimationFrame(prowadz);
    };
    const jedz = (f: number) => {
      const d = drag;
      if (!d) return;
      d.f = f;
      if (d.ruszyl) return;
      const r = f - d.f0,
        luz = d.id < 0 ? 0 : LUZ;
      if (Math.abs(r) <= luz) return;
      /* pierwszy ruch zaczyna się od zera: bez skoku o luz (Android potrafi oddać go jednym dużym krokiem) */
      d.ruszyl = true;
      if (luz) d.f0 = f - Math.sign(r);
    };
    const pusc = () => {
      if (!drag || drag.puszczony) return;
      drag.puszczony = true;
      p.classList.remove("ciagnie", "palec");
      nad = false;
      p.classList.remove("nazwa");
      pokaz();
    };

    /* mysz i pióro */
    const lap = (e: PointerEvent) => {
      if (e.button || e.pointerType === "touch") return;
      e.preventDefault();
      u.setPointerCapture(e.pointerId);
      zlap(-1, e.clientY);
    };
    const ciagnij = (e: PointerEvent) => {
      if (drag?.id === -1 && !drag.puszczony) jedz(e.clientY);
    };
    const puscMysz = () => {
      if (drag?.id === -1) pusc();
    };
    /* palec */
    const moj = (e: TouchEvent) => Array.from(e.changedTouches).find((t) => t.identifier === drag?.id);
    const dotknij = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
      if (trzyma()) return;
      const t = e.changedTouches[0];
      zlap(t.identifier, t.clientY);
    };
    const wiedz = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
      const t = moj(e);
      if (t && trzyma()) jedz(t.clientY);
    };
    const odejmij = (e: TouchEvent) => {
      if (moj(e)) pusc();
    };
    /* strona dojeżdża jeszcze chwilę po puszczeniu: nowe dotknięcie albo kółko od razu ją przejmuje */
    const przejmij = (e: Event) => {
      if (drag?.puszczony && !u.contains(e.target as Node)) drag = null;
    };

    const stop = new AbortController(),
      o = { signal: stop.signal };
    addEventListener("scroll", przewin, { passive: true, ...o });
    addEventListener("resize", plan, o);
    addEventListener("pointermove", ruchMyszy, { passive: true, ...o });
    addEventListener("touchstart", przejmij, { passive: true, capture: true, ...o });
    addEventListener("wheel", przejmij, { passive: true, capture: true, ...o });
    addEventListener("blur", () => {
      pusc();
      nad = false;
      p.classList.remove("on", "nazwa");
    }, o);
    u.addEventListener("pointerenter", wejdz, o);
    u.addEventListener("pointerleave", wyjdz, o);
    u.addEventListener("pointerdown", lap, o);
    u.addEventListener("pointermove", ciagnij, o);
    u.addEventListener("pointerup", puscMysz, o);
    u.addEventListener("pointercancel", puscMysz, o);
    u.addEventListener("lostpointercapture", puscMysz, o);
    u.addEventListener("touchstart", dotknij, { passive: false, ...o });
    u.addEventListener("touchmove", wiedz, { passive: false, ...o });
    u.addEventListener("touchend", odejmij, o);
    u.addEventListener("touchcancel", odejmij, o);
    rysuj();
    return () => {
      stop.abort();
      bezKlatki(zadanie);
      cancelAnimationFrame(petla);
      clearTimeout(zeg);
    };
  }, []);

  return (
    <div ref={P} className={cn("pw-pasek", wejscie && "schowane")} aria-hidden="true">
      <span ref={N} className="pw-nazwa" />
      <span ref={U} className="pw-uchwyt" data-wlasny-kursor>
        <i />
      </span>
    </div>
  );
}
