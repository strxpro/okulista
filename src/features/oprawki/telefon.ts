"use client";

import { useSyncExternalStore } from "react";

/*
 * Telefon w galerii: dotyk i wąsko albo (telefon poziomo) nisko. Tam nad siatką jest jedna linia zamiast paska filtrów,
 * licznika i punktu "i". Ten sam warunek jest w oprawki.css (szukaj "telefon w galerii"), żeby przed wczytaniem skryptu
 * nie mignął układ z komputera.
 */
export const TELEFON = "(pointer: coarse) and (max-width: 699px), (pointer: coarse) and (max-height: 500px)";

const sluchaj = (zmiana: () => void) => {
  const m = matchMedia(TELEFON);
  m.addEventListener("change", zmiana);
  return () => m.removeEventListener("change", zmiana);
};

export const useTelefon = () =>
  useSyncExternalStore(
    sluchaj,
    () => matchMedia(TELEFON).matches,
    () => false,
  );
