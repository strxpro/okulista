import type { NarzedzieAsystenta } from "@/lib/szyna";
import { bez, czyDaneZdrowia, wytnijLinieZdrowia } from "./wspolne";

/*
 * Ogólne narzędzia asystenta panelu: działają na tym, co jest na ekranie (przyciski, pola, zakładki), więc asystent
 * pomaga od razu, nawet gdy ekran panelu nie dał własnych narzędzi. Panel może dodać swoje przez
 * rejestr.czat.zamontujWPanelu(el, { narzedzia }) (mają pierwszeństwo przed tymi).
 * Cel wskazuje atrybut data-asystent="nazwa" albo widoczny napis / etykieta.
 * Dane o zdrowiu: czytaj_ekran wycina linie z mocami i wynikami, wpisz odmawia takich wartości.
 */
const KLIKALNE = 'button, a[href], [role="button"], [role="tab"], [role="switch"], [role="menuitem"], [role="option"], summary, label';
const POLA = "input:not([type=hidden]):not([type=password]), textarea, select";

function widoczny(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.closest(".cz, [inert], [aria-hidden=true]")) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const s = getComputedStyle(el);
  return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05;
}

function napis(el: Element): string {
  const h = el as HTMLElement;
  return (h.getAttribute("aria-label") || h.innerText || h.textContent || h.getAttribute("title") || "").replace(/\s+/g, " ").trim();
}

function etykietaPola(el: HTMLElement): string {
  const id = el.id;
  const l = (id && document.querySelector(`label[for="${CSS.escape(id)}"]`)) || el.closest("label");
  return (
    el.getAttribute("aria-label") ||
    (l ? napis(l) : "") ||
    el.getAttribute("placeholder") ||
    el.getAttribute("name") ||
    ""
  )
    .replace(/\s+/g, " ")
    .trim();
}

function korzen(k: HTMLElement | null): ParentNode {
  return k ?? document;
}

/** Element po data-asystent albo po napisie (najpierw dokładnie, potem fragment). */
export function znajdz(cel: unknown, selektor: string, k: HTMLElement | null): HTMLElement | null {
  const q = bez(cel).trim();
  if (!q) return null;
  const R = korzen(k);
  const poAtr = Array.from(R.querySelectorAll<HTMLElement>("[data-asystent]")).filter(widoczny);
  const a = poAtr.find((e) => bez(e.dataset.asystent) === q) ?? poAtr.find((e) => bez(e.dataset.asystent).includes(q));
  if (a) return a;
  const lista = Array.from(R.querySelectorAll(selektor)).filter(widoczny);
  const tekst = (e: HTMLElement) => bez(selektor === POLA ? etykietaPola(e) : napis(e));
  return lista.find((e) => tekst(e) === q) ?? lista.find((e) => tekst(e).startsWith(q)) ?? lista.find((e) => q.length > 2 && tekst(e).includes(q)) ?? null;
}

