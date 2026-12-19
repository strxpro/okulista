import type { SalonId } from "@/lib/typy-wspolne";
import { minuty } from "@/lib/czas";
import { NAZWY_USLUG } from "@/lib/typy-wspolne";
import type { Wizyta, ZamowienieHurt, Zapytanie } from "@/server/typy";
import type { OprawkaPanelu, PozycjaPanelu, RezerwacjaPanelu, StanPanelu, StanySalonow, Zakladka } from "./typy";
import { AKTYWNA } from "./wspolne";

/* Liczby i listy wyliczane ze stanu panelu (odznaki, pulpit, alerty, raport). Czyste funkcje. */
export const usluga = (w: Pick<Wizyta, "usluga">) => NAZWY_USLUG[w.usluga].pl;
export const sumaStanu = (st: StanySalonow) => Object.values(st).reduce<number>((a, b) => a + (b ?? 0), 0);
export const stanW = (st: StanySalonow, s: SalonId) => st[s] ?? 0;

export function wizytyDnia(s: StanPanelu, data: string, salon: "oba" | SalonId = "oba"): Wizyta[] {
  return (s.wizyty ?? []).filter((w) => w.data === data && AKTYWNA(w.status) && (salon === "oba" || w.salon === salon)).sort((a, b) => minuty(a.godzina) - minuty(b.godzina) || a.salon.localeCompare(b.salon));
}
export const zeStrony = (w: Pick<Wizyta, "zrodlo" | "status">) => (w.zrodlo === "strona" || w.zrodlo === "czat") && w.status === "nowa";

/** oprawka (albo pozycja) kończy się w którymś z moich salonów */
export const konczySie = (st: StanySalonow, prog: number) => Object.values(st).some((v) => (v ?? 0) <= prog);
export const brakGdzies = (st: StanySalonow) => Object.values(st).some((v) => !v);

export function magazynAlarm(s: StanPanelu): { malo: OprawkaPanelu[]; brak: OprawkaPanelu[]; maloPoz: PozycjaPanelu[] } {
  const prog = s.automat?.prog ?? 2;
  const opr = (s.oprawki ?? []).filter((o) => o.aktywna);
  return {
    malo: opr.filter((o) => konczySie(o.stan, prog)),
    brak: opr.filter((o) => brakGdzies(o.stan)),
    maloPoz: (s.pozycje ?? []).filter((p) => konczySie(p.stan, prog)),
  };
}

export type Czekajace = { hurt: ZamowienieHurt[]; rezerwacje: RezerwacjaPanelu[]; zapytania: Zapytanie[]; razem: number };
export function czekajace(s: StanPanelu): Czekajace {
  const hurt = (s.hurt ?? []).filter((h) => h.status === "czeka"),
    rezerwacje = (s.rezerwacje ?? []).filter((r) => r.status === "nowe"),
    zapytania = (s.zapytania ?? []).filter((z) => z.status === "nowe");
  return { hurt, rezerwacje, zapytania, razem: hurt.length + rezerwacje.length + zapytania.length };
}

export const opisHurt = (h: ZamowienieHurt) => h.pozycje.map((p) => `${p.ilosc} × ${p.nazwa}`).join(", ");
export const opisRez = (r: RezerwacjaPanelu) => r.pozycje.map((p) => (p.ilosc > 1 ? `${p.ilosc} × ${p.nazwa}` : p.nazwa)).join(", ");

export function odznaki(s: StanPanelu, dzis: string): Partial<Record<Zakladka, number>> & { brak?: boolean } {
  const m = s.oprawki ? magazynAlarm(s) : null;
  return {
    wizyty: s.wizyty ? wizytyDnia(s, dzis).length : 0,
    magazyn: m ? m.malo.length : 0,
    brak: !!m?.brak.length,
    zamowienia: s.rezerwacje ? czekajace(s).razem : 0,
  };
}
