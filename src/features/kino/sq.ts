import { squircle } from "@/lib/squircle";

/*
 * Gładkie narożniki (squircle) dla zwykłych bloków bez szkła, jak .sq w rozpisce (demos.js, gladko):
 * clip-path liczony z rozmiaru i zmiennej --r, przeliczany przy każdej zmianie rozmiaru.
 * Do czasu pomiaru CSS rysuje zwykły promień (border-radius), więc nic nie skacze.
 */
const ro =
  typeof ResizeObserver === "undefined"
    ? null
    : new ResizeObserver((es) => {
        for (const e of es) tnij(e.target as HTMLElement);
      });

function tnij(el: HTMLElement) {
  const w = el.offsetWidth,
    h = el.offsetHeight;
  if (!w || !h) return;
  const r = parseFloat(getComputedStyle(el).getPropertyValue("--r")) || 28;
  el.style.clipPath = `path("${squircle(w, h, r)}")`;
  el.setAttribute("data-sq", "");
}

/** Przycina elementy (jeden albo wszystkie pasujące do selektora w korzeniu). Zwraca sprzątanie. */
export function gladko(korzen: HTMLElement, selektor?: string): () => void {
  const lista = selektor ? Array.from(korzen.querySelectorAll<HTMLElement>(selektor)) : [korzen];
  lista.forEach((el) => {
    tnij(el);
    ro?.observe(el);
  });
  return () => lista.forEach((el) => ro?.unobserve(el));
}
