import { z } from "zod";
import { obsluz, ok, parametry } from "@/server/api";
import { pobierzManifestGalerii, pobierzOprawki, pobierzSalony } from "@/server/publiczne";
import { granice, pasuje, pustyFiltr, sumaStanu, type Filtr } from "@/features/oprawki/dane";
import { kadry, zdjecieKafla } from "@/lib/galeria";

/*
 * GET /api/oprawki?szukaj&typ&dla&material&nowosci&cenaOd&cenaDo
 *   -> { oprawki: Oprawka[], ile, granice: {min, max}, salony: [{id, nazwa, miasto}] }
 * Każda oprawka dostaje też (rozszerzenie kontraktu, pola dodatkowe): zdjecie (kafel), kadry (zdjęcia pierwszego koloru)
 * i stanRazem. Filtry działają jak w galerii: damskie i męskie obejmują unisex, szukanie bez ogonków.
 */
const Zapytanie = z.object({
  szukaj: z.string().trim().max(60).optional(),
  typ: z.enum(["korekcyjne", "przeciwsloneczne"]).optional(),
  dla: z.enum(["damskie", "meskie", "unisex"]).optional(),
  material: z.enum(["acetat", "metal"]).optional(),
  nowosci: z
    .enum(["1", "true", "tak", "0", "false", "nie"])
    .optional()
    .transform((v) => v === "1" || v === "true" || v === "tak"),
  cenaOd: z.coerce.number().int().min(0).max(100_000).optional(),
  cenaDo: z.coerce.number().int().min(0).max(100_000).optional(),
});

export const GET = obsluz(async (req) => {
  const q = parametry(req, Zapytanie);
  const [wszystkie, manifest, salony] = await Promise.all([pobierzOprawki(), pobierzManifestGalerii(), pobierzSalony()]);
  const g = granice(wszystkie);
  const f: Filtr = {
    ...pustyFiltr(g),
    rodzaj: q.typ ? [q.typ] : [],
    dla: q.dla ? [q.dla] : [],
    material: q.material ? [q.material] : [],
    nowosc: q.nowosci,
    od: q.cenaOd ?? g.min,
    do: q.cenaDo ?? g.max,
    q: q.szukaj ?? "",
  };
  const oprawki = wszystkie
    .filter((o) => pasuje(o, f))
    .map((o) => ({ ...o, zdjecie: zdjecieKafla(o), kadry: kadry(manifest, o), stanRazem: sumaStanu(o) }));
  return ok({
    oprawki,
    ile: oprawki.length,
    granice: g,
    salony: salony.map((s) => ({ id: s.id, nazwa: s.nazwa, miasto: s.miasto })),
  });
});
