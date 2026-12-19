import { z } from "zod";
import { BladApi, cialo, obsluz, tenSamOrigin } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { baza } from "@/server/baza";
import { ZamowienieHurt } from "@/server/typy";
import { znacznik } from "@/lib/czas";
import { odpowiedz, wymagajSalonu, zapiszZmiany, type Zmiana } from "@/features/panel/serwer";
import { NAZWA_SALONU, odm } from "@/features/panel/wspolne";

/*
 * PATCH /api/panel/hurt/[id] {status?, ilosc?} -> {stan, wpis}     (zamowienia: edytuje)
 *   status "zatwierdzone" | "odrzucone" | "wyslane" | "dostarczone"; "dostarczone" dodaje sztuki do stanu salonu.
 *   ilosc: zmiana liczby sztuk (tylko póki zamówienie czeka na zgodę, jedna pozycja).
 */
const Zmiana_ = z
  .object({ status: ZamowienieHurt.shape.status.exclude(["czeka"]).optional(), ilosc: z.number().int().min(1).max(100).optional() })
  .refine((d) => d.status !== undefined || d.ilosc !== undefined, "Nic do zmiany.");

const STATUS: Record<ZamowienieHurt["status"], string> = { czeka: "czeka", zatwierdzone: "Zatwierdzone", wyslane: "Wysłane", dostarczone: "Na półce", odrzucone: "Odrzucone" };

export const PATCH = obsluz(async (req, ctx: { params: Promise<{ id: string }> }) => {
  tenSamOrigin(req);
  const ja = await requirePracownik("zamowienia", "edytuje");
  const { id } = await ctx.params;
  const d = await cialo(req, Zmiana_);
  const kto = `${ja.imie} ${ja.nazwisko}`.trim();
  const w = await baza.zmien("zamowienia_hurt", (lista) => {
    const h = lista.find((x) => x.id === id);
    if (!h) throw new BladApi(404, "Nie ma już tego zamówienia.");
    wymagajSalonu(ja, h.salon);
    const przed = structuredClone(h);
    if (d.ilosc !== undefined) {
      if (h.status !== "czeka") throw new BladApi(409, "Liczbę sztuk zmienisz tylko przed zatwierdzeniem.");
      h.pozycje[0].ilosc = d.ilosc;
    }
    if (d.status) {
      if (h.status === "dostarczone" || h.status === "odrzucone") throw new BladApi(409, "To zamówienie jest już zamknięte.");
      if (d.status === "dostarczone" && h.status === "czeka") throw new BladApi(409, "Najpierw zatwierdź zamówienie.");
      h.status = d.status;
      h.kto = kto;
    }
    h.zmieniono = znacznik();
    return { przed, po: structuredClone(h) };
  });
  const zmiany: Zmiana[] = [{ kolekcja: "zamowienia_hurt", id, przed: w.przed, po: w.po }];
  const p = w.po.pozycje[0];
  let opis = d.status ? `${STATUS[d.status]}: ${p.ilosc} × ${p.nazwa}, ${NAZWA_SALONU[w.po.salon]}` : `Zmiana ilości: ${p.nazwa}, ${w.przed.pozycje[0].ilosc} na ${p.ilosc}`;

  /* przyjęcie dostawy: sztuki trafiają na półkę w salonie zamówienia */
  if (d.status === "dostarczone") {
    for (const poz of w.po.pozycje) {
      if (poz.rodzaj === "oprawka") {
        const r = await baza.zmien("oprawki", (l) => {
          const o = l.find((x) => x.id === poz.id);
          if (!o) return null;
          const przed = structuredClone(o);
          o.stan[w.po.salon] += poz.ilosc;
          return { przed, po: structuredClone(o) };
        });
        if (r) zmiany.push({ kolekcja: "oprawki", id: poz.id, przed: r.przed, po: r.po });
      } else {
        const r = await baza.zmien("magazyn", (m) => {
          const o = m.pozycje.find((x) => x.id === poz.id);
          if (!o) return null;
          const przed = structuredClone(o);
          o.stan[w.po.salon] += poz.ilosc;
          return { przed, po: structuredClone(o) };
        });
        if (r) zmiany.push({ kolekcja: "magazyn", id: poz.id, przed: r.przed, po: r.po });
      }
    }
    const n = w.po.pozycje.reduce((a, x) => a + x.ilosc, 0);
    opis = `Przyjęte na stan: ${n} ${odm(n, "sztuka", "sztuki", "sztuk")} ${p.nazwa}, ${NAZWA_SALONU[w.po.salon]}`;
  }
  return odpowiedz(ja, await zapiszZmiany(ja, opis, zmiany));
});
