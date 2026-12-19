"use client";

import type { MouseEvent, ReactNode } from "react";
import { PrzyciskLink } from "@/components/ui/przycisk";
import { rejestr, szyna } from "@/lib/szyna";

/**
 * "Wszystkie nowości": galeria ustawia filtr nowości i sama przewija do siebie (szyna "galeria:filtruj").
 * Zanim galeria się zarejestruje (albo bez JS) to zwykły link do #oprawki z teleportem.
 */
export function WszystkieNowosci({ etykieta, ikona, children }: { etykieta: string; ikona: ReactNode; children: ReactNode }) {
  const klik = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!rejestr.galeria || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    szyna.emit("galeria:filtruj", { nowosci: true });
  };
  return (
    <PrzyciskLink href="#oprawki" tele={etykieta} rozmiar="maly" ikona={ikona} onClick={klik}>
      {children}
    </PrzyciskLink>
  );
}
