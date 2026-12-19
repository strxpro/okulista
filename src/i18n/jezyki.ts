/*
 * Języki strony. Polski jest domyślny i mieszka pod "/", angielski pod "/en", włoski pod "/it".
 * Wewnętrznie każda strona leży w app/[lang]/..., a proxy (src/proxy.ts) przepisuje "/..." na "/pl/...".
 * Panel (/panel) jest tylko po polsku i nie używa tych tras.
 */
export const JEZYKI = ["pl", "en", "it"] as const;
export type Jezyk = (typeof JEZYKI)[number];
export const DOMYSLNY: Jezyk = "pl";

export const NAZWY_JEZYKOW: Record<Jezyk, string> = {
  pl: "Polski",
  en: "English",
  it: "Italiano",
};

/* znaczniki BCP 47 dla <html lang>, Intl i dat */
export const LOCALE: Record<Jezyk, string> = {
  pl: "pl-PL",
  en: "en-GB",
  it: "it-IT",
};

export function czyJezyk(x: unknown): x is Jezyk {
  return typeof x === "string" && (JEZYKI as readonly string[]).includes(x);
}

export function jezykLubDomyslny(x: unknown): Jezyk {
  return czyJezyk(x) ? x : DOMYSLNY;
}

/**
 * Ścieżka bez przedrostka języka: "/en/oprawki/kocie" -> "/oprawki/kocie", "/" -> "/".
 * Działa na tym, co widzi przeglądarka (usePathname), czyli polski nie ma przedrostka.
 */
export function sciezkaBezJezyka(pathname: string): string {
  const czesci = pathname.split("/");
  if (czyJezyk(czesci[1])) {
    const reszta = "/" + czesci.slice(2).join("/");
    return reszta === "/" ? "/" : reszta.replace(/\/$/, "");
  }
  return pathname || "/";
}

/**
 * Publiczny adres strony w danym języku: sciezka("pl", "/oprawki/kocie") -> "/oprawki/kocie",
 * sciezka("en", "/oprawki/kocie") -> "/en/oprawki/kocie", sciezka("it", "/") -> "/it".
 * Hash i query zostają na końcu.
 */
export function sciezka(jezyk: Jezyk, sciezkaBez = "/"): string {
  const s = sciezkaBez.startsWith("/") ? sciezkaBez : "/" + sciezkaBez;
  if (jezyk === DOMYSLNY) return s;
  if (s === "/" || s.startsWith("/#") || s.startsWith("/?")) return `/${jezyk}${s.slice(1)}`;
  return `/${jezyk}${s}`;
}
