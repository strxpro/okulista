import type { Kolekcja } from "@/lib/typy-wspolne";
import type { DaneKolekcji } from "@/server/typy";
import { dzisiaj } from "@/lib/czas";
import { seedOprawki } from "./oprawki";
import { seedSalony, seedTelegram, seedUstawienia, seedWolne } from "./podstawowe";
import { seedKlienci, seedMagazyn, seedWizyty, seedZamowienia, seedZamowieniaHurt, seedZapytania, seedZdarzenia } from "./dzialalnosc";
import { seedPracownicy } from "./pracownicy";

/*
 * Seed każdej kolekcji. Baza (src/server/baza.ts) woła go, gdy pliku dane/<kolekcja>.json nie ma
 * albo nie pasuje do schematu. Funkcja może dopisać seed swojej kolekcji tutaj (to jedyne miejsce, gdzie
 * seedy się spotykają; zmiany zgłoś w ARCH.md).
 */
export const SEEDY: { [K in Kolekcja]: () => DaneKolekcji[K] } = {
  oprawki: () => seedOprawki(dzisiaj()),
  salony: seedSalony,
  wolne: seedWolne,
  wizyty: () => seedWizyty(dzisiaj()),
  zapytania: () => seedZapytania(dzisiaj()),
  zamowienia: () => seedZamowienia(dzisiaj()),
  magazyn: seedMagazyn,
  zamowienia_hurt: () => seedZamowieniaHurt(dzisiaj()),
  klienci: () => seedKlienci(dzisiaj()),
  pracownicy: () => seedPracownicy(dzisiaj()),
  ustawienia: seedUstawienia,
  zdarzenia: () => seedZdarzenia(dzisiaj(), seedOprawki(dzisiaj())),
  historia: () => [],
  telegram: seedTelegram,
  przypomnienia: () => [],
  newsletter: () => [],
};