/* wartość jak z klawiatury: React widzi zmianę */
function ustawWartosc(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, v: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const set = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  el.focus({ preventScroll: true });
  if (set) set.call(el, v);
  else el.value = v;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

export function narzedziaPanelu(kontener: () => HTMLElement | null): Record<string, NarzedzieAsystenta> {
  return {
    kliknij: {
      opis: "Klika na ekranie panelu przycisk, zakładkę, przełącznik albo link. cel: nazwa z listy kontrolek w danych ekranu albo widoczny napis.",
      parametry: { type: "object", properties: { cel: { type: "string" } }, required: ["cel"] },
      cel: (a) => znajdz(a.cel, KLIKALNE, kontener()),
      krok: (a) => `Klikam: ${String(a.cel ?? "").slice(0, 60)}`,
      wykonaj(a) {
        const el = znajdz(a.cel, KLIKALNE, kontener());
        if (!el) return { blad: `Nie widzę na ekranie: ${String(a.cel ?? "")}. Sprawdź listę kontrolek albo przewiń.` };
        if (el instanceof HTMLButtonElement && el.disabled) return { blad: "Ten przycisk jest teraz nieaktywny." };
        el.click();
        return { klikniete: napis(el).slice(0, 80) || String(a.cel) };
      },
    },
    wpisz: {
      opis: "Wpisuje wartość w pole na ekranie panelu (wyszukiwarka, formularz) albo wybiera opcję z listy. Bez danych o zdrowiu.",
      parametry: {
        type: "object",
        properties: { pole: { type: "string", description: "etykieta pola albo nazwa z listy kontrolek" }, wartosc: { type: "string" } },
        required: ["pole", "wartosc"],
      },
      cel: (a) => znajdz(a.pole, POLA, kontener()),
      krok: (a) => `Wpisuję w pole: ${String(a.pole ?? "").slice(0, 60)}`,
      wykonaj(a) {
        const v = String(a.wartosc ?? "").slice(0, 300);
        if (czyDaneZdrowia(v)) return { blad: "Danych o zdrowiu nie wpisuję. Niech zrobi to uprawniona osoba." };
        const el = znajdz(a.pole, POLA, kontener());
        if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement))
          return { blad: `Nie widzę pola: ${String(a.pole ?? "")}.` };
        if (el instanceof HTMLSelectElement) {
          const o = Array.from(el.options).find((x) => bez(x.text) === bez(v) || bez(x.value) === bez(v)) ?? Array.from(el.options).find((x) => bez(x.text).includes(bez(v)));
          if (!o) return { blad: "Nie ma takiej opcji.", opcje: Array.from(el.options).map((x) => x.text).slice(0, 20) };
          ustawWartosc(el, o.value);
          return { wybrano: o.text };
        }
        if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
          const chce = !/^(nie|no|false|0|off)$/i.test(v.trim());
          if (el.checked !== chce) el.click();
          return { zaznaczone: el.checked };
        }
        ustawWartosc(el, v);
        return { wpisano: etykietaPola(el) || String(a.pole) };
      },
    },
    czytaj_ekran: {
      opis: "Czyta, co jest teraz na ekranie panelu (nagłówki, liczby, wiersze list, komunikaty). Użyj, zanim odpowiesz o danych z ekranu.",
      parametry: { type: "object", properties: {} },
      wykonaj() {
        const k = kontener() ?? document.querySelector<HTMLElement>("main") ?? document.body;
        return { ekran: wytnijLinieZdrowia(tekstEkranu(k)).slice(0, 3800) };
      },
    },
  };
}

function tekstEkranu(k: HTMLElement): string {
  const linie: string[] = [];
  const wid = (e: Element) => widoczny(e) && e.getBoundingClientRect().bottom > 0 && e.getBoundingClientRect().top < innerHeight * 1.6;
  for (const e of Array.from(k.querySelectorAll("h1, h2, h3, h4, [role=status], [role=alert], tr, li, dt, dd, p, [data-asystent-tekst]"))) {
    if (!wid(e) || e.closest(".cz")) continue;
    if (e.matches("li, p") && e.querySelector("li, p, tr")) continue;
    const t = napis(e);
    if (t && t.length > 1 && !linie.includes(t)) linie.push(t.slice(0, 220));
    if (linie.length > 120) break;
  }
  return linie.join("\n");
}

/** Kontekst ekranu panelu dla modelu: adres, tytuł, widoczne kontrolki (nazwy do kliknij/wpisz). Bez danych o zdrowiu. */
export function kontekstPanelu(k: HTMLElement | null): string {
  const R = korzen(k);
  const kontrolki: string[] = [];
  for (const e of Array.from(R.querySelectorAll<HTMLElement>("[data-asystent]"))) {
    if (widoczny(e)) kontrolki.push(`${e.dataset.asystent}`);
  }
  for (const e of Array.from(R.querySelectorAll(KLIKALNE)).filter(widoczny)) {
    const t = napis(e).slice(0, 40);
    if (t && !kontrolki.includes(t)) kontrolki.push(t);
    if (kontrolki.length > 70) break;
  }
  const pola = Array.from(R.querySelectorAll(POLA))
    .filter(widoczny)
    .map((e) => etykietaPola(e))
    .filter(Boolean)
    .slice(0, 20);
  const czesci = [
    `Ekran panelu: ${document.title.replace(/\s*\|.*$/, "")} (${location.pathname}${location.search}).`,
    kontrolki.length ? `Kontrolki na ekranie: ${kontrolki.join(" | ")}.` : "",
    pola.length ? `Pola: ${pola.join(" | ")}.` : "",
  ];
  return wytnijLinieZdrowia(czesci.filter(Boolean).join("\n"));
}
