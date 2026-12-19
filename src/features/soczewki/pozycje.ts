import type { PozycjaMagazynu } from "@/server/typy";
import { idPozycji, producent, SOCZEWKI } from "./katalog";

/* Katalog soczewek jako pozycje magazynu (seed i dosiew do starszego magazynu). Ceny i stany są przykładowe. */
export const WERSJA_KATALOGU = 1;

export function pozycjeKatalogu(): PozycjaMagazynu[] {
  return SOCZEWKI.flatMap((s) =>
    s.opakowania.map((o) => ({
      id: idPozycji(s, o.sztuk),
      rodzaj: "soczewki" as const,
      nazwa: { pl: s.nazwa, en: s.nazwa, it: s.nazwa },
      producent: producent(s.producent).firma,
      opakowanie: `${o.sztuk} sztuk`,
      okres: s.okres,
      cena: o.cena,
      stan: { ...o.stan },
      dostawca: "Dostawca soczewek",
      naStronie: true,
    })),
  );
}