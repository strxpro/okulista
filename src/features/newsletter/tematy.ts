/* Tematy newslettera (przeglądarka i serwer). Nazwy po polsku dla panelu i pliku CSV; strona ma własne w src/i18n/newsletter.ts. */
import { TEMATY_NEWSLETTERA, type TematNewslettera } from "@/lib/typy-wspolne";

export const TEMATY = TEMATY_NEWSLETTERA;
export type Temat = TematNewslettera;
export const NAZWY_TEMATOW: Record<Temat, string> = {
  oprawki: "Nowe oprawki",
  salony: "Nowości w salonach",
  oferty: "Oferty",
  badanie: "Przypomnienie o badaniu wzroku",
};