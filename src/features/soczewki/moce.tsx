"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Ikona } from "@/components/ui/ikony";
import { ListaWyboru } from "@/components/ui/lista-wyboru";
import { useSlowa } from "@/i18n/klient";
import { slowaSoczewek } from "@/i18n/soczewki";
import { listaOsi, type Oko, type Soczewka } from "./katalog";

/*
 * Parametry jednego oka. Moc chodzi tylko po podanej liście wartości: plus i minus (przytrzymanie powtarza) albo lista
 * po kliknięciu w liczbę. Cylinder i oś pojawiają się tylko przy soczewkach na astygmatyzm, dodatek tylko przy progresywnych.
 */
type Zmiana = (f: (o: Oko) => Oko) => void;

function Krok({ etykieta, ikona, wylaczony, krok }: { etykieta: string; ikona: "minus" | "plus"; wylaczony: boolean; krok: () => void }) {
  const czas = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const powtorzone = useRef(false);
  const akt = useRef(krok);
  useEffect(() => {
    akt.current = krok;
  });
  const stop = () => clearTimeout(czas.current);
  useEffect(() => stop, []);
  const start = () => {
    powtorzone.current = false;
    stop();
    const dalej = () => {
      powtorzone.current = true;
      akt.current();
      czas.current = setTimeout(dalej, 95);
    };
    czas.current = setTimeout(dalej, 420);
  };
  return (
    <button
      type="button"
      aria-label={etykieta}
      disabled={wylaczony}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        if (!powtorzone.current) krok();
        powtorzone.current = false;
      }}
    >
      <Ikona nazwa={ikona} />
    </button>
  );
}

export function MocOka({
  nazwa,
  lista,
  soczewka: s,
  oko,
  onZmiana,
  licznik,
  moc,
  mniej,
  wiecej,
}: {
  nazwa: string;
  /** dozwolone moce, rosnąco */
  lista: readonly number[];
  /** dla cylindra, osi i dodatku; bez soczewek (pytanie) jest sama moc */
  soczewka?: Soczewka;
  oko: Oko;
  onZmiana: Zmiana;
  /** licznik jak drogomierz (z wizyty) */
  licznik: ReactNode;
  moc: (v: number) => string;
  mniej: string;
  wiecej: string;
}) {
  const t = useSlowa(slowaSoczewek);
  const i = lista.indexOf(oko.sfera);
  const o = (n: number) =>
    onZmiana((x) => {
      const j = lista.indexOf(x.sfera) + n;
      return lista[j] === undefined ? x : { ...x, sfera: lista[j] };
    });
  return (
    <div className="wz-oko sq so-oko" role="group" aria-label={nazwa}>
      <span className="maly">{nazwa}</span>
      <span className="so-licznik">
        {licznik}
        <ListaWyboru
          nakladka
          liczby
          etykieta={`${t.moc}, ${nazwa}`}
          opcje={lista.map((v) => ({ wartosc: v, etykieta: moc(v) }))}
          wartosc={oko.sfera}
          onZmiana={(sfera) => onZmiana((x) => ({ ...x, sfera }))}
        />
      </span>
      <div className="so-kroki">
        <Krok etykieta={`${nazwa}, ${mniej}`} ikona="minus" wylaczony={i <= 0} krok={() => o(-1)} />
        <Krok etykieta={`${nazwa}, ${wiecej}`} ikona="plus" wylaczony={i >= lista.length - 1} krok={() => o(1)} />
      </div>
      {s?.cylindry && oko.cylinder !== undefined && oko.os !== undefined && (
        <div className="so-wybory">
          <ListaWyboru
            liczby
            className="so-wybor"
            klasaPanelu="so-lw so-lw-prawa"
            podpis={t.cylinder}
            etykieta={t.cylinder}
            opcje={s.cylindry.map((v) => ({ wartosc: v, etykieta: moc(v) }))}
            wartosc={oko.cylinder}
            onZmiana={(cylinder) => onZmiana((x) => ({ ...x, cylinder }))}
          />
          <ListaWyboru
            liczby
            className="so-wybor"
            klasaPanelu="so-lw so-lw-prawa"
            podpis={t.os}
            etykieta={t.os}
            opcje={listaOsi(s).map((v) => ({ wartosc: v, etykieta: `${v}°` }))}
            wartosc={oko.os}
            onZmiana={(os) => onZmiana((x) => ({ ...x, os }))}
          />
        </div>
      )}
      {s?.dodatki && oko.dodatek && (
        <div className="so-wybory jeden">
          <ListaWyboru
            className="so-wybor"
            klasaPanelu="so-lw"
            podpis={t.dodatek}
            etykieta={t.dodatek}
            opcje={s.dodatki.map((v) => ({ wartosc: v, etykieta: t.dodatki[v] }))}
            wartosc={oko.dodatek}
            onZmiana={(dodatek) => onZmiana((x) => ({ ...x, dodatek }))}
          />
        </div>
      )}
    </div>
  );
}
