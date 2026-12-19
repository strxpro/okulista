import { przewinDo } from "@/lib/przewijanie";
import { czyMniejRuchu } from "@/lib/ruch";
import { KLUCZ_TEKSTU } from "./tekst";

/*
 * Zmiana wielkości tekstu bez przeładowania. Atrybut na <html> przestawia --tekst, a przeglądarka raz przelicza układ.
 * Miejsce czytania zostaje: przed zmianą bierzemy element treści, który stoi w strefie czytania (38% wysokości ekranu,
 * potem obok), a po zmianie przewijamy o tyle, o ile odjechał, więc ten sam wiersz zostaje w tym samym miejscu ekranu.
 * Ruch na komputerze: jedno przejście widoku (View Transitions), czyli dwa zdjęcia ekranu na karcie graficznej. Stary
 * obraz rośnie i gaśnie, nowy dorasta do pełnej wielkości od punktu czytania; pigułki menu, dolny pasek i kropla czatu
 * przechodzą osobno, w miejscu (tekst.css nadaje im nazwy tylko na czas przejścia). Żadna klatka nie liczy układu od nowa.
 * Telefon: bez przejścia widoku (patrz niżej). Mniej ruchu albo karta w tle: zmiana od razu, z tym samym pilnowaniem miejsca.
 */
const sluchacze = new Set<() => void>();
const powiadom = () => sluchacze.forEach((f) => f());
let przejscie = 0;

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
let zegarCelu = 0;
export const celTekstu = () => cel ?? czyDuzyTekst();

function zmien(duzy: boolean) {
  const H = document.documentElement;
  /* na samej górze strona zostaje na górze; niżej wiersz pod wzrokiem zostaje na swoim miejscu */
  const k = scrollY > 2 ? kotwica() : null;
  if (k && H.hasAttribute("data-aa")) H.style.setProperty("--aa-y", `${Math.round(k.top)}px`);
  nadaj(duzy);
  if (k?.el.isConnected) {
    const d = k.el.getBoundingClientRect().top - k.top;
    if (Math.abs(d) >= 1) przewinDo(scrollY + d, { natychmiast: true });
  }
  powiadom();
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
  if (o.cicho || czyMniejRuchu() || document.hidden) {
    cel = null;
    H.removeAttribute("data-aa-cel");
    zmien(duzy);
    return;
  }
  /* Telefon (albo przeglądarka bez przejść): znacznik rusza w najbliższej klatce, na karcie graficznej, a przeliczenie
     układu idzie dwie klatki później. Znacznik jedzie dalej, choć procesor liczy, a tekst zmienia się jednym krokiem.
     Przejście widoku na telefonie kazałoby czekać na dwa zdjęcia ekranu, zanim cokolwiek drgnie. */
  if (matchMedia("(pointer: coarse)").matches || typeof document.startViewTransition !== "function") {
    H.setAttribute("data-aa-cel", duzy ? "duzy" : "zwykly");
    clearTimeout(zegarCelu);
    zegarCelu = window.setTimeout(() => H.removeAttribute("data-aa-cel"), 560);
    const czeka = cel !== null;
    cel = duzy;
    if (!czeka)
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const na = cel;
          cel = null;
          if (na !== null && na !== czyDuzyTekst()) zmien(na);
        }),
      );
    return;
  }
  H.setAttribute("data-aa", duzy ? "duzy" : "zwykly");
  const t = document.startViewTransition(() => zmien(duzy));
  /* przejście pominięte (np. inne przejście w toku): zmiana i tak zaszła w zmien(), bez błędu w konsoli */
  t.ready.catch(() => {});
  const nr = ++przejscie;
  const sprzatnij = () => {
    /* szybkie drugie kliknięcie pomija pierwsze przejście: sprząta dopiero ostatnie */
    if (nr !== przejscie) return;
    H.removeAttribute("data-aa");
    H.style.removeProperty("--aa-y");
  };
  t.finished.then(sprzatnij, sprzatnij);
}