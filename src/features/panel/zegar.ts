"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useP } from "./sterownik";
import { wPolsce } from "./wspolne";

/** czas panelu w Polsce: teraz (ms), dziś (YYYY-MM-DD), minuty od północy, godzina */
export function useCzas() {
  const t0 = useP((x) => x.stan.t);
  const teraz = useTeraz(t0);
  return useMemo(() => {
    const p = wPolsce(teraz);
    return { teraz, dzis: p.data, min: p.min, godz: p.godz };
  }, [teraz]);
}

/*
 * Zegar panelu: jeden wspólny takt co 20 s (czerwona kreska "teraz" na osi dnia, "minęło", "5 min temu").
 * Na serwerze i przy hydratacji czas budowy stanu (StanPanelu.t), więc HTML się zgadza.
 */
let t = 0;
const fns = new Set<() => void>();
let id = 0;
function subskrybuj(fn: () => void) {
  fns.add(fn);
  if (!id) {
    t = Date.now();
    id = window.setInterval(() => {
      t = Date.now();
      fns.forEach((f) => f());
    }, 20000);
  }
  return () => {
    fns.delete(fn);
    if (!fns.size) {
      clearInterval(id);
      id = 0;
    }
  };
}
export function useTeraz(serwer: number): number {
  return useSyncExternalStore(
    subskrybuj,
    () => t || serwer,
    () => serwer,
  );
}

/* sekundnik do odliczania (ważność kodu Telegrama): tylko gdy komponent go potrzebuje */
let s = 0;
const sfns = new Set<() => void>();
let sid = 0;
function subSek(fn: () => void) {
  sfns.add(fn);
  if (!sid) {
    s = Date.now();
    sid = window.setInterval(() => {
      s = Date.now();
      sfns.forEach((f) => f());
    }, 1000);
  }
  return () => {
    sfns.delete(fn);
    if (!sfns.size) {
      clearInterval(sid);
      sid = 0;
    }
  };
}
export function useSekunda(serwer: number): number {
  return useSyncExternalStore(
    subSek,
    () => s || serwer,
    () => serwer,
  );
}
