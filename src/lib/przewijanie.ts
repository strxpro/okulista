import type Lenis from "lenis";

/*
 * Jedno miejsce dla przewijania strony. Lenis (płynne kółko myszy) żyje tylko na komputerze z myszką i bez
 * prefers-reduced-motion; na dotyku i przy ograniczonym ruchu działa zwykły, natywny scroll.
 * Instancję tworzy <PlynnyScroll/> w layoucie strony. Funkcje niżej działają w obu trybach.
 */
let lenis: Lenis | null = null;
const sluchacze = new Set<(y: number) => void>();

export function ustawLenis(l: Lenis | null) {
  lenis = l;
}

/** Instancja Lenis albo null (dotyk, mniej ruchu, panel). Np. dla GSAP ScrollTrigger: lenis.on("scroll", ScrollTrigger.update). */
export function pobierzLenis(): Lenis | null {
  return lenis;
}

/** Przewiń do y (px od góry dokumentu). natychmiast = bez animacji. */
export function przewinDo(y: number, o: { natychmiast?: boolean; czas?: number } = {}) {
  const cel = Math.max(0, Math.round(y));
  if (lenis) {
    lenis.scrollTo(cel, { immediate: !!o.natychmiast, force: true, duration: o.czas, lock: false });
    if (o.natychmiast) window.scrollTo(0, cel);
    return;
  }
  window.scrollTo({ top: cel, behavior: o.natychmiast ? "instant" : "smooth" });
}

/** Zatrzymaj przewijanie strony (otwarta lupa, podgląd oprawek, czat na telefonie, preloader). */
export function zatrzymajPrzewijanie() {
  lenis?.stop();
  document.documentElement.classList.add("stop");
}

export function wznowPrzewijanie() {
  document.documentElement.classList.remove("stop");
  lenis?.start();
}

/** Subskrypcja pozycji przewijania (działa z Lenis i bez). Zwraca funkcję wypisania. */
export function naPrzewijanie(fn: (y: number) => void): () => void {
  if (sluchacze.size === 0) window.addEventListener("scroll", rozeslij, { passive: true });
  sluchacze.add(fn);
  return () => {
    sluchacze.delete(fn);
    if (sluchacze.size === 0) window.removeEventListener("scroll", rozeslij);
  };
}
function rozeslij() {
  const y = window.scrollY;
  for (const fn of sluchacze) fn(y);
}
