"use client";

import { useRef, type Ref } from "react";
import { Ikona } from "@/components/ui/ikony";
import type { Kadr } from "@/lib/galeria";
import { NAZWY_KATOW } from "@/lib/galeria";
import { slowaOprawek } from "@/i18n/oprawki";
import { t, tekst } from "@/i18n/slownik";
import type { Jezyk } from "@/i18n/jezyki";
import { cn } from "@/lib/utils";

/**
 * Przyciski na zdjęciu: całe zdjęcie powiększa się po kliknięciu na cały ekran (drugie kliknięcie je zmniejsza),
 * a strzałki dla myszy pokazują się dopiero tam. Przeciągnięcie palcem albo myszą nie jest kliknięciem.
 */
export function Powieksz({ pelny, ile, jezyk, onKlik, onKrok }: { pelny: boolean; ile: number; jezyk: Jezyk; onKlik(): void; onKrok(d: 1 | -1): void }) {
  const s = t(slowaOprawek, jezyk);
  const wcisk = useRef({ x: 0, y: 0, ruch: 0 });
  return (
    <>
      <button
        type="button"
        className="op-v-pow"
        data-kursor-obraz={pelny ? "minus" : "plus"}
        aria-label={pelny ? s.pomniejsz : s.powieksz}
        aria-expanded={pelny}
        /* mysz nie przenosi tu fokusu: obwódka dookoła zdjęcia jest tylko dla klawiatury */
        onMouseDown={(e) => e.preventDefault()}
        onPointerDown={(e) => (wcisk.current = { x: e.clientX, y: e.clientY, ruch: 0 })}
        onPointerMove={(e) => {
          const w = wcisk.current;
          if (e.buttons) w.ruch = Math.max(w.ruch, Math.hypot(e.clientX - w.x, e.clientY - w.y));
        }}
        onClick={(e) => {
          /* detail 0: Enter albo spacja */
          if (e.detail && Math.max(wcisk.current.ruch, Math.hypot(e.clientX - wcisk.current.x, e.clientY - wcisk.current.y)) > 8) return;
          if (e.detail) e.currentTarget.closest<HTMLElement>("[role=dialog]")?.focus({ preventScroll: true });
          onKlik();
        }}
      />
      {ile > 1 && (
        <>
          <button type="button" className="op-strz lewo" aria-label={s.poprzednie} onClick={() => onKrok(-1)}>
            <Ikona nazwa="wstecz" className="ikona" />
          </button>
          <button type="button" className="op-strz prawo" aria-label={s.nastepne} onClick={() => onKrok(1)}>
            <Ikona nazwa="strzalka" className="ikona" />
          </button>
        </>
      )}
    </>
  );
}

/** Rząd miniatur ujęć: na zdjęciu (prawie przezroczysty do najechania) albo pod nim. Pasek postępu rysuje scena. */
export function Miniatury({
  kadry,
  indeks,
  jezyk,
  className,
  onIdz,
  onFokus,
  ref,
}: {
  kadry: Kadr[];
  indeks: number;
  jezyk: Jezyk;
  className?: string;
  onIdz(j: number): void;
  onFokus(on: boolean): void;
  ref?: Ref<HTMLDivElement>;
}) {
  const s = t(slowaOprawek, jezyk);
  const N = kadry.length;
  if (N < 2) return null;
  return (
    <div ref={ref} className={cn("op-pas", className)} role="group" aria-label={s.zdjeciaOprawki} onFocus={() => onFokus(true)} onBlur={() => onFokus(false)}>
      <div className="op-mini">
        {kadry.map((k, j) => (
          <button
            key={j}
            type="button"
            className="op-m"
            aria-current={j === indeks ? "true" : undefined}
            aria-label={`${s.zdjecieNr(j + 1, N)}: ${tekst(NAZWY_KATOW[k.kat] ?? { pl: k.kat, en: k.kat, it: k.kat }, jezyk)}`}
            onClick={() => onIdz(j)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={k.src} alt="" draggable={false} decoding="async" />
            <i className="op-postep" />
          </button>
        ))}
      </div>
    </div>
  );
}
