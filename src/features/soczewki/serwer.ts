import "server-only";
import { connection } from "next/server";
import { baza } from "@/server/baza";
import type { Magazyn, PozycjaMagazynu } from "@/server/typy";
import { idPozycji, SOCZEWKI } from "./katalog";
import { pozycjeKatalogu, WERSJA_KATALOGU } from "./pozycje";

/*
 * Soczewki z katalogu jako pozycje magazynu (cena, stan i widoczność zmienia salon w panelu).
 * Magazyn zapisany przed powstaniem katalogu dostaje brakujące pozycje raz (pole magazyn.katalogSoczewek), a trzy dawne
 * pozycje "Soczewki jednodniowe / dwutygodniowe / miesięczne" schodzą ze strony, ale zostają w magazynie.
 */
export type CenaSoczewek = { cena: number; zdjecie?: string };
export type CennikSoczewek = Record<string, CenaSoczewek>;

const DAWNE = new Set(["soczewki-jednodniowe", "soczewki-dwutygodniowe", "soczewki-miesieczne"]);

function dosiej(m: Magazyn) {
  if ((m.katalogSoczewek ?? 0) >= WERSJA_KATALOGU) return;
  const sa = new Set(m.pozycje.map((p) => p.id));
  for (const p of m.pozycje) if (DAWNE.has(p.id)) p.naStronie = false;
  m.pozycje.push(...pozycjeKatalogu().filter((p) => !sa.has(p.id)));
  m.katalogSoczewek = WERSJA_KATALOGU;
}

/** Pozycje magazynu z soczewkami z katalogu, które są teraz na stronie. */
export async function pozycjeSoczewek(): Promise<PozycjaMagazynu[]> {
  let m = await baza.czytaj("magazyn");
  if ((m.katalogSoczewek ?? 0) < WERSJA_KATALOGU) {
    try {
      m = await baza.zmien("magazyn", (d) => {
        dosiej(d);
        return d;
      });
    } catch (e) {
      console.warn("[soczewki] nie udało się dopisać katalogu do magazynu:", e instanceof Error ? e.message : e);
      return pozycjeKatalogu();
    }
  }
  const nasze = new Set(SOCZEWKI.flatMap((s) => s.opakowania.map((o) => idPozycji(s, o.sztuk))));
  return m.pozycje.filter((p) => p.naStronie && nasze.has(p.id));
}

/** Cennik dla przeglądarki: id pozycji -> cena i (kiedyś) własne zdjęcie salonu. */
export async function pobierzCennikSoczewek(): Promise<CennikSoczewek> {
  await connection();
  return Object.fromEntries((await pozycjeSoczewek()).map((p) => [p.id, { cena: p.cena, ...(p.zdjecie ? { zdjecie: p.zdjecie } : {}) }]));
}