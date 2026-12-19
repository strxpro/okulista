"use client";

import type { DzienWolny, Salon } from "@/server/typy";
import { Krawedzie } from "./krawedzie";
import { DolLupa } from "./lupa";
import { Menu } from "./menu";
import { NaGore } from "./na-gore";
import { Pasek } from "./pasek";
import { RuchStrony } from "./ruch-strony";

export type DanePowloki = {
  salony: Salon[];
  wolne: DzienWolny[];
  ustawienia: { sobotaSkoczow: boolean };
  czatWlaczony: boolean;
};

/*
 * Odsłony strony liczy <LicznikOdwiedzin /> (funkcja telegram, w layoucie). Wcześniejsze zdarzenie "odslona" bez
 * wartości z powłoki serwer i tak pomijał (ARCH.md), więc powłoka już go nie wysyła.
 */
export function PowlokaKlient({ dane }: { dane: DanePowloki }) {
  return (
    <>
      <Krawedzie />
      <Menu />
      <DolLupa dane={dane} />
      <NaGore />
      <Pasek />
      <RuchStrony />
    </>
  );
}
