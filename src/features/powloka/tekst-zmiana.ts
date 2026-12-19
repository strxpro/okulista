import { przewinDo } from "@/lib/przewijanie";
import { czyMniejRuchu } from "@/lib/ruch";
import { KLUCZ_TEKSTU } from "./tekst";

/*
 * Zmiana wielkości tekstu bez przeładowania. Atrybut na <html> przestawia --tekst, a przeglądarka raz przelicza układ.
 * Miejsce czytania zostaje: przed zmianą bierzemy element treści, który stoi w strefie czytania (38% wysokości ekranu,
 * potem obok), a po zmianie przewijamy o tyle, o ile odjechał, więc ten sam wiersz zostaje w tym samym miejscu ekranu.
 * Animujemy tylko tekst w polu widzenia. Duże zdjęcia i płótna pozostają na miejscu.
 */
const sluchacze = new Set<() => void>();
const powiadom = () => sluchacze.forEach((f) => f());
const animacje = new Set<Animation>();

export const czyDuzyTekst = () => document.documentElement.getAttribute("data-tekst") === "duzy";

function zapamietany(): boolean | null {
  try {
    const v = localStorage.getItem(KLUCZ_TEKSTU);
    return v === null ? null : v === "duzy";
  } catch {
    return null;
  }
}

function nadaj(duzy: boolean) {
  const H = document.documentElement;
  if (duzy) H.setAttribute("data-tekst", "duzy");
  else H.removeAttribute("data-tekst");
}

/** wybór z innej karty: od razu, bez ruchu */
function zInnejKarty(e: StorageEvent) {
  if (e.key === KLUCZ_TEKSTU) ustawTekst(e.newValue === "duzy", { cicho: true, bezZapisu: true });
}

/** Dla useSyncExternalStore: stan żyje na <html>, a nie w Reakcie (skrypt w <head> ustawia go przed hydratacją). */
export function sluchajTekstu(fn: () => void) {
  if (!sluchacze.size) addEventListener("storage", zInnejKarty);
  sluchacze.add(fn);
  return () => {
    sluchacze.delete(fn);
    if (!sluchacze.size) removeEventListener("storage", zInnejKarty);
  };
}

/** Tryb dev: Strict Mode montuje drugi raz i zdejmuje z <html> atrybuty, których nie ma w JSX. W produkcji nic nie robi. */
export function przywrocTekst() {
  const z = zapamietany();
  if (z !== null && z !== czyDuzyTekst()) {
    nadaj(z);
    powiadom();
  }
}

type Kotwica = { el: Element; top: number };

/** element treści w strefie czytania: najgłębszy pod punktem, ale nie cała sekcja ani tło */
function kotwica(): Kotwica | null {
  const W = innerWidth,
    H = innerHeight,
    tresc = document.querySelector("main"),
    stopka = document.querySelector("footer");
  for (const fy of [0.38, 0.5, 0.27, 0.62, 0.16, 0.76]) {
    for (const el of document.elementsFromPoint(W / 2, H * fy)) {
      if (!tresc?.contains(el) && !stopka?.contains(el)) continue;
      const r = el.getBoundingClientRect();
      if (!r.height || r.height > H * 0.6) continue;
      return { el, top: r.top };
    }
  }
  return null;
}

/** wybór, który czeka na klatkę (telefon): kolejne stuknięcie liczy się od niego, nie od stanu na <html> */
let cel: boolean | null = null;
let klatka = 0;
export const celTekstu = () => cel ?? czyDuzyTekst();

function widocznyTekst() {
  const pola: { el: HTMLElement; rozmiar: number; top: number }[] = [];
  for (const blok of document.querySelectorAll<HTMLElement>("main > section, footer, .cz-okno[data-widac], .pw-menu, .pw-dol")) {
    const r = blok.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight || !r.height) continue;
    for (const el of blok.querySelectorAll<HTMLElement>("h1,h2,h3,h4,p,legend,label,button:not(.pw-aa),a,small,li")) {
      if (el.closest("[inert], [hidden], .kn-sc2-hasla, .nl-foto-m, .op-oprawka") || el.parentElement?.closest("button,a,p,label,li")) continue;
      const rect = el.getBoundingClientRect();
      if (!rect.height || rect.bottom < 0 || rect.top > innerHeight || rect.height > 260) continue;
      pola.push({ el, rozmiar: parseFloat(getComputedStyle(el).fontSize), top: rect.top });
      if (pola.length >= 42) return pola;
    }
  }
  return pola;
}

function zmien(duzy: boolean, ruch = false) {
  animacje.forEach((a) => a.cancel());
  animacje.clear();
  const pola = ruch ? widocznyTekst() : [];
  /* na samej górze strona zostaje na górze; niżej wiersz pod wzrokiem zostaje na swoim miejscu */
  const k = scrollY > 2 ? kotwica() : null;

  nadaj(duzy);
  if (k?.el.isConnected) {
    const d = k.el.getBoundingClientRect().top - k.top;
    if (Math.abs(d) >= 1) przewinDo(scrollY + d, { natychmiast: true });
  }
  powiadom();
  // Zmiana układu jest jednorazowa. Rozmiar i pozycja między stanami zmieniają się na warstwie tekstu.
  const pomiary = pola.map(({ el, rozmiar, top }) => ({
    el, skala: rozmiar / parseFloat(getComputedStyle(el).fontSize),
    dy: Math.max(-40, Math.min(40, top - el.getBoundingClientRect().top)),
  }));
  for (const { el, skala, dy } of pomiary) {
    if (skala === 1 && Math.abs(dy) < 1) continue;
    const a = el.animate([
      { scale: String(skala), translate: `0 ${dy}px`, transformOrigin: el.matches("button,a") ? "center" : "left top" },
      { scale: "1", translate: "0 0", transformOrigin: el.matches("button,a") ? "center" : "left top" },
    ], { duration: 340, easing: "cubic-bezier(.22,.75,.22,1)" });
    animacje.add(a);
    a.onfinish = () => animacje.delete(a);
  }
}

export function ustawTekst(duzy: boolean, o: { cicho?: boolean; bezZapisu?: boolean } = {}) {
  if (!o.bezZapisu)
    try {
      localStorage.setItem(KLUCZ_TEKSTU, duzy ? "duzy" : "zwykly");
    } catch {
      /* prywatne okno bez pamięci: wybór działa do końca wizyty */
    }
  if (celTekstu() === duzy) return;
  const H = document.documentElement;
  cancelAnimationFrame(klatka);
  if (o.cicho || czyMniejRuchu() || document.hidden) {
    cel = null;
    H.removeAttribute("data-aa-cel");
    zmien(duzy);
    return;
  }
  cel = duzy;
  H.setAttribute("data-aa-cel", duzy ? "duzy" : "zwykly");
  klatka = requestAnimationFrame(() => {
    klatka = requestAnimationFrame(() => {
      cel = null;
      if (duzy !== czyDuzyTekst()) zmien(duzy, true);
      H.removeAttribute("data-aa-cel");
    });
  });
}
