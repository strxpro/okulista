"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import { bezKlatki, wKlatce, type Zadanie } from "@/lib/klatka";
import { ustawLenis } from "@/lib/przewijanie";
import { czyMniejRuchu, czyMyszka } from "@/lib/ruch";

/**
 * Płynny scroll strony (Lenis) z ustawieniami z rozpiski: lerp .088, wheelMultiplier .9, kółko płynne,
 * dotyk natywny (syncTouch false). Tylko komputer z myszką i bez prefers-reduced-motion.
 * Warstwy nad stroną (lista w czacie, podgląd, wyniki lupy) dostają atrybut data-lenis-prevent: kółko nigdy nie rusza strony.
 * Pola i listy w treści strony (textarea, wybór oprawek) dostają data-wlasny-scroll: zatrzymują kółko tylko wtedy, gdy
 * naprawdę mają co przewijać. data-lenis-prevent na krótkim polu "Wiadomość" zatrzymywało całą stronę.
 */
const maCoPrzewijac = (n: HTMLElement) => (n.tagName === "TEXTAREA" || n.hasAttribute("data-wlasny-scroll")) && n.scrollHeight > n.clientHeight + 1;

export function PlynnyScroll() {
  useEffect(() => {
    if (czyMniejRuchu() || !czyMyszka()) return;
    const l = new Lenis({
      lerp: 0.088,
      wheelMultiplier: 0.9,
      smoothWheel: true,
      syncTouch: false,
      autoRaf: false,
      anchors: false,
      prevent: maCoPrzewijac,
    });
    /* Lenis jedzie we wspólnej klatce (lib/klatka.ts) jako pierwszy: strona staje w nowym miejscu, zanim ktokolwiek ją
       zmierzy. Własną pętlę Lenis zaczyna w startRaf przy każdym ruchu kółka i scrollTo; tu ta sama chwila zamawia klatkę. */
    let swiezy = true;
    const trwa = () => (l as unknown as { isAnimating: boolean }).isAnimating; /* to samo pytanie, którym Lenis sam ciągnie pętlę */
    const krok: Zadanie = {
      przed: (t) => {
        if (swiezy) l.time = t - 1000 / 60;
        l.raf(t);
        swiezy = !trwa();
        if (!swiezy) wKlatce(krok);
      },
    };
    Object.assign(l, { startRaf: () => wKlatce(krok) });
    ustawLenis(l);
    return () => {
      bezKlatki(krok);
      ustawLenis(null);
      l.destroy();
    };
  }, []);
  return null;
}
