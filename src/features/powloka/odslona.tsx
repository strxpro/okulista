"use client";

import { useEffect, useRef, type ComponentPropsWithoutRef, type ElementType, type RefObject } from "react";
import { odslona, type TypOdslony } from "./odslony";

/*
 * Odsłony tekstu dla innych funkcji (powłoka sama dobiera je dla nagłówków sekcji, leadów i krótkich tytułów).
 * Trzy sposoby, od najprostszego:
 *   1. atrybut na dowolnym elemencie (także w komponencie serwera):
 *        <h2 className="naglowek" data-odslona="socz">...</h2>
 *        <p className="lead" data-odslona="kur" data-odslona-tempo=".8">...</p>
 *      data-odslona="brak" wyłącza automatyczną odsłonę, data-bez-odslony wyłącza ją dla całego bloku.
 *   2. komponent:  <Odslona jak="tab" as="h3" className="tab">Wolny termin</Odslona>
 *   3. hook:       const ref = useRef<HTMLHeadingElement>(null); useOdslona(ref, "ost");
 * ost = Ostrość (duże nagłówki), kur = Kurtyna (opisy), tab = Tablica (do 32 znaków), socz = Soczewka (tytuły sekcji).
 * Odsłona startuje, gdy element wjeżdża na ekran; element widoczny już przy wejściu na stronę stoi od razu
 * (chyba że odrazu). Przy mniejszym ruchu wszystko stoi. Tekst po odsłonie wraca do pierwotnych węzłów.
 */
export function useOdslona<T extends HTMLElement>(ref: RefObject<T | null>, jak: TypOdslony, o: { tempo?: number; odrazu?: boolean } = {}) {
  const { tempo, odrazu } = o;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return odslona(el, jak, { tempo, odrazu });
  }, [ref, jak, tempo, odrazu]);
}

type OdslonaProps<E extends ElementType> = {
  jak: TypOdslony;
  as?: E;
  tempo?: number;
  odrazu?: boolean;
} & Omit<ComponentPropsWithoutRef<E>, "as">;

export function Odslona<E extends ElementType = "p">({ jak, as, tempo, odrazu, children, ...reszta }: OdslonaProps<E>) {
  const ref = useRef<HTMLElement>(null);
  useOdslona(ref, jak, { tempo, odrazu });
  const Tag: ElementType = as ?? "p";
  return (
    <Tag {...reszta} ref={ref} data-odslona="brak">
      {children}
    </Tag>
  );
}
