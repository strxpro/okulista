"use client";

import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { WarstwySzkla } from "@/components/ui/szklo";
import { cn } from "@/lib/utils";
import { sterujKropla2d, type Kropla2d } from "./kropla";

/*
 * Szklane zakładki jak w całej stronie (.tabs z kroplą), ale z siatką: na szerokim ekranie jeden rząd, na telefonie dwie
 * równe kolumny. Wszystkie wybory w karcie soczewek mają ten sam kształt, wysokość i krój.
 * Strzałki przechodzą między segmentami, aria-pressed mówi, który jest wybrany.
 */
export type Segment<T extends string> = { wartosc: T; etykieta: ReactNode };

export function Segmenty<T extends string>({
  opcje,
  wartosc,
  onZmiana,
  etykieta,
  className,
  children,
  nieaktywne,
}: {
  opcje: readonly Segment<T>[];
  wartosc: T;
  onZmiana: (v: T) => void;
  /** nazwa grupy dla czytników ekranu */
  etykieta: string;
  className?: string;
  /** dodatkowa komórka w tym samym szkle (lupa) */
  children?: ReactNode;
  /** pod otwartym szukaniem: bez fokusu i kliknięć */
  nieaktywne?: boolean;
}) {
  const szklo = useRef<HTMLDivElement>(null);
  const kropla = useRef<HTMLElement>(null);
  const ster = useRef<Kropla2d | null>(null);
  const pierwszy = useRef(true);
  const uklad = opcje.map((o) => o.wartosc).join();

  useLayoutEffect(() => {
    if (!szklo.current || !kropla.current) return;
    const k = sterujKropla2d(szklo.current, kropla.current);
    ster.current = k;
    pierwszy.current = true;
    return () => {
      k.zniszcz();
      ster.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    ster.current?.idz(szklo.current?.querySelector<HTMLElement>(`button[data-v="${CSS.escape(wartosc)}"]`) ?? null, pierwszy.current);
    pierwszy.current = false;
  }, [wartosc, uklad]);

  const klawisz = (e: KeyboardEvent<HTMLDivElement>) => {
    const krok = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!krok) return;
    const p = Array.from(szklo.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    const i = p.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    p[(i + krok + p.length) % p.length].focus();
  };

  return (
    <div ref={szklo} className={cn("tabs glass so-seg", className)} role="group" aria-label={etykieta} data-ile={opcje.length} onKeyDown={klawisz} inert={nieaktywne}>
      <WarstwySzkla gladkosc={0} />
      {opcje.map((o) => (
        <button key={o.wartosc} type="button" data-v={o.wartosc} aria-pressed={o.wartosc === wartosc} onClick={() => onZmiana(o.wartosc)}>
          {o.etykieta}
        </button>
      ))}
      {children}
      <i ref={kropla} className="blob" aria-hidden="true" />
    </div>
  );
}
