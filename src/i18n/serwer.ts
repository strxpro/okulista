import "server-only";
import { lang } from "next/root-params";
import { jezykLubDomyslny, type Jezyk } from "./jezyki";
import { t, type Ksztalt, type Slowa, type Slownik } from "./slownik";

/**
 * Język bieżącej strony w Server Component, bez przekazywania propsów (next/root-params).
 * Nie działa w Route Handlerach i Server Actions: tam język przychodzi w ciele zapytania albo w nagłówku.
 * W panelu (/panel) zwraca "pl".
 */
export async function jezykSerwera(): Promise<Jezyk> {
  return jezykLubDomyslny(await lang());
}

/** Słowa danego słownika w języku bieżącej strony: const s = await slowaSerwera(slowaOprawek). */
export async function slowaSerwera<T extends Slowa>(s: Slownik<T>): Promise<Ksztalt<T>> {
  return t(s, await jezykSerwera());
}
