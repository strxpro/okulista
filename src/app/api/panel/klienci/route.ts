import { cialo, obsluz, ok, tenSamOrigin } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { baza, noweId } from "@/server/baza";
import type { Klient } from "@/server/typy";
import { dzisiaj, znacznik } from "@/lib/czas";
import { budujStan, odpowiedz, wymagajSalonu, zapiszZmiany } from "@/features/panel/serwer";
import { DaneKlienta, duplikat, poprawDane } from "@/features/panel/klienci-serwer";

/*
 * GET  /api/panel/klienci -> {klienci}     (klienci: widzi; wyniki badań tylko z prawem "wzrok")
 * POST /api/panel/klienci {imie, nazwisko, telefon, email, salon, zgodaKontakt, zgodaWzrok, notatka} -> {stan, wpis}  (klienci: edytuje)
 * Telefon: polski numer, 9 cyfr (zapisujemy "601 204 118"). Ten sam telefon albo e-mail = ta sama osoba (409, pola.istnieje = id karty).
 */
export const GET = obsluz(async () => {
  const ja = await requirePracownik("klienci", "widzi");
  return ok({ klienci: (await budujStan(ja)).klienci });
});

export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  const ja = await requirePracownik("klienci", "edytuje");
  const d = poprawDane(await cialo(req, DaneKlienta));
  wymagajSalonu(ja, d.salon);
  const dzis = dzisiaj();
  const k: Klient = {
    id: noweId("k"),
    imie: d.imie,
    nazwisko: d.nazwisko,
    telefon: d.telefon,
    email: d.email,
    salon: d.salon,
    zgody: { kontakt: d.zgodaKontakt ? { zgoda: true, data: dzis } : { zgoda: false }, wzrok: d.zgodaWzrok ? { zgoda: true, data: dzis } : { zgoda: false } },
    wizyty: [],
    zakupy: [],
    wzrok: [],
    notatka: d.notatka,
    zrodlo: "reczne",
    utworzono: znacznik(),
  };
  await baza.zmien("klienci", (lista) => {
    duplikat(lista, k, undefined, ja.salony);
    lista.push(k);
  });
  const wpis = await zapiszZmiany(ja, `Nowy klient: ${`${k.imie} ${k.nazwisko}`.trim()}`, [{ kolekcja: "klienci", id: k.id, przed: null, po: k }]);
  return odpowiedz(ja, wpis, 201);
});
