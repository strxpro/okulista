import { z } from "zod";
import { BladApi, cialo, obsluz, tenSamOrigin } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { baza } from "@/server/baza";
import { type Zamowienie } from "@/server/typy";
import { znacznik } from "@/lib/czas";
import { odpowiedz, wymagajSalonu, zapiszZmiany } from "@/features/panel/serwer";

/* PATCH /api/panel/zamowienia/[id] {status?, uwagi?} -> {stan, wpis}   rezerwacja klienta ze strony (zamowienia: edytuje) */
const Zmiana = z
  .object({
    status: z.enum(["nowe", "potwierdzone", "gotowe", "odebrane", "anulowane"]).optional(),
    uwagi: z.string().trim().max(500).optional(),
  })
  .refine((d) => d.status !== undefined || d.uwagi !== undefined, "Nic do zmiany.");

const STATUS: Record<Zamowienie["status"], string> = { nowe: "nowa", potwierdzone: "potwierdzona", gotowe: "gotowa do odbioru", odebrane: "odebrana", anulowane: "anulowana" };

export const PATCH = obsluz(async (req, ctx: { params: Promise<{ id: string }> }) => {
  tenSamOrigin(req);
  const ja = await requirePracownik("zamowienia", "edytuje");
  const { id } = await ctx.params;
  const d = await cialo(req, Zmiana);
  const w = await baza.zmien("zamowienia", (lista) => {
    const r = lista.find((x) => x.id === id);
    if (!r) throw new BladApi(404, "Nie ma już tej rezerwacji.");
    wymagajSalonu(ja, r.salon);
    const przed = structuredClone(r);
    if (d.status) r.status = d.status;
    if (d.uwagi !== undefined) r.uwagi = d.uwagi;
    r.zmieniono = znacznik();
    return { przed, po: structuredClone(r) };
  });
  const opis = d.status ? `Rezerwacja ${w.po.numer}: ${STATUS[w.po.status]}` : `Uwagi do rezerwacji ${w.po.numer}`;
  return odpowiedz(ja, await zapiszZmiany(ja, opis, [{ kolekcja: "zamowienia", id, przed: w.przed, po: w.po }]));
});
