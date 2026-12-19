import "server-only";
import { baza } from "@/server/baza";
import { dodajDni, dzisiaj } from "@/lib/czas";
import { SALONY, type SalonId } from "@/lib/typy-wspolne";
import type { Salon, Wizyta } from "@/server/typy";
import { granicaRezerwacji, kalendarzSalonu, stanDnia, zajetosc, type KalendarzSalonu, type KontekstSalonu, type StanDnia } from "../dostepnosc";

/*
 * Wolne terminy liczone na serwerze z magazynu danych (salony, wolne, ustawienia, wizyty).
 * Do przeglądarki idą tylko wolne/zajęte sloty, nigdy dane osób z wizyt.
 */
export type DaneSalonow = {
  dzis: string;
  jutro: string;
  granica: string;
  salony: readonly Salon[];
  konteksty: Record<SalonId, KontekstSalonu>;
};

/** Konteksty obu salonów. wizyty: można podać świeżą listę (np. pod blokadą zapisu). */
export async function daneSalonow(wizyty?: readonly Wizyta[]): Promise<DaneSalonow> {
  const [salony, wolne, ustawienia, w] = await Promise.all([
    baza.czytaj("salony"),
    baza.czytaj("wolne"),
    baza.czytaj("ustawienia"),
    wizyty ? Promise.resolve(wizyty) : baza.czytaj("wizyty"),
  ]);
  const dzis = dzisiaj();
  const granica = granicaRezerwacji(dzis, ustawienia.miesiaceWizyt);
  const konteksty = {} as Record<SalonId, KontekstSalonu>;
  for (const id of SALONY) {
    const salon = salony.find((s) => s.id === id);
    if (!salon) continue;
    konteksty[id] = { salon, wolne, ustawienia, zajete: zajetosc(w, id), dzis, granica };
  }
  return { dzis, jutro: dodajDni(dzis, 1), granica, salony, konteksty };
}

/** Dni z wolnymi godzinami (API GET /api/wizyty/wolne). */
export function dniSalonu(d: DaneSalonow, salon: SalonId, od: string, ile: number): StanDnia[] {
  const k = d.konteksty[salon];
  if (!k) return [];
  const start = od < d.jutro ? d.jutro : od;
  const wynik: StanDnia[] = [];
  for (let i = 0, data = start; i < ile && data <= d.granica; i++, data = dodajDni(data, 1)) wynik.push(stanDnia(data, k));
  return wynik;
}

export type KalendarzStartowy = {
  dzis: string;
  jutro: string;
  granica: string;
  salony: Record<SalonId, KalendarzSalonu>;
};

/** Cały zakres rezerwacji obu salonów w zwartym zapisie (props sekcji Wizyta, kilka kB). */
export async function kalendarzStartowy(): Promise<KalendarzStartowy> {
  const d = await daneSalonow();
  const salony = {} as Record<SalonId, KalendarzSalonu>;
  for (const id of SALONY) {
    const k = d.konteksty[id];
    salony[id] = k ? kalendarzSalonu(k, d.jutro) : { od: d.jutro, dni: [] };
  }
  return { dzis: d.dzis, jutro: d.jutro, granica: d.granica, salony };
}
