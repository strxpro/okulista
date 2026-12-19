import { LOCALE, type Jezyk } from "./jezyki";

/*
 * Słowniki. Każda funkcja ma własny plik src/i18n/<obszar>.ts, który eksportuje jeden słownik:
 *
 *   export const slowaOprawek = slownik({
 *     pl: { tytul: "Oprawki", sztuk: (n: number) => `${n} ${odmiana(n, "pl", { one: "sztuka", few: "sztuki", many: "sztuk" })}` },
 *     en: { tytul: "Frames",  sztuk: (n: number) => `${n} ${odmiana(n, "en", { one: "piece", other: "pieces" })}` },
 *     it: { tytul: "Montature", sztuk: (n: number) => `${n} ${odmiana(n, "it", { one: "pezzo", other: "pezzi" })}` },
 *   });
 *
 * TypeScript pilnuje, żeby en i it miały dokładnie te same klucze co pl (brak tłumaczenia = błąd kompilacji).
 * Odczyt: t(slowaOprawek, jezyk).tytul  (serwer)  albo  useSlowa(slowaOprawek).tytul  (klient).
 */

export type Wartosc = string | ((...argumenty: never[]) => string) | { readonly [klucz: string]: Wartosc };
export type Slowa = { readonly [klucz: string]: Wartosc };

/** Kształt tłumaczenia: te same klucze, teksty jako string, funkcje z tymi samymi argumentami. */
export type Ksztalt<T> = {
  readonly [K in keyof T]: T[K] extends string
    ? string
    : T[K] extends (...argumenty: infer A) => string
      ? (...argumenty: A) => string
      : Ksztalt<T[K]>;
};

export type Slownik<T extends Slowa> = { readonly pl: T; readonly en: Ksztalt<T>; readonly it: Ksztalt<T> };

export function slownik<T extends Slowa>(s: { pl: T; en: Ksztalt<T>; it: Ksztalt<T> }): Slownik<T> {
  return s;
}

/*
 * Polskie wdowy: jednoliterowe słowo (a, i, o, u, w, z) nie zostaje na końcu wiersza, bo skleja je z następnym
 * twarda spacja. Dzieje się to raz dla całego słownika, więc w plikach słów pisze się zwykłe spacje.
 */
const raz = (x: string) => x.replace(/(^|[\s(„])([aiouwzAIOUWZ]) (?=\S)/g, "$1$2\u00a0");
/* dwa razy, bo przy "i w Bielsku" sąsiednie trafienia mają wspólną spację */
const sklej = (x: string) => raz(raz(x));
const sklejone = new WeakMap<object, Slowa>();
function bezWdow(s: Slowa): Slowa {
  const jest = sklejone.get(s);
  if (jest) return jest;
  const w = Object.fromEntries(
    Object.entries(s).map(([k, v]) => {
      if (typeof v === "string") return [k, sklej(v)];
      if (typeof v !== "function") return [k, Array.isArray(v) ? v : bezWdow(v)];
      return [
        k,
        (...a: never[]) => {
          const r = v(...a);
          return typeof r === "string" ? sklej(r) : r;
        },
      ];
    }),
  ) as Slowa;
  sklejone.set(s, w);
  return w;
}

/** Słowa w danym języku. */
export function t<T extends Slowa>(s: Slownik<T>, jezyk: Jezyk): Ksztalt<T> {
  return (jezyk === "pl" ? bezWdow(s.pl) : s[jezyk]) as Ksztalt<T>;
}

/** Krótki tekst w trzech językach bez zakładania słownika, np. etykieta z danych: tekst({pl, en, it}, jezyk). */
export type Trojka = { pl: string; en: string; it: string };
export function tekst(trojka: Trojka, jezyk: Jezyk): string {
  return trojka[jezyk] || trojka.pl;
}

/** Odmiana przez liczbę (Intl.PluralRules): pl ma one/few/many, en i it one/other. Brak formy = other albo many. */
export type Formy = Partial<Record<Intl.LDMLPluralRule, string>> & ({ other: string } | { many: string });
const reguly = new Map<Jezyk, Intl.PluralRules>();
export function odmiana(n: number, jezyk: Jezyk, formy: Formy): string {
  let r = reguly.get(jezyk);
  if (!r) {
    r = new Intl.PluralRules(LOCALE[jezyk]);
    reguly.set(jezyk, r);
  }
  const k = r.select(n);
  return formy[k] ?? formy.other ?? formy.many ?? "";
}

/** Cena w złotych jak w rozpisce (pl-PL, twarde spacje): 690 zł, 1290 zł, 12 900 zł. Ten sam zapis w każdym języku. */
const formatZl = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 0 });
export function zl(kwota: number): string {
  return `${formatZl.format(kwota).replace(/\s/g, " ")} zł`;
}
