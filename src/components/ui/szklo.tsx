"use client";

import { useEffect, useRef, type ComponentPropsWithoutRef } from "react";
import { podepnijSzklo, type OpcjeSzkla } from "@/lib/szklo";
import { cn } from "@/lib/utils";

/**
 * Warstwy szkła (cień, tafla, blask, ramka z tęczą). Wstaw jako PIERWSZE dzieci elementu z klasą "glass":
 *
 *   <div className="glass karta"><WarstwySzkla />treść</div>
 *
 * Kształt liczy się po zamontowaniu; do tego czasu CSS rysuje zwykły zaokrąglony prostokąt, więc nic nie skacze.
 * Wygląd zależy od klas rodzica: "dark" (ciemne szkło), "solid" (pełne, bez przezroczystości i bez załamania),
 * zmienne --r (promień), --ring (grubość ramki), --frost (mróz pod załamaniem).
 */
export function WarstwySzkla(o: OpcjeSzkla) {
  const cien = useRef<SVGSVGElement>(null);
  const pane = useRef<HTMLElement>(null);
  const blask = useRef<HTMLElement>(null);
  const ring = useRef<SVGSVGElement>(null);
  const { gladkosc, bezRefrakcji } = o;

  useEffect(() => {
    const el = ring.current?.parentElement;
    if (!el || !cien.current || !pane.current || !blask.current || !ring.current) return;
    return podepnijSzklo(
      el,
      { cien: cien.current, pane: pane.current, blask: blask.current, ring: ring.current },
      { gladkosc, bezRefrakcji },
    );
  }, [gladkosc, bezRefrakcji]);

  return (
    <>
      <svg ref={cien} className="g-shadow" aria-hidden="true">
        <path />
      </svg>
      <i ref={pane} className="g-pane" aria-hidden="true" />
      <i ref={blask} className="g-blask" aria-hidden="true" />
      <svg ref={ring} className="g-ring" aria-hidden="true">
        <defs>
          <clipPath>
            <path />
          </clipPath>
          <linearGradient x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
            <stop offset="0" className="hi" />
            <stop offset=".10" className="hi" />
            <stop offset=".135" stopColor="#ff9a3d" />
            <stop offset=".155" stopColor="#3f8cff" />
            <stop offset=".19" className="mid" />
            <stop offset=".5" className="mid pol" />
            <stop offset=".81" className="mid" />
            <stop offset=".845" stopColor="#3f8cff" />
            <stop offset=".865" stopColor="#ff9a3d" />
            <stop offset=".90" className="hi" />
            <stop offset="1" className="hi" />
          </linearGradient>
        </defs>
        <g>
          <path className="edge" />
          <path className="rim" />
        </g>
      </svg>
    </>
  );
}

type SzkloProps = ComponentPropsWithoutRef<"div"> &
  OpcjeSzkla & {
    /** ciemne szkło (jak przycisk "Umów wizytę") */
    ciemne?: boolean;
    /** pełne: bez przezroczystości i załamania */
    pelne?: boolean;
  };

/** Blok ze szkła: <Szklo className="karta" ciemne pelne>...</Szklo>. Promień przez style={{"--r": "40px"}} albo klasę. */
export function Szklo({ ciemne, pelne, gladkosc, bezRefrakcji, className, children, ...reszta }: SzkloProps) {
  return (
    <div className={cn("glass", ciemne && "dark", pelne && "solid", className)} {...reszta}>
      <WarstwySzkla gladkosc={gladkosc} bezRefrakcji={bezRefrakcji} />
      {children}
    </div>
  );
}
