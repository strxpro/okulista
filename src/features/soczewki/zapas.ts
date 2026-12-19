import { dodajDni } from "@/lib/czas";
import type { Okres, Soczewka } from "./katalog";

/*
 * Ile pudełek i na jak długo (czyste funkcje, ten sam rachunek w przeglądarce i na serwerze).
 * Miesiąc liczymy jako 30 dni noszenia: 30 soczewek jednodniowych, 2 dwutygodniowe albo 1 miesięczna na oko.
 * Jednakowe moce w obu oczach: jedno pudełko może służyć obu oczom. Różne: każde oko ma swoje pudełka.
 */
export const MIESIACE = [1, 3, 6, 12] as const;
export type Miesiace = (typeof MIESIACE)[number];

const DNI: Record<Okres, number> = { jednodniowe: 1, dwutygodniowe: 14, miesieczne: 30 };
const NA_MIESIAC: Record<Okres, number> = { jednodniowe: 30, dwutygodniowe: 2, miesieczne: 1 };
/** najwyżej tyle pudełek w jednej rezerwacji */
export const MAKS_PUDELEK = 20;

export type Zapas = {
  /** soczewek w pudełku */
  sztuk: number;
  /** pudełek razem */
  ile: number;
  /** pudełek na jedno oko; null = wspólne dla obu oczu */
  naOko: number | null;
  /** na ile dni noszenia wystarczy */
  dni: number;
};

/** Zapas na tyle miesięcy albo null, gdy pudełek nie da się tak podzielić. `sztuki`: wielkości opakowań, które są w ofercie. */
export function policzZapas(s: Pick<Soczewka, "okres">, sztuki: readonly number[], miesiace: Miesiace, jednakowe: boolean): Zapas | null {
  const trzeba = NA_MIESIAC[s.okres] * miesiace;
  let wybrany: Zapas | null = null;
  for (const sztuk of sztuki) {
    const naOko = jednakowe ? null : Math.ceil(trzeba / sztuk);
    const ile = naOko === null ? Math.ceil((2 * trzeba) / sztuk) : 2 * naOko;
    if ((ile * sztuk) / 2 !== trzeba || ile > MAKS_PUDELEK) continue;
    if (wybrany && wybrany.ile <= ile) continue;
    wybrany = { sztuk, ile, naOko: naOko ?? (ile % 2 === 0 ? ile / 2 : null), dni: trzeba * DNI[s.okres] };
  }
  return wybrany;
}

/** Najkrótszy możliwy zapas (do zdania, dlaczego krótszego nie ma). */
export const najkrotszy = (s: Pick<Soczewka, "okres">, sztuki: readonly number[], jednakowe: boolean): Miesiace | null =>
  MIESIACE.find((m) => policzZapas(s, sztuki, m, jednakowe)) ?? null;

export type PlanPrzypomnienia = { koniec: string; wyslijDnia: string; mozna: boolean };
/** Koniec = dzień zamówienia + dni zapasu; wysyłka tydzień wcześniej. Gdy wypada dziś albo wcześniej: mozna = false. */
export function planPrzypomnienia(dzis: string, dni: number): PlanPrzypomnienia {
  const koniec = dodajDni(dzis, dni);
  const wyslijDnia = dodajDni(koniec, -7);
  return { koniec, wyslijDnia, mozna: wyslijDnia > dzis };
}