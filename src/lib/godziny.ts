import type { DzienWolny, Salon, Ustawienia } from "@/server/typy";
import { dodajDni, dzienTygodnia, dzisiaj, minuty, minutyTeraz } from "./czas";
import type { SalonId } from "./typy-wspolne";

/*
 * Godziny otwarcia z uwzględnieniem świąt, zamkniętych dni i przełącznika "Sobota w Skoczowie".
 * Czyste funkcje (serwer i przeglądarka). Dane podaje wywołujący (z API albo z propsów).
 */
export type GodzinyDnia = { od: string; do: string } | null;
export type PowodZamkniecia = "swieto" | "zamkniete" | "niedziela" | "sobota" | null;

/** Najbliższa sobota od daty (włącznie). */
export function najblizszaSobota(od: string = dzisiaj()): string {
  const d = dzienTygodnia(od);
  return dodajDni(od, (6 - d + 7) % 7);
}

export function godzinyWDniu(
  salon: Salon,
  data: string,
  wolne: readonly DzienWolny[],
  ustawienia: Pick<Ustawienia, "sobotaSkoczow">,
): { godziny: GodzinyDnia; powod: PowodZamkniecia; wolny?: DzienWolny } {
  const wpis = wolne.find((w) => w.data === data && (w.salon === "oba" || w.salon === salon.id));
  if (wpis && wpis.rodzaj !== "krotsze") return { godziny: null, powod: wpis.rodzaj === "swieto" ? "swieto" : "zamkniete", wolny: wpis };
  const dt = dzienTygodnia(data);
  if (salon.id === "skoczow" && dt === 6 && !ustawienia.sobotaSkoczow && data === najblizszaSobota()) {
    return { godziny: null, powod: "sobota" };
  }
  const g = salon.godziny[dt - 1];
  if (!g) return { godziny: null, powod: dt === 7 ? "niedziela" : "zamkniete" };
  if (wpis && wpis.godziny) return { godziny: wpis.godziny, powod: null, wolny: wpis };
  return { godziny: g, powod: null };
}

/** Czy salon jest otwarty w tej chwili (czas polski). Wołaj po zamontowaniu, nie w renderze SSR. */
export function otwarteTeraz(salon: Salon, wolne: readonly DzienWolny[], ustawienia: Pick<Ustawienia, "sobotaSkoczow">) {
  const dzis = dzisiaj();
  const { godziny } = godzinyWDniu(salon, dzis, wolne, ustawienia);
  const m = minutyTeraz();
  const otwarte = !!godziny && m >= minuty(godziny.od) && m < minuty(godziny.do);
  return { otwarte, godziny, doZamkniecia: otwarte && godziny ? minuty(godziny.do) - m : null };
}

/** Następne otwarcie (data i godzina) w ciągu 14 dni. */
export function nastepneOtwarcie(salon: Salon, wolne: readonly DzienWolny[], ustawienia: Pick<Ustawienia, "sobotaSkoczow">) {
  const dzis = dzisiaj();
  const m = minutyTeraz();
  for (let i = 0; i < 14; i++) {
    const data = dodajDni(dzis, i);
    const { godziny } = godzinyWDniu(salon, data, wolne, ustawienia);
    if (!godziny) continue;
    if (i === 0 && m >= minuty(godziny.od)) continue;
    return { data, od: godziny.od };
  }
  return null;
}

export type { SalonId };
