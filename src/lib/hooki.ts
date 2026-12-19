"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { bezKlatki, wKlatce, type Zadanie } from "@/lib/klatka";
import { czyDotyk } from "@/lib/ruch";
import { stanStrony } from "@/lib/szyna";

/* ---------- media queries bez błędów hydratacji (na serwerze zawsze wartość domyślna) ---------- */
function useMedia(zapytanie: string, naSerwerze: boolean): boolean {
  return useSyncExternalStore(
    (zmiana) => {
      const m = window.matchMedia(zapytanie);
      m.addEventListener("change", zmiana);
      return () => m.removeEventListener("change", zmiana);
    },
    () => window.matchMedia(zapytanie).matches,
    () => naSerwerze,
  );
}

/** true, gdy użytkownik prosi o mniej ruchu (prefers-reduced-motion). Wtedy: bez przejazdów, bez paralaksy, od razu stan końcowy. */
export function useReduced(): boolean {
  return useMedia("(prefers-reduced-motion: reduce)", false);
}

/** true na komputerze z myszką (hover + precyzyjny wskaźnik). Kursor, blask od kursora, Lenis. */
export function useMyszka(): boolean {
  return useMedia("(hover: hover) and (pointer: fine)", false);
}

/** true na telefonie i tablecie (palec); ta sama granica co czyDotyk() w ruch.ts. Na serwerze false. */
export function useDotyk(): boolean {
  return useMedia("(pointer: coarse)", false);
}

/** Szerokość ekranu poniżej progu (np. 900). Na serwerze false: układ mobilny dopasowuj w CSS, nie w JS, jeśli się da. */
export function useWaskiEkran(prog = 900): boolean {
  return useMedia(`(max-width: ${prog - 0.02}px)`, false);
}

/** Czy element jest (prawie) na ekranie. margines jak rootMargin w IntersectionObserver. */
export function useNaEkranie<T extends Element>(ref: RefObject<T | null>, margines = "80px"): boolean {
  const [widac, setWidac] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => setWidac(es[es.length - 1].isIntersecting), { rootMargin: margines });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, margines]);
  return widac;
}

/** Klatka dla useWidoczny: sama funkcja (pisze) albo pomiary osobno (czytaj) i zapisy (pisz). */
export type KlatkaWidoczna = ((t: number) => void) | { czytaj?: (t: number) => void; pisz: (t: number) => void };

/**
 * Pętla rysowania tylko wtedy, gdy element jest na ekranie (whenSeen z rozpiski).
 * useWidoczny(ref, (t) => { ... }) : klatka dostaje czas z requestAnimationFrame. Najświeższa funkcja jest zawsze używana.
 * Jedzie we wspólnej klatce (lib/klatka.ts): funkcja tylko pisze, a pomiary idą do { czytaj, pisz }.
 */
export function useWidoczny<T extends Element>(ref: RefObject<T | null>, klatka: KlatkaWidoczna, margines = "80px") {
  const fn = useRef(klatka);
  useEffect(() => {
    fn.current = klatka;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const dotyk = czyDotyk();
    let on = false;
    /* pod otwartą kartą oprawki strona stoi: telefon rysuje tylko zdjęcie z karty. Na dotyku stoi też pod szukaniem,
       więc okno rośnie i lista odpowiada bez czekania na 3D pod mgłą */
    const stoi = () => {
      const s = stanStrony.pobierz();
      return s.podglad || (s.lupa && dotyk);
    };
    const zadanie: Zadanie = {
      czytaj: (t) => {
        const k = fn.current;
        if (on && typeof k !== "function" && k.czytaj && !stoi()) k.czytaj(t);
      },
      pisz: (t) => {
        if (!on) return;
        const k = fn.current;
        if (!stoi()) (typeof k === "function" ? k : k.pisz)(t);
        wKlatce(zadanie);
      },
    };
    const io = new IntersectionObserver(
      (es) => {
        const bylo = on;
        on = es[es.length - 1].isIntersecting;
        if (on && !bylo) wKlatce(zadanie);
        else if (!on) bezKlatki(zadanie);
      },
      { rootMargin: margines },
    );
    io.observe(el);
    return () => {
      on = false;
      bezKlatki(zadanie);
      io.disconnect();
    };
  }, [ref, margines]);
}

/** Wartość dostępna dopiero po hydratacji (np. data z zegara klienta). Na serwerze i w pierwszym renderze: false. */
export function useZamontowany(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}
