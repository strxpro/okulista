"use client";

import { szyna, type Zdarzenia } from "@/lib/szyna";

/*
 * "soczewki:pokaz" z lupy i innych miejsc strony. Nasłuch zakłada się razem z tym plikiem, jeszcze zanim sekcja wstanie:
 * prośba, która przyszła za wcześnie, czeka i sekcja wykonuje ją zaraz po zamontowaniu (najwyżej po 20 s, potem przepada,
 * żeby stara prośba nie przewinęła komuś strony znienacka).
 */
export type ProsbaPokaz = Zdarzenia["soczewki:pokaz"];
const WAZNE_MS = 20_000;

let odbiorca: ((p: ProsbaPokaz) => void) | null = null;
let czeka: { prosba: ProsbaPokaz; t: number } | null = null;

if (typeof window !== "undefined")
  szyna.on("soczewki:pokaz", (prosba) => {
    if (odbiorca) odbiorca(prosba);
    else czeka = { prosba, t: performance.now() };
  });

/** Sekcja zgłasza się po prośby: useEffect(() => odbierajPokaz(fn), []). Zwraca wypisanie. */
export function odbierajPokaz(fn: (p: ProsbaPokaz) => void): () => void {
  odbiorca = fn;
  const c = czeka;
  czeka = null;
  if (c && performance.now() - c.t < WAZNE_MS) fn(c.prosba);
  return () => {
    if (odbiorca === fn) odbiorca = null;
  };
}
