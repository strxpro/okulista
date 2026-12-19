"use client";

import { useEffect, type RefObject } from "react";
import { squircle } from "@/lib/squircle";

/*
 * Narożniki squircle dla zdjęcia, pigułek i pola (klasa .nl-sq, promień z --r). Kontur pola to <svg className="nl-kontur"><path/></svg>
 * jako dziecko. Do czasu pomiaru CSS rysuje zwykły promień, więc nic nie skacze. klucz = zmiana widoku (nowe elementy).
 */
export function useKsztalt(ref: RefObject<HTMLElement | null>, klucz?: string) {
  useEffect(() => {
    const korzen = ref.current;
    if (!korzen) return;
    const tnij = (el: HTMLElement) => {
      const w = el.offsetWidth,
        h = el.offsetHeight;
      if (!w || !h) return;
      const d = squircle(w, h, parseFloat(getComputedStyle(el).getPropertyValue("--r")) || 24);
      el.style.clipPath = `path("${d}")`;
      el.querySelector(":scope > .nl-kontur path")?.setAttribute("d", d);
    };
    const ro = new ResizeObserver((es) => es.forEach((e) => tnij(e.target as HTMLElement)));
    const lista = korzen.matches(".nl-sq") ? [korzen] : Array.from(korzen.querySelectorAll<HTMLElement>(".nl-sq"));
    lista.forEach((el) => {
      tnij(el);
      ro.observe(el);
    });
    return () => ro.disconnect();
  }, [ref, klucz]);
}