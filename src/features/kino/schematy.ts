import { z } from "zod/mini";

/*
 * Schematy plików kina (manifesty klatek, karuzela.json, nagłówek modelu .obd). Osobny moduł, ładowany przez import()
 * dopiero przy pierwszym manifeście: zod (ok. 16 KB po kompresji) nie jedzie wtedy w pierwszej paczce strony, tylko
 * razem z danymi, które sprawdza. Typy bierz przez `import type`, wartości przez `await import("./schematy")`.
 */

/** wpis klatki w manifeście: plik, x, y, szerokość, wysokość */
const WpisKarty = z.tuple([z.string().check(z.regex(/^[\w.-]+\.webp$/)), z.number(), z.number(), z.number(), z.number()]);
const ZestawS = z.object({ kadr: z.tuple([z.number(), z.number()]), krok: z.number().check(z.positive()), klatki: z.array(z.nullable(WpisKarty)).check(z.minLength(1)) });
export const KaruzelaS = z.object({
  modele: z
    .array(
      z.object({
        id: z.string(),
        nazwa: z.string(),
        cena: z.number(),
        przod: z.tuple([z.number(), z.number(), z.number(), z.number()]),
        os: z.tuple([z.number(), z.number()]),
        pelny: ZestawS,
        lekki: ZestawS,
      }),
    )
    .check(z.minLength(1)),
});
export type WpisKaruzeli = z.infer<typeof WpisKarty>;

const Wpis = z.tuple([z.string().check(z.regex(/^[\w.-]+\.webp$/)), z.number(), z.number(), z.number().check(z.positive()), z.number().check(z.positive())]);
export const ManifestS = z.object({
  kadr: z.tuple([z.number().check(z.positive()), z.number().check(z.positive())]),
  klatki: z.array(z.nullable(Wpis)).check(z.minLength(1)),
  info: z._default(z.record(z.string(), z.unknown()), {}),
});
export type Manifest = z.infer<typeof ManifestS>;

export const InfoTablicy = z.object({ plansza: z.optional(z.array(z.tuple([z.number(), z.number(), z.number()]))) });
