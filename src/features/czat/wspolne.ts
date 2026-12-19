/*
 * Czat: typy i reguły wspólne dla przeglądarki i serwera (czysty plik, bez Node i bez Reacta).
 *
 * Wiadomości mają kształt OpenAI (Groq go przyjmuje): user, assistant (z tool_calls), tool (wynik narzędzia).
 * Narzędzia wykonuje przeglądarka (karty oprawek, terminy, filtry galerii), serwer tylko przekazuje ich opis do Groq.
 *
 * Dane o zdrowiu (moce szkieł, recepty, wyniki badań, choroby) nigdy nie idą do Groq: przeglądarka odpowiada na nie sama,
 * a serwer i tak wycina je z każdej treści przed wysłaniem (czyDaneZdrowia, wytnijDaneZdrowia).
 */
export type TrybCzatu = "strona" | "panel";

export type WywolanieNarzedzia = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type WiadomoscCzatu =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; tool_calls?: WywolanieNarzedzia[] }
  | { role: "tool"; tool_call_id: string; content: string };

/** Schemat parametrów narzędzia (JSON Schema, podzbiór używany przez Groq). */
export type SchematJson = {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
};

export type OpisNarzedzia = { name: string; description: string; parameters: SchematJson };

/** POST /api/czat */
export type ZapytanieCzatu = {
  tryb: TrybCzatu;
  jezyk: "pl" | "en" | "it";
  kontekst?: string;
  wiadomosci: WiadomoscCzatu[];
  narzedzia?: OpisNarzedzia[];
};
export type OdpowiedzCzatu = {
  wiadomosc: { role: "assistant"; content: string; tool_calls?: WywolanieNarzedzia[] };
  model: string;
};

/* ---------- limity (te same po obu stronach) ---------- */
export const LIMITY = {
  /** znaków w jednej wiadomości klienta (pole tekstowe ma 600, serwer przyjmuje do 800) */
  wiadomosc: 800,
  poleTekstowe: 600,
  /** ile wiadomości z historii idzie do Groq */
  historia: 36,
  /** znaków w wyniku narzędzia */
  wynikNarzedzia: 4000,
  /** znaków kontekstu strony / panelu */
  kontekst: 7000,
  /** całe pytanie przeglądarki czeka najwyżej tyle (serwer kończy wcześniej) */
  czasKlienta: 45_000,
} as const;

