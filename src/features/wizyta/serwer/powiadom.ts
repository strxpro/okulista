import "server-only";
import type { SalonId } from "@/lib/typy-wspolne";

/*
 * Powiadomienie właściciela o nowej rzeczy ze strony (wizyta, pytanie, rezerwacja, soczewki).
 * Wizyta NIE wysyła nic do Telegrama sama: tylko ogłasza zdarzenie w procesie serwera. Funkcja telegram, jeśli chce,
 * zapisuje odbiorcę i sama decyduje, czy i kiedy napisać do sparowanego czatu właściciela (zasady w ARCH.md):
 *
 *   const g = globalThis as typeof globalThis & { __dobnerPowiadomienia?: Set<(p: PowiadomienieStrony) => void> };
 *   (g.__dobnerPowiadomienia ??= new Set()).add((p) => { ... });
 *
 * Tekst powiadomienia NIGDY nie zawiera imion, telefonów, e-maili ani danych o zdrowiu (moce, recepty).
 * Soczewki: zawsze tylko "Nowe zamówienie soczewek" i salon.
 */
export type PowiadomienieStrony = {
  rodzaj: "wizyta" | "zapytanie" | "rezerwacja" | "soczewki";
  /** po polsku, bez danych osobowych, np. "Nowa wizyta: Skoczów, śr. 17.12, 10:30, Badanie wzroku" */
  tekst: string;
  salon?: SalonId;
  /** id rekordu w kolekcji (wizyty, zapytania, zamowienia), do linku w panelu */
  id: string;
};

type Odbiorca = (p: PowiadomienieStrony) => void | Promise<void>;
const g = globalThis as typeof globalThis & { __dobnerPowiadomienia?: Set<Odbiorca> };

export function powiadomWlasciciela(p: PowiadomienieStrony) {
  const odbiorcy = g.__dobnerPowiadomienia;
  if (!odbiorcy?.size) return;
  for (const fn of odbiorcy) {
    try {
      void Promise.resolve(fn(p)).catch((e: unknown) => console.error("[wizyta] powiadomienie:", e instanceof Error ? e.message : e));
    } catch (e) {
      console.error("[wizyta] powiadomienie:", e instanceof Error ? e.message : e);
    }
  }
}
