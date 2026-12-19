import { z } from "zod";
import { BladApi, cialo, obsluz, ok, tenSamOrigin } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { baza } from "@/server/baza";
import { znacznik } from "@/lib/czas";
import { odpowiedz, zapiszZmiany, type Zmiana } from "@/features/panel/serwer";
import { odm } from "@/features/panel/wspolne";

/*
 * GET  /api/panel/hurt -> {hurt}                                    zamówienia u dostawców (zamowienia: widzi)
 * POST /api/panel/hurt {akcja: "zatwierdz-wszystkie"} -> {stan, wpis}   wszystkie "czeka" -> "zatwierdzone" (zamowienia: edytuje)
 */
export const GET = obsluz(async () => {
  const ja = await requirePracownik("zamowienia", "widzi");
  return ok({ hurt: (await baza.czytaj("zamowienia_hurt")).filter((h) => ja.salony.includes(h.salon)) });
});

const Akcja = z.object({ akcja: z.literal("zatwierdz-wszystkie") });

export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  const ja = await requirePracownik("zamowienia", "edytuje");
  await cialo(req, Akcja);
  const kto = `${ja.imie} ${ja.nazwisko}`.trim();
  const zmiany = await baza.zmien("zamowienia_hurt", (lista) => {
    const z: Zmiana[] = [];
    const t = znacznik();
    for (const h of lista) {
      if (h.status !== "czeka" || !ja.salony.includes(h.salon)) continue;
      const przed = structuredClone(h);
      h.status = "zatwierdzone";
      h.kto = kto;
      h.zmieniono = t;
      z.push({ kolekcja: "zamowienia_hurt", id: h.id, przed, po: structuredClone(h) });
    }
    return z;
  });
  if (!zmiany.length) throw new BladApi(409, "Nic nie czeka na zgodę.");
  const wpis = await zapiszZmiany(ja, `Zatwierdzone: ${zmiany.length} ${odm(zmiany.length, "zamówienie", "zamówienia", "zamówień")} u dostawców`, zmiany);
  return odpowiedz(ja, wpis);
});