/* ---------- dane o zdrowiu ---------- */
/* moc szkła ze znakiem: -1,25  +0.50  −2,75  (ale nie numer telefonu ani data) */
const MOC = /(?:^|[\s(:=,;/])[+\-−–]\s?\d{1,2}(?:[.,]\d{1,2})(?![\d.,-])/;
/* liczba z dioptriami: 2 dpt, 1,5 dioptrii, 3 diopters, 2 diottrie */
const DIOPTRIE = /\d+(?:[.,]\d+)?\s*(?:dpt|dptr|dioptr|diopt|diottri)/i;
/* parametry z badania z liczbą tuż obok: sfera 2, cyl 0,75, oś 90, add +1,50, PD 62 */
const PARAMETRY = /\b(?:sfer\w*|sph|cyl|cylind\w*|o[śs]|axis|asse|pd|rozstaw\s+[źz]renic)\s*[:=]?\s*[+\-−]?\d|\badd\s*[:=]?\s*\+?\d[.,]\d/i;
/* recepta z mocami bez znaku: "recepta 1,25 i 1,50" */
const RECEPTA = /\b(?:recept\w*|prescri\w*|ricett\w*)[^\n]{0,40}\d[.,]\d{1,2}\b/i;
/* choroba albo leki w pierwszej osobie: "mam jaskrę", "I have glaucoma", "ho la cataratta" */
const OSOBA = /\b(?:mam|miałe[mś]|miała[mś]|choruj\w*|lecz\w*|biorę|przyjmuj\w*|i\s+have|i've|i\s+had|my|ho|soffro|prendo|mia|mio)\b/i;
const STAN =
  /\b(?:jaskr\w*|za[ćc]m\w*|astygmat\w*|kr[óo]tkowzr\w*|dalekowzr\w*|prezbiop\w*|zez\w*|keratokon\w*|cukrzyc\w*|nadci[śs]nieni\w*|zwyrodnien\w*|glaucoma|cataract\w*|astigmat\w*|myopi\w*|hyperopi\w*|presbyop\w*|diabet\w*|keratocon\w*|strabism\w*|macular|cataratt\w*|miopi\w*|ipermetrop\w*|maculopat\w*|degenerazion\w*)/i;

/** Czy tekst zawiera dane o zdrowiu (moce szkieł, recepta, wyniki, choroba w pierwszej osobie). */
export function czyDaneZdrowia(tekst: string): boolean {
  const t = tekst.normalize("NFC");
  if (MOC.test(t) || DIOPTRIE.test(t) || PARAMETRY.test(t) || RECEPTA.test(t)) return true;
  return OSOBA.test(t) && STAN.test(t);
}

export const ZAMIENNIK_ZDROWIA = "[dane o zdrowiu usunięte]";

/** Zastępuje całą wiadomość zamiennikiem, jeśli są w niej dane o zdrowiu (bezpieczniej niż wycinać kawałki). */
export function wytnijDaneZdrowia(tekst: string): string {
  return czyDaneZdrowia(tekst) ? ZAMIENNIK_ZDROWIA : tekst;
}

/**
 * Wycina dane o zdrowiu z dłuższego tekstu (wyniki narzędzi panelu, kontekst): każda linia z danymi o zdrowiu
 * znika w całości. Reszta zostaje, żeby asystent dalej wiedział, co jest na ekranie.
 */
export function wytnijLinieZdrowia(tekst: string): string {
  if (!czyDaneZdrowia(tekst)) return tekst;
  return tekst
    .split("\n")
    .map((l) => (czyDaneZdrowia(l) ? ZAMIENNIK_ZDROWIA : l))
    .join("\n");
}

/* ---------- tekst odpowiedzi ---------- */
/** Bez emoji, bez półpauz jako wtrąceń, bez nagłówków markdown. */
export function czyscTekst(s: string): string {
  return String(s || "")
    .replace(/\p{Extended_Pictographic}️?/gu, "")
    .replace(/\s+[—–]\s+/g, ", ")
    .replace(/[—–]/g, "-")
    .replace(/^#+\s*/gm, "")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

/** Ostatnia linia ">> A | B | C" to podpowiedzi następnego kroku: wyjmujemy je z tekstu. */
export function podzielOdpowiedz(s: string): { tekst: string; chipy: string[] } {
  const linie = czyscTekst(s).split("\n");
  let chipy: string[] = [];
  /* każdą linię ">>" wycinamy (model czasem powtarza całą odpowiedź), podpowiedzi bierzemy z ostatniej */
  for (let i = linie.length - 1; i >= 0; i--) {
    const m = linie[i].match(/^\s*(?:>>|»|&gt;&gt;)\s*(.*)$/);
    if (!m) continue;
    if (!chipy.length)
      chipy = m[1]
        .split("|")
        .map((q) => q.replace(/^[\s"„“']+|[\s"”'.]+$/g, ""))
        .map((q) => q.charAt(0).toUpperCase() + q.slice(1))
        .filter((q) => q.length > 1 && q.length < 60)
        .slice(0, 3);
    linie.splice(i, 1);
  }
  /* ten sam akapit dwa razy pod rząd zostaje raz */
  const akapity = linie
    .join("\n")
    .split(/\n{2,}/)
    .map((a) => a.trim())
    .filter((a, i, t) => a && a !== t[i - 1]);
  return { tekst: akapity.join("\n\n").trim(), chipy };
}

/** Bez ogonków i małymi literami, do porównań (nazwy oprawek, kolorów, salonów). */
export function bez(s: unknown): string {
  return String(s ?? "")
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}
