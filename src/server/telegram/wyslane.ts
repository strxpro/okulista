import "server-only";
import { znacznik } from "@/lib/czas";
import { czytajStan, zmienStan } from "./stan";

/** Dziennik wysłanych wiadomości z harmonogramu, prób i powiadomień (do statystyk i limitu), 300 ostatnich. */
export async function zapiszWyslane(rodzaj: "raport" | "test" | "powiadomienie") {
  await zmienStan((s) => {
    s.wyslane = [...(s.wyslane ?? []), { t: znacznik(), rodzaj }].slice(-300);
  });
}

/** Ile wiadomości danego rodzaju poszło w ostatnich ms. */
export async function ileWyslanych(rodzaj: "raport" | "test" | "powiadomienie", ms: number): Promise<number> {
  const s = await czytajStan();
  const od = Date.now() - ms;
  return (s.wyslane ?? []).filter((x) => x.rodzaj === rodzaj && Date.parse(x.t) > od).length;
}
