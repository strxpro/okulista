import { TZDate } from "@date-fns/tz";
import { addDays, format, getISODay, parseISO } from "date-fns";
import { STREFA } from "./typy-wspolne";

/*
 * Czas salonów: wszystko liczymy w strefie Europe/Warsaw, niezależnie od strefy serwera i przeglądarki.
 * Data = "YYYY-MM-DD", godzina = "G:MM" albo "GG:MM", znacznik = ISO 8601.
 * UWAGA (hydratacja): "teraz" różni się między serwerem a przeglądarką. Komponent, który pokazuje coś zależnego
 * od bieżącej chwili (otwarte teraz, dzisiejsze terminy), liczy to po zamontowaniu (useZamontowany) albo dostaje
 * wynik z serwera w propsach.
 */
export function teraz(): TZDate {
  return new TZDate(Date.now(), STREFA);
}

/** dzisiejsza data w Polsce: "2026-12-15" */
export function dzisiaj(): string {
  return format(teraz(), "yyyy-MM-dd");
}

/** "2026-12-15" -> TZDate o północy w Polsce */
export function dataPl(data: string): TZDate {
  const d = parseISO(data);
  return new TZDate(d.getFullYear(), d.getMonth(), d.getDate(), STREFA);
}

export function dodajDni(data: string, n: number): string {
  return format(addDays(dataPl(data), n), "yyyy-MM-dd");
}

/** 1 = poniedziałek ... 7 = niedziela */
export function dzienTygodnia(data: string): number {
  return getISODay(dataPl(data));
}

/** "9:45" -> 585 (minuty od północy) */
export function minuty(godzina: string): number {
  const [g, m] = godzina.split(":").map(Number);
  return g * 60 + m;
}

/** bieżąca godzina w Polsce w minutach od północy */
export function minutyTeraz(): number {
  const t = teraz();
  return t.getHours() * 60 + t.getMinutes();
}

/** znacznik czasu teraz (ISO, UTC) do pól utworzono/zmieniono */
export function znacznik(): string {
  return new Date().toISOString();
}

/** Wielkanoc (niedziela) w danym roku, algorytm Meeusa/Jonesa/Butchera. */
export function wielkanoc(rok: number): string {
  const a = rok % 19,
    b = Math.floor(rok / 100),
    c = rok % 100,
    d = Math.floor(b / 4),
    e = b % 4,
    f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30,
    i = Math.floor(c / 4),
    k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7,
    m = Math.floor((a + 11 * h + 22 * l) / 451),
    n = h + l - 7 * m + 114;
  const miesiac = Math.floor(n / 31),
    dzien = (n % 31) + 1;
  return `${rok}-${String(miesiac).padStart(2, "0")}-${String(dzien).padStart(2, "0")}`;
}

/** Ustawowe dni wolne w Polsce w danym roku (z Wigilią od 2025). */
export function swieta(rok: number): { data: string; pl: string; en: string; it: string }[] {
  const w = wielkanoc(rok);
  const s = (md: string) => `${rok}-${md}`;
  return [
    { data: s("01-01"), pl: "Nowy Rok", en: "New Year's Day", it: "Capodanno" },
    { data: s("01-06"), pl: "Trzech Króli", en: "Epiphany", it: "Epifania" },
    { data: w, pl: "Wielkanoc", en: "Easter Sunday", it: "Pasqua" },
    { data: dodajDni(w, 1), pl: "Poniedziałek Wielkanocny", en: "Easter Monday", it: "Lunedì dell'Angelo" },
    { data: s("05-01"), pl: "Święto Pracy", en: "Labour Day", it: "Festa dei lavoratori" },
    { data: s("05-03"), pl: "Święto Konstytucji 3 Maja", en: "Constitution Day", it: "Festa della Costituzione" },
    { data: dodajDni(w, 49), pl: "Zielone Świątki", en: "Pentecost", it: "Pentecoste" },
    { data: dodajDni(w, 60), pl: "Boże Ciało", en: "Corpus Christi", it: "Corpus Domini" },
    { data: s("08-15"), pl: "Wniebowzięcie NMP", en: "Assumption Day", it: "Ferragosto" },
    { data: s("11-01"), pl: "Wszystkich Świętych", en: "All Saints' Day", it: "Ognissanti" },
    { data: s("11-11"), pl: "Święto Niepodległości", en: "Independence Day", it: "Festa dell'Indipendenza" },
    { data: s("12-24"), pl: "Wigilia", en: "Christmas Eve", it: "Vigilia di Natale" },
    { data: s("12-25"), pl: "Boże Narodzenie", en: "Christmas Day", it: "Natale" },
    { data: s("12-26"), pl: "Drugi dzień świąt", en: "Boxing Day", it: "Santo Stefano" },
  ];
}
