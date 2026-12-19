"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { Ik } from "./ikony";
import { segPill } from "./ruch";
import { useSterownik } from "./sterownik";

/*
 * Kontrolki panelu (rozpiska: swHtml, seg, krokHtml, ust). Przełącznik i licznik zmieniają się od razu (sprężyna gra),
 * a skutek (zapis na serwerze) idzie za nimi; gdy zapis się nie uda, wracają do stanu z serwera.
 */
type Wynik = void | boolean | Promise<unknown>;

/** lokalna wartość na czas zapisu; wraca do wartości z góry, gdy ta się zmieni albo zapis się skończy */
function useOptymistyczne<T>(v: T): [T, (x: T, zapis: Wynik) => void] {
  const [lok, setLok] = useState<{ v: T } | null>(null);
  const [poprz, setPoprz] = useState(v);
  if (!Object.is(poprz, v)) {
    setPoprz(v);
    setLok(null);
  }
  const ustaw = (x: T, zapis: Wynik) => {
    setLok({ v: x });
    if (zapis instanceof Promise) void zapis.finally(() => setLok(null));
  };
  return [lok ? lok.v : v, ustaw];
}

export function Sw({
  on,
  onChange,
  label,
  disabled,
  asystent,
  id,
}: {
  on: boolean;
  onChange: (v: boolean) => Wynik;
  label: string;
  disabled?: boolean;
  asystent?: string;
  id?: string;
}) {
  const [v, ustaw] = useOptymistyczne(on);
  return (
    <button
      type="button"
      id={id}
      className="pn-sw"
      role="switch"
      aria-checked={v}
      aria-label={label}
      disabled={disabled}
      data-asystent={asystent}
      onClick={() => ustaw(!v, onChange(!v))}
    >
      <i />
    </button>
  );
}

export function Seg<T extends string>({
  opcje,
  v: wartosc,
  onChange,
  label,
  asystent,
  className,
}: {
  opcje: readonly (readonly [T, ReactNode])[];
  v: T;
  onChange: (v: T) => Wynik;
  label: string;
  asystent?: string;
  className?: string;
}) {
  const [v, ustaw] = useOptymistyczne(wartosc);
  const ref = useRef<HTMLDivElement>(null);
  const poz = useRef<[number, number] | null>(null);
  useLayoutEffect(() => {
    if (ref.current) poz.current = segPill(ref.current, poz.current, true);
  }, [v, opcje.length]);
  useEffect(() => {
    const s = ref.current;
    if (!s) return;
    const ro = new ResizeObserver(() => {
      poz.current = segPill(s, poz.current, false);
    });
    ro.observe(s);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className={className ? `pn-seg ${className}` : "pn-seg"} role="group" aria-label={label} data-asystent={asystent}>
      <span className="pn-seg-k" aria-hidden="true" />
      {opcje.map(([k, t]) => (
        <button key={k} type="button" aria-pressed={k === v} onClick={() => k !== v && ustaw(k, onChange(k))}>
          {t}
        </button>
      ))}
    </div>
  );
}

export function Krok({
  v: wartosc,
  min,
  max,
  onChange,
  label,
  drobny,
  asystent,
}: {
  v: number;
  min: number;
  max: number;
  onChange: (v: number) => Wynik;
  label: string;
  drobny?: boolean;
  asystent?: string;
}) {
  const [v, ustaw] = useOptymistyczne(wartosc);
  return (
    <div className={drobny ? "pn-krok drobny" : "pn-krok"} role="group" aria-label={label} data-asystent={asystent}>
      <button type="button" aria-label="Mniej" disabled={v <= min} onClick={() => ustaw(v - 1, onChange(v - 1))}>
        <Ik n="minus" />
      </button>
      <output aria-live="polite">
        <ZmienTekst tekst={String(v)} />
      </output>
      <button type="button" aria-label="Więcej" disabled={v >= max} onClick={() => ustaw(v + 1, onChange(v + 1))}>
        <Ik n="plus" />
      </button>
    </div>
  );
}

/** wiersz ustawienia: tytuł, jedno zdanie, kontrolka */
export function Ust({ b, s, u, children }: { b: string; s: ReactNode; u?: string; children: ReactNode }) {
  return (
    <div className="pn-ust" data-u={u}>
      <div className="pn-ust-t">
        <b>{b}</b>
        <small>{s}</small>
      </div>
      <div className="pn-ust-c">{children}</div>
    </div>
  );
}

/** przycisk, który za pierwszym razem pyta "Na pewno?" (usuń kartę, odbierz dostęp, rozłącz) */
export function PrzyciskPewny({ tekst, pytanie, onClick, className = "pn-btn cichy niebezp" }: { tekst: string; pytanie: string; onClick: () => void; className?: string }) {
  const [pewne, setPewne] = useState(false);
  useEffect(() => {
    if (!pewne) return;
    const t = setTimeout(() => setPewne(false), 3200);
    return () => clearTimeout(t);
  }, [pewne]);
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        if (!pewne) setPewne(true);
        else {
          setPewne(false);
          onClick();
        }
      }}
    >
      {pewne ? pytanie : tekst}
    </button>
  );
}

/** szuflada: nagłówek (uchwyt na telefonie, tytuł, zamknij) i przewijana treść */
export function ArkRama({ tytul, children }: { tytul: string; children: ReactNode }) {
  const s = useSterownik();
  return (
    <>
      <header className="pn-ark-g">
        <i className="pn-ark-uchwyt" aria-hidden="true" />
        <h4 id="pn-ark-t">{tytul}</h4>
        <button type="button" className="pn-x" aria-label="Zamknij" onClick={() => s.zamknij()}>
          <Ik n="x" />
        </button>
      </header>
      <div className="pn-ark-t">{children}</div>
    </>
  );
}

/** lista szczegółów w szufladzie (dt/dd w siatce) */
export function Szczegoly({ wiersze }: { wiersze: readonly (readonly [string, ReactNode] | false | null | undefined)[] }) {
  return (
    <dl className="pn-szczegoly">
      {wiersze.map((w) =>
        w ? (
          <Fragment key={w[0]}>
            <dt>{w[0]}</dt>
            <dd>{w[1]}</dd>
          </Fragment>
        ) : null,
      )}
    </dl>
  );
}

/** pole formularza z błędem pod spodem */
export function Pole({ etykieta, blad, children, className }: { etykieta: string; blad?: string; children: ReactNode; className?: string }) {
  return (
    <label className={className ? `pn-pole ${className}` : "pn-pole"}>
      <span>{etykieta}</span>
      {children}
      <em className="pn-blad">{blad}</em>
    </label>
  );
}

/** inicjały do awatara (tekst, nie HTML) */
export const inicjaly = (s: string) =>
  s
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0])
    .join("")
    .toUpperCase();
/** odcień awatara z imienia: zawsze ten sam dla tej osoby, w zimnej gamie */
export const odcien = (s: string) => {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 997;
  return 196 + (h % 34);
};
export function Awatar({ imie, duzy }: { imie: string; duzy?: boolean }) {
  return (
    <span className={duzy ? "pn-awatar duzy" : "pn-awatar"} style={{ "--h": odcien(imie) }} aria-hidden="true">
      {inicjaly(imie)}
    </span>
  );
}
