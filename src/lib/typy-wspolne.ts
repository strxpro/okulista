/*
 * Stałe i proste typy wspólne dla przeglądarki i serwera (bez zod, bez Node). Schematy danych są w src/server/typy.ts
 * (komponent klienta może z nich brać same typy: import type { Oprawka } from "@/server/typy").
 */

export const SALONY = ["skoczow", "wapienica"] as const;
export type SalonId = (typeof SALONY)[number];

/** usługi: pierwsze trzy można zarezerwować na stronie, reszta tylko w panelu */
export const USLUGI = ["badanie", "soczewki", "przymiarka", "odbior", "regulacja"] as const;
export type UslugaId = (typeof USLUGI)[number];
export const USLUGI_NA_STRONIE = ["badanie", "soczewki", "przymiarka"] as const satisfies readonly UslugaId[];

export const NAZWY_USLUG: Record<UslugaId, { pl: string; en: string; it: string }> = {
  badanie: { pl: "Badanie wzroku", en: "Eye exam", it: "Esame della vista" },
  soczewki: { pl: "Dobór soczewek", en: "Contact lens fitting", it: "Applicazione lenti a contatto" },
  przymiarka: { pl: "Przymiarka oprawek", en: "Frame fitting", it: "Prova montature" },
  odbior: { pl: "Odbiór okularów", en: "Glasses pickup", it: "Ritiro occhiali" },
  regulacja: { pl: "Regulacja oprawek", en: "Frame adjustment", it: "Regolazione montatura" },
};

/** sloty wizyt co 45 minut (jak w rozpisce): 10 w tygodniu, 5 w sobotę */
export const GODZINY_WIZYT = ["9:00", "9:45", "10:30", "11:15", "12:00", "12:45", "13:30", "14:15", "15:00", "15:45"] as const;
export const GODZINY_WIZYT_SOBOTA = GODZINY_WIZYT.slice(0, 5);
export const DLUGOSC_WIZYTY_MIN = 45;

/** kolekcje w magazynie danych (pliki dane/<nazwa>.json) */
export const KOLEKCJE = [
  "oprawki",
  "salony",
  "wolne",
  "wizyty",
  "zapytania",
  "zamowienia",
  "magazyn",
  "zamowienia_hurt",
  "klienci",
  "pracownicy",
  "ustawienia",
  "zdarzenia",
  "historia",
  "telegram",
  "przypomnienia",
  "newsletter",
] as const;
export type Kolekcja = (typeof KOLEKCJE)[number];

/** tematy newslettera "Bądź na bieżąco" (nazwy: src/features/newsletter/tematy.ts i src/i18n/newsletter.ts) */
export const TEMATY_NEWSLETTERA = ["oprawki", "salony", "oferty", "badanie"] as const;
export type TematNewslettera = (typeof TEMATY_NEWSLETTERA)[number];

/* ---------- panel: obszary, role, uprawnienia ---------- */
export const OBSZARY = ["wizyty", "magazyn", "zamowienia", "klienci", "wzrok", "statystyki", "ustawienia", "pracownicy"] as const;
export type Obszar = (typeof OBSZARY)[number];
export const NAZWY_OBSZAROW: Record<Obszar, string> = {
  wizyty: "Wizyty",
  magazyn: "Magazyn",
  zamowienia: "Zamówienia",
  klienci: "Klienci",
  wzrok: "Dane o wzroku",
  statystyki: "Statystyki",
  ustawienia: "Ustawienia",
  pracownicy: "Pracownicy",
};

/** 0 = nie widzi, 1 = widzi, 2 = widzi i edytuje */
export type Poziom = 0 | 1 | 2;
export type Dostep = "widzi" | "edytuje";
export const POZIOM: Record<Dostep, Poziom> = { widzi: 1, edytuje: 2 };

export const ROLE = ["wlasciciel", "optometrysta", "sprzedawca", "recepcja"] as const;
export type Rola = (typeof ROLE)[number];

export const OPIS_ROL: Record<Rola, { nazwa: string; opis: string; prawa: Record<Obszar, Poziom> }> = {
  wlasciciel: {
    nazwa: "Właściciel",
    opis: "Wszystko, także konta pracowników i ustawienia.",
    prawa: { wizyty: 2, magazyn: 2, zamowienia: 2, klienci: 2, wzrok: 2, statystyki: 2, ustawienia: 2, pracownicy: 2 },
  },
  optometrysta: {
    nazwa: "Optometrysta",
    opis: "Wizyty i karty klientów razem z wynikami badań.",
    prawa: { wizyty: 2, magazyn: 1, zamowienia: 0, klienci: 2, wzrok: 2, statystyki: 0, ustawienia: 0, pracownicy: 0 },
  },
  sprzedawca: {
    nazwa: "Sprzedawca",
    opis: "Sprzedaż, magazyn i zamówienia. Bez danych o wzroku.",
    prawa: { wizyty: 1, magazyn: 2, zamowienia: 2, klienci: 1, wzrok: 0, statystyki: 1, ustawienia: 0, pracownicy: 0 },
  },
  recepcja: {
    nazwa: "Recepcja",
    opis: "Kalendarz wizyt i kontakt z klientami.",
    prawa: { wizyty: 2, magazyn: 0, zamowienia: 0, klienci: 1, wzrok: 0, statystyki: 0, ustawienia: 0, pracownicy: 0 },
  },
};

/** strefa czasowa salonów: wszystkie daty i godziny liczymy w niej */
export const STREFA = "Europe/Warsaw";
