import { z } from "zod";
import { BladApi, cialo, obsluz, tenSamOrigin } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { baza } from "@/server/baza";
import { Data, Godzina, Wizyta } from "@/server/typy";
import { dzisiaj, minuty, minutyTeraz, znacznik } from "@/lib/czas";
import { odpowiedz, wymagajSalonu, zapiszZmiany } from "@/features/panel/serwer";
import { NAZWA_SALONU, slotyDnia } from "@/features/panel/wspolne";

/*
 * PATCH /api/panel/wizyty/[id] {status?, notatka?, data?, godzina?} -> {stan, wpis}   (wizyty: edytuje)
 * Przesunięcie sprawdza, czy salon przyjmuje o tej godzinie i czy termin jest wolny. Odwołanie = status "odwolana".
 */
const Zmiana = z
  .object({
    status: Wizyta.shape.status.optional(),
    notatka: z.string().trim().max(500).optional(),
    data: Data.optional(),
    godzina: Godzina.optional(),
  })
  .refine((d) => Object.keys(d).length > 0, "Nic do zmiany.");

const STATUS: Record<Wizyta["status"], string> = { nowa: "nowa", potwierdzona: "potwierdzona", odbyta: "odbyta", odwolana: "odwołana", nieobecnosc: "nieobecność" };

export const PATCH = obsluz(async (req, ctx: { params: Promise<{ id: string }> }) => {
  tenSamOrigin(req);
  const ja = await requirePracownik("wizyty", "edytuje");
  const { id } = await ctx.params;
  const d = await cialo(req, Zmiana);
  const [salony, wolne, ust] = await Promise.all([baza.czytaj("salony"), baza.czytaj("wolne"), baza.czytaj("ustawienia")]);
  let przed: Wizyta | null = null,
    po: Wizyta | null = null;
  await baza.zmien("wizyty", (lista) => {
    const w = lista.find((x) => x.id === id);
    if (!w) throw new BladApi(404, "Nie ma już tej wizyty.");
    wymagajSalonu(ja, w.salon);
    przed = structuredClone(w);
    const data = d.data ?? w.data,
      godzina = d.godzina ?? w.godzina;
    if (data !== w.data || godzina !== w.godzina) {
      const dzis = dzisiaj();
      if (data < dzis || (data === dzis && minuty(godzina) < minutyTeraz())) throw new BladApi(409, "Ten termin już minął. Wybierz późniejszy.");
      if (!slotyDnia(salony.find((s) => s.id === w.salon), data, wolne, ust).includes(godzina)) throw new BladApi(409, `Salon ${NAZWA_SALONU[w.salon]} nie przyjmuje wtedy wizyt.`);
      if (lista.some((x) => x.id !== w.id && x.salon === w.salon && x.data === data && x.godzina === godzina && x.status !== "odwolana"))
        throw new BladApi(409, `${godzina} w salonie ${NAZWA_SALONU[w.salon]} jest już zajęta.`);
      w.data = data;
      w.godzina = godzina;
    }
    if (d.status) w.status = d.status;
    if (d.notatka !== undefined) w.notatka = d.notatka;
    w.zmieniono = znacznik();
    po = structuredClone(w);
  });
  const a = przed as unknown as Wizyta,
    b = po as unknown as Wizyta;
  const opis =
    a.data !== b.data || a.godzina !== b.godzina
      ? `Przesunięta wizyta: ${b.imie}, ${a.data} ${a.godzina} na ${b.data} ${b.godzina}`
      : a.status !== b.status
        ? `Wizyta ${b.imie}, ${b.godzina}: ${STATUS[b.status]}`
        : `Notatka do wizyty: ${b.imie}, ${b.godzina}`;
  const wpis = await zapiszZmiany(ja, opis, [{ kolekcja: "wizyty", id, przed: a, po: b }]);
  return odpowiedz(ja, wpis);
});
