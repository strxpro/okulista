import { z } from "zod";
import { BladApi, cialo, obsluz, tenSamOrigin } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { baza } from "@/server/baza";
import { znacznik } from "@/lib/czas";
import { odpowiedz, wymagajSalonu, zapiszZmiany } from "@/features/panel/serwer";

/* PATCH /api/panel/zapytania/[id] {status?, odpowiedz?} -> {stan, wpis}   zapytanie o oprawki ze strony (zamowienia: edytuje) */
const Zmiana = z
  .object({ status: z.enum(["nowe", "w-toku", "zalatwione"]).optional(), odpowiedz: z.string().trim().max(2000).optional() })
  .refine((d) => d.status !== undefined || d.odpowiedz !== undefined, "Nic do zmiany.");

const STATUS = { nowe: "nowe", "w-toku": "w toku", zalatwione: "załatwione" } as const;

export const PATCH = obsluz(async (req, ctx: { params: Promise<{ id: string }> }) => {
  tenSamOrigin(req);
  const ja = await requirePracownik("zamowienia", "edytuje");
  const { id } = await ctx.params;
  const d = await cialo(req, Zmiana);
  const w = await baza.zmien("zapytania", (lista) => {
    const r = lista.find((x) => x.id === id);
    if (!r) throw new BladApi(404, "Nie ma już tego zapytania.");
    wymagajSalonu(ja, r.salon);
    const przed = structuredClone(r);
    if (d.status) r.status = d.status;
    if (d.odpowiedz !== undefined) r.odpowiedz = d.odpowiedz;
    r.zmieniono = znacznik();
    return { przed, po: structuredClone(r) };
  });
  const opis = d.status ? `Zapytanie od ${w.po.imie}: ${STATUS[w.po.status]}` : `Notatka do zapytania od ${w.po.imie}`;
  return odpowiedz(ja, await zapiszZmiany(ja, opis, [{ kolekcja: "zapytania", id, przed: w.przed, po: w.po }]));
});
