import type { Trojka } from "@/i18n/slownik";
import type { SalonId, UslugaId } from "@/lib/typy-wspolne";

/* Dane, które sekcje wizyty dostają z serwera (bez danych osobowych). */
export type SalonMaly = {
  id: SalonId;
  nazwa: string;
  miasto: string;
  miastoMiejscownik: Trojka;
  telefon: string;
  ulica: string;
  kod: string;
};

export type OprawkaMala = {
  id: string;
  nazwa: string;
  linia: string;
  cena: number;
  stan: Record<SalonId, number>;
  /** słowa do wyszukiwania w wyborze oprawek */
  slowa: string;
  kolory: { slug: string; nazwa: Trojka }[];
  /** zdjęcie od bota Telegram (zdjecieKafla w src/lib/galeria.ts); brak = zdjęcie z pracowni */
  foto?: { pliki: string[] };
};

export type UslugaStrony = Extract<UslugaId, "badanie" | "soczewki" | "przymiarka">;

/** Prostokąt na ekranie (DOMRect pasuje), skąd leci zdjęcie do listy kontaktu. */
export type Prostokat = { left: number; top: number; width: number; height: number };
