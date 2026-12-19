import { z } from "zod";
import { BladApi, obsluz, ok, parametry } from "@/server/api";
import { pobierzManifestGalerii, pobierzOprawke } from "@/server/publiczne";
import { kadry, zdjecieKafla } from "@/lib/galeria";

/*
 * GET /api/oprawki/[id]?kolor=slug -> { oprawka, kadry: Kadr[], kolory: { [slug]: Kadr[] }, zdjecie }
 * kadry = zdjęcia wybranego koloru (albo pierwszego), kolory = zdjęcia wszystkich kolorów (podgląd przełącza je bez
 * kolejnego zapytania). Brak oprawki -> 404 { blad }.
 */
const Zapytanie = z.object({ kolor: z.string().trim().max(60).optional() });

export const GET = obsluz(async (req, ctx: RouteContext<"/api/oprawki/[id]">) => {
  const { id } = await ctx.params;
  const { kolor } = parametry(req, Zapytanie);
  const oprawka = await pobierzOprawke(id);
  if (!oprawka) throw new BladApi(404, "Możemy dla Ciebie sprowadzić taką oprawkę. Zapytaj w salonie.");
  const manifest = await pobierzManifestGalerii();
  return ok({
    oprawka,
    kadry: kadry(manifest, oprawka, kolor),
    kolory: Object.fromEntries(oprawka.kolory.map((k) => [k.slug, kadry(manifest, oprawka, k.slug)])),
    zdjecie: zdjecieKafla(oprawka),
  });
});
