"use client";

import { useLayoutEffect, useRef, useState, type ElementType } from "react";
import { zmienTekst, type StanBlysku } from "@/lib/zmien-tekst";
import { cn } from "@/lib/utils";

/**
 * Tekst, który przy zmianie animuje tylko to, co się zmieniło (cyfry przewijają się, słowa przenikają).
 * <ZmienTekst tekst={`${n} sztuk`} stan={n === 1 ? "nie" : undefined} />
 * React renderuje tylko pierwszą wartość (SSR, bez skoku); kolejne zmiany robi zmienTekst na żywym DOM.
 * stan: "tak" błyska zielenią (np. termin wolny), "nie" czerwienią (ostatnia sztuka, zamknięte).
 */
export function ZmienTekst({
  tekst,
  stan,
  opoznienie,
  as: Tag = "span",
  className,
}: {
  tekst: string | number;
  stan?: StanBlysku;
  opoznienie?: number;
  as?: ElementType;
  className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const [pierwszy] = useState(() => String(tekst));
  const poprzedni = useRef(String(tekst));

  useLayoutEffect(() => {
    const nowy = String(tekst);
    if (nowy === poprzedni.current) return;
    poprzedni.current = nowy;
    zmienTekst(ref.current, nowy, { stan, opoznienie });
  }, [tekst, stan, opoznienie]);

  return (
    <Tag ref={ref} className={className} suppressHydrationWarning>
      {pierwszy}
    </Tag>
  );
}

/**
 * Licznik jak drogomierz: zmieniają się tylko cyfry, które się zmieniły, a znak (+, −) stoi w miejscu,
 * bo żyje w osobnym elemencie przed cyframi. Cyfry tabelaryczne, więc szerokość się nie trzęsie.
 * <Licznik wartosc={-1.25} format={(n) => n.toFixed(2).replace(".", ",")} znakPlus />  ->  − 1,25
 * <Licznik wartosc={zamowien} />
 */
export function Licznik({
  wartosc,
  format = (n) => new Intl.NumberFormat("pl-PL").format(n).replace(/\s/g, " "),
  znakPlus = false,
  przyrostek,
  stan,
  className,
}: {
  wartosc: number;
  format?: (wartoscBezwzgledna: number) => string;
  znakPlus?: boolean;
  przyrostek?: string;
  stan?: StanBlysku;
  className?: string;
}) {
  const znak = wartosc < 0 ? "−" : znakPlus && wartosc > 0 ? "+" : "";
  return (
    <span className={cn("licznik", className)}>
      {(znak || znakPlus) && (
        <span className="inline-block w-[0.6em] text-center" aria-hidden={znak ? undefined : true}>
          {znak}
        </span>
      )}
      <ZmienTekst tekst={format(Math.abs(wartosc))} stan={stan} />
      {przyrostek}
    </span>
  );
}
