import { BladApi, cialo, obsluz, tenSamOrigin } from "@/server/api";
import { maDostep, requirePracownik } from "@/server/auth";
import { baza } from "@/server/baza";
import type { Klient } from "@/server/typy";
import { dzisiaj } from "@/lib/czas";
import { odpowiedz, wymagajSalonu, zapiszZmiany } from "@/features/panel/serwer";
import { DaneKlienta, duplikat, poprawDane } from "@/features/panel/klienci-serwer";

/*
 * PATCH  /api/panel/klienci/[id] {imie, nazwisko, telefon, email, salon, zgodaKontakt, zgodaWzrok, notatka} -> {stan, wpis}
 * DELETE /api/panel/klienci/[id] -> {stan, wpis}
 * (klienci: edytuje). Wyłączenie zgody na dane o wzroku usuwa zapisane wyniki badań (bez zgody ich nie trzymamy).
 * W historii karta jest bez wyników badań, więc cofnięcie usunięcia przywraca kartę bez nich.
 */
type Ctx = { params: Promise<{ id: string }> };

export const PATCH = obsluz(async (req, ctx: Ctx) => {
  tenSamOrigin(req);
  const ja = await requirePracownik("klienci", "edytuje");
  const { id } = await ctx.params;
  const d = poprawDane(await cialo(req, DaneKlienta));
  wymagajSalonu(ja, d.salon);
  const dzis = dzisiaj();
  const w = await baza.zmien("klienci", (lista) => {
    const k = lista.find((x) => x.id === id);
    if (!k) throw new BladApi(404, "Nie ma już tej karty.");
    wymagajSalonu(ja, k.salon);
    duplikat(lista, d, id, ja.salony);
    const przed = structuredClone(k);
    Object.assign(k, { imie: d.imie, nazwisko: d.nazwisko, telefon: d.telefon, email: d.email, salon: d.salon, notatka: d.notatka });
    if (d.zgodaKontakt !== k.zgody.kontakt.zgoda) k.zgody.kontakt = d.zgodaKontakt ? { zgoda: true, data: dzis } : { zgoda: false, data: dzis };
    if (d.zgodaWzrok !== undefined && d.zgodaWzrok !== k.zgody.wzrok.zgoda) {
      /* wyłączenie zgody kasuje wyniki badań (bez cofania), więc zgodę zmienia tylko osoba z prawem do danych o wzroku */
      if (!maDostep(ja, "wzrok", "edytuje")) throw new BladApi(403, "Zgodę na dane o wzroku zmienia osoba z uprawnieniem do danych o wzroku.");
      k.zgody.wzrok = d.zgodaWzrok ? { zgoda: true, data: dzis } : { zgoda: false, data: dzis };
      if (!d.zgodaWzrok) k.wzrok = [];
    }
    return { przed, po: structuredClone(k) as Klient };
  });
  const nazwa = `${w.po.imie} ${w.po.nazwisko}`.trim();
  return odpowiedz(ja, await zapiszZmiany(ja, `Zmieniona karta: ${nazwa}`, [{ kolekcja: "klienci", id, przed: w.przed, po: w.po }]));
});

export const DELETE = obsluz(async (req, ctx: Ctx) => {
  tenSamOrigin(req);
  const ja = await requirePracownik("klienci", "edytuje");
  const { id } = await ctx.params;
  const k = await baza.zmien("klienci", (lista) => {
    const i = lista.findIndex((x) => x.id === id);
    if (i < 0) throw new BladApi(404, "Nie ma już tej karty.");
    wymagajSalonu(ja, lista[i].salon);
    return lista.splice(i, 1)[0];
  });
  const nazwa = `${k.imie} ${k.nazwisko}`.trim();
  return odpowiedz(ja, await zapiszZmiany(ja, `Usunięta karta: ${nazwa}`, [{ kolekcja: "klienci", id, przed: k, po: null }]));
});
