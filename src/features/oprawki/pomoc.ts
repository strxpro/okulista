import { czyMniejRuchu, EXPO, clamp } from "@/lib/ruch";
import { squircle } from "@/lib/squircle";

/* Drobne pomocnicze dla galerii (tylko przeglądarka). */

export const klatka = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/** gładkie narożniki (squircle) dla kart, które powstają w locie: jedna obserwacja rozmiaru dla wszystkich */
let ro: ResizeObserver | null = null;
export function gladz(el: HTMLElement | null) {
  if (!el || typeof ResizeObserver === "undefined") return;
  ro ??= new ResizeObserver((es) =>
    es.forEach((e) => {
      const t = e.target as HTMLElement,
        w = t.offsetWidth,
        h = t.offsetHeight;
      if (w && h) t.style.clipPath = `path("${squircle(w, h, parseFloat(getComputedStyle(t).getPropertyValue("--r")) || 26)}")`;
    }),
  );
  ro.observe(el);
}
export function puscGladz(el: HTMLElement | null) {
  if (el && ro) ro.unobserve(el);
}

/** kafel siatki albo taśmy jako źródło podglądu: gaśnie pod zdjęciem i wraca łagodnie, zanim zdjęcie na nim usiądzie */
export const chowaj = (f: HTMLElement) => (on: boolean) => {
  f.getAnimations().forEach((a) => {
    if (a.id === "chowaj") a.cancel();
  });
  if (czyMniejRuchu()) {
    f.style.visibility = on ? "hidden" : "";
    return;
  }
  if (on) {
    const a = f.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: "linear", fill: "forwards", id: "chowaj" });
    a.finished.then(
      () => {
        f.style.visibility = "hidden";
      },
      () => undefined,
    );
  } else {
    f.style.visibility = "";
    f.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 140, easing: "linear", fill: "backwards", id: "chowaj" });
  }
};

/**
 * Lupa podskakuje przy każdym filtrze, za pierwszym razem mówi, co potrafi ("Tu znajdziesz wszystko").
 * Lupę znajdujemy po atrybucie data-lupa (powłoka), zapasowo po #lupa. Gdy lupa jest schowana albo otwarta, nic nie robimy.
 */
let dymek = false;
export function podskokLupy(napis: string) {
  /* [data-lupa] mogą mieć też inne elementy (każdy otwiera lupę), więc najpierw przycisk w samej lupie */
  const lupa = document.querySelector<HTMLElement>("#lupa [data-lupa]") ?? document.querySelector<HTMLElement>("[data-lupa]") ?? document.getElementById("lupa");
  if (!lupa || !lupa.offsetWidth || lupa.getAttribute("aria-expanded") === "true" || lupa.closest("[hidden],[inert]")) return;
  const r = lupa.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) return;
  if (!czyMniejRuchu()) {
    lupa.getAnimations().forEach((a) => {
      if (a.id === "podskok") a.cancel();
    });
    lupa.animate(
      [
        { scale: "1", translate: "0 0", easing: EXPO },
        { scale: "1.17", translate: "0 -10px", offset: 0.22, easing: EXPO },
        { scale: ".95", translate: "0 2px", offset: 0.46, easing: EXPO },
        { scale: "1.04", translate: "0 -3px", offset: 0.66, easing: EXPO },
        { scale: ".99", translate: "0 0", offset: 0.84, easing: EXPO },
        { scale: "1", translate: "0 0" },
      ],
      { duration: 620, id: "podskok" },
    );
  }
  if (dymek) return;
  dymek = true;
  const b = document.createElement("div");
  b.className = "op-lupa-dymek";
  b.setAttribute("role", "status");
  b.textContent = napis;
  document.body.append(b);
  const w = b.offsetWidth,
    h = b.offsetHeight,
    cx = r.left + r.width / 2,
    L = clamp(cx - w / 2, 12, innerWidth - w - 12);
  Object.assign(b.style, { left: `${L}px`, top: `${r.top - h - 16}px` });
  b.style.setProperty("--x", `${cx - L}px`);
  const reduced = czyMniejRuchu();
  if (!reduced) b.animate([{ opacity: 0, transform: "translateY(10px) scale(.6)" }, { opacity: 1, transform: "none" }], { duration: 560, delay: 120, easing: EXPO, fill: "backwards" });
  window.setTimeout(() => {
    if (reduced) {
      b.remove();
      return;
    }
    b.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(6px) scale(.92)" }], { duration: 320, easing: EXPO, fill: "forwards" }).finished.then(
      () => b.remove(),
      () => b.remove(),
    );
  }, 2120);
}
