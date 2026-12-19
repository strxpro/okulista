"use client";

import { useCallback, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { sterujKropla, type Kropla } from "@/lib/kropla";
import { cn } from "@/lib/utils";
import { WarstwySzkla } from "./szklo";

/**
 * Kropla dla dowolnego kontenera (np. menu z linkami): const { idz } = useKropla(kontenerRef, kroplaRef);
 * idz(element) przesuwa kroplę pod element z rampą prędkości, idz(element, true) od razu, idz(null) chowa.
 */
export function useKropla(kontener: RefObject<HTMLElement | null>, kropla: RefObject<HTMLElement | null>) {
  const ster = useRef<Kropla | null>(null);
  useLayoutEffect(() => {
    if (!kontener.current || !kropla.current) return;
    const k = sterujKropla(kontener.current, kropla.current);
    ster.current = k;
    return () => {
      k.zniszcz();
      ster.current = null;
    };
  }, [kontener, kropla]);
  const idz = useCallback((t: HTMLElement | null, cicho = false) => ster.current?.idz(t, cicho), []);
  return { idz };
}

export type Opcja<T extends string> = { wartosc: T; etykieta: ReactNode; wylaczona?: boolean };

type ZakladkiProps<T extends string> = {
  opcje: readonly Opcja<T>[];
  wartosc: T | null;
  onZmiana: (v: T) => void;
  /** nazwa grupy dla czytników ekranu */
  etykieta: string;
  ciemne?: boolean;
  /** na wąskim ekranie zakładki wypełniają całą szerokość */
  rozciagnij?: boolean;
  className?: string;
};

/**
 * Zakładki ze szklaną kroplą (jak .tabs w rozpisce):
 *   <Zakladki etykieta="Salon" opcje={[{ wartosc: "skoczow", etykieta: "Skoczów" }, ...]} wartosc={salon} onZmiana={setSalon} />
 * Przyciski mają aria-pressed; strzałki lewo/prawo przechodzą między nimi.
 */
export function Zakladki<T extends string>({ opcje, wartosc, onZmiana, etykieta, ciemne, rozciagnij, className }: ZakladkiProps<T>) {
  const kontener = useRef<HTMLDivElement>(null);
  const kropla = useRef<HTMLElement>(null);
  const { idz } = useKropla(kontener, kropla);
  const pierwszy = useRef(true);

  useLayoutEffect(() => {
    const el = kontener.current;
    if (!el) return;
    const t = wartosc == null ? null : el.querySelector<HTMLElement>(`button[data-v="${CSS.escape(wartosc)}"]`);
    idz(t, pierwszy.current);
    pierwszy.current = false;
  }, [wartosc, idz]);

  const klawisz = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const przyciski = Array.from(kontener.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    const i = przyciski.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    przyciski[(i + (e.key === "ArrowRight" ? 1 : -1) + przyciski.length) % przyciski.length].focus();
  };

  return (
    <div ref={kontener} className={cn("tabs glass", ciemne && "dark", rozciagnij && "rozciagnij", className)} role="group" aria-label={etykieta} onKeyDown={klawisz}>
      <WarstwySzkla gladkosc={0} />
      {opcje.map((o) => (
        <button key={o.wartosc} type="button" data-v={o.wartosc} aria-pressed={o.wartosc === wartosc} disabled={o.wylaczona} onClick={() => onZmiana(o.wartosc)}>
          {o.etykieta}
        </button>
      ))}
      <i ref={kropla} className="blob" aria-hidden="true" />
    </div>
  );
}
