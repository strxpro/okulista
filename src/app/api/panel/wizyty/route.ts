import { z } from "zod";
import { BladApi, cialo, obsluz, ok, parametry, tenSamOrigin } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { baza, noweId } from "@/server/baza";
import { Data, Godzina, SalonIdS, Telefon, UslugaIdS, type Wizyta } from "@/server/typy";
import { dzisiaj, minuty, minutyTeraz, znacznik } from "@/lib/czas";
import { NAZWY_USLUG } from "@/lib/typy-wspolne";
import { odpowiedz, wymagajSalonu, zapiszZmiany } from "@/features/panel/serwer";
import { NAZWA_SALONU, slotyDnia } from "@/features/panel/wspolne";

/*
 * GET  /api/panel/wizyty?od=&do=&salon= -> {wizyty}         (wizyty: widzi; tylko salony pracownika)
 * POST /api/panel/wizyty {salon, data, godzina, usluga, imie, telefon, notatka?} -> {stan, wpis}  (wizyty: edytuje; zapis przez telefon)
 */
const Filtr = z.object({ od: Data.optional(), do: Data.optional(), salon: SalonIdS.optional() });

export const GET = obsluz(async (req) => {
  const ja = await requirePracownik("wizyty", "widzi");
  const f = parametry(req, Filtr);
  const wizyty = (await baza.czytaj("wizyty")).filter(
    (w) => ja.salony.includes(w.salon) && (!f.salon || w.salon === f.salon) && (!f.od || w.data >= f.od) && (!f.do || w.data <= f.do),
  );
  return ok({ wizyty });
});

const Nowa = z.object({
  salon: SalonIdS,
  data: Data,
  godzina: Godzina,
  usluga: UslugaIdS,
  imie: z.string().trim().min(1, "Wpisz imię klienta").max(120),
  telefon: Telefon,
  notatka: z.string().trim().max(500).default(""),
});

export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  const ja = await requirePracownik("wizyty", "edytuje");
  const d = await cialo(req, Nowa);
  wymagajSalonu(ja, d.salon);
  const dzis = dzisiaj();
  if (d.data < dzis || (d.data === dzis && minuty(d.godzina) < minutyTeraz())) throw new BladApi(409, "Ten termin już minął. Wybierz późniejszy.");
  const [salony, wolne, ust] = await Promise.all([baza.czytaj("salony"), baza.czytaj("wolne"), baza.czytaj("ustawienia")]);
  if (!slotyDnia(salony.find((s) => s.id === d.salon), d.data, wolne, ust).includes(d.godzina)) throw new BladApi(409, "Salon nie przyjmuje o tej godzinie.");
  const t = znacznik();
  const wizyta: Wizyta = { id: noweId("w"), ...d, zgodaKontakt: false, status: "potwierdzona", zrodlo: "telefon", jezyk: "pl", utworzono: t, zmieniono: t };
  await baza.zmien("wizyty", (lista) => {
    if (lista.some((w) => w.salon === d.salon && w.data === d.data && w.godzina === d.godzina && w.status !== "odwolana")) throw new BladApi(409, "Ta godzina jest już zajęta.");
    lista.push(wizyta);
  });
  const wpis = await zapiszZmiany(ja, `Nowa wizyta: ${wizyta.imie}, ${wizyta.data} ${wizyta.godzina}, ${NAZWY_USLUG[wizyta.usluga].pl}, ${NAZWA_SALONU[wizyta.salon]}`, [
    { kolekcja: "wizyty", id: wizyta.id, przed: null, po: wizyta },
  ]);
  return odpowiedz(ja, wpis, 201);
});
