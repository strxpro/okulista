import { z } from "zod";
import { BladApi, cialo, obsluz, ok, tenSamOrigin } from "@/server/api";
import { maDostep, requirePracownik } from "@/server/auth";
import { baza } from "@/server/baza";
import { Godzina, Ustawienia, UstawieniaTelegrama } from "@/server/typy";
import { odpowiedz, zapiszZmiany } from "@/features/panel/serwer";

/*
 * GET   /api/panel/ustawienia -> {ustawienia}          (każdy zalogowany: motyw; reszta do odczytu)
 * PATCH /api/panel/ustawienia {...część ustawień, telegram?: {...część}} -> {stan, wpis}
 *   motywPanelu może zmienić każdy zalogowany (bez wpisu w historii), resztę tylko ustawienia: edytuje.
 *   telegram = ten sam zapis, który czyta bot (raporty, dni 1..7 od poniedziałku, godziny "GG:MM", statystyki, mile, jezyk).
 */
export const GET = obsluz(async () => {
  await requirePracownik();
  return ok({ ustawienia: await baza.czytaj("ustawienia") });
});

const Zmiana = z
  .object({
    sobotaSkoczow: z.boolean().optional(),
    motywPanelu: Ustawienia.shape.motywPanelu.optional(),
    dniRezerwacji: Ustawienia.shape.dniRezerwacji.optional(),
    miesiaceWizyt: Ustawienia.shape.miesiaceWizyt.optional(),
    czatWlaczony: z.boolean().optional(),
    telegram: z
      .object({
        raporty: z.boolean().optional(),
        dni: z.array(z.number().int().min(1).max(7)).min(1, "Zostaw przynajmniej jeden dzień.").max(7).optional(),
        godziny: z.array(Godzina).min(1, "Zostaw przynajmniej jedną godzinę.").max(6, "Najwyżej sześć pór dziennie.").optional(),
        statystyki: z.boolean().optional(),
        mile: z.boolean().optional(),
        jezyk: UstawieniaTelegrama.shape.jezyk.optional(),
      })
      .optional(),
  })
  .refine((d) => Object.keys(d).length > 0, "Nic do zmiany.");

const g2 = (g: string) => {
  const [h, m] = g.split(":");
  return `${h.padStart(2, "0")}:${m}`;
};

export const PATCH = obsluz(async (req) => {
  tenSamOrigin(req);
  const ja = await requirePracownik();
  const d = await cialo(req, Zmiana);
  const tylkoMotyw = Object.keys(d).every((k) => k === "motywPanelu");
  if (!tylkoMotyw && !maDostep(ja, "ustawienia", "edytuje")) throw new BladApi(403, "Nie masz prawa zmieniać ustawień.");
  const w = await baza.zmien("ustawienia", (u) => {
    const przed = structuredClone(u);
    const { telegram, ...reszta } = d;
    for (const [k, v] of Object.entries(reszta)) if (v !== undefined) (u as Record<string, unknown>)[k] = v;
    if (telegram) {
      for (const [k, v] of Object.entries(telegram)) if (v !== undefined) (u.telegram as Record<string, unknown>)[k] = v;
      if (telegram.dni) u.telegram.dni = [...new Set(telegram.dni)].sort();
      if (telegram.godziny) u.telegram.godziny = [...new Set(telegram.godziny.map(g2))].sort();
    }
    return { przed, po: structuredClone(u) };
  });
  if (tylkoMotyw) return odpowiedz(ja, null);
  const t = d.telegram ?? {};
  const opis =
    d.sobotaSkoczow !== undefined
      ? `Sobota w Skoczowie: ${d.sobotaSkoczow ? "otwarte" : "zamknięte"}`
      : t.raporty !== undefined
        ? `Raporty na Telegramie: ${t.raporty ? "włączone" : "wyłączone"}`
        : t.dni
          ? "Raporty na Telegramie: zmienione dni"
          : t.godziny
            ? `Raporty na Telegramie: godziny ${w.po.telegram.godziny.join(", ")}`
            : t.statystyki !== undefined
              ? `Statystyki w raporcie: ${t.statystyki ? "tak" : "nie"}`
              : t.mile !== undefined
                ? `Coś miłego w raporcie: ${t.mile ? "tak" : "nie"}`
                : t.jezyk
                  ? `Język raportu: ${t.jezyk.toUpperCase()}`
                  : d.czatWlaczony !== undefined
                    ? `Czat na stronie: ${d.czatWlaczony ? "włączony" : "wyłączony"}`
                    : "Zmienione ustawienia";
  return odpowiedz(ja, await zapiszZmiany(ja, opis, [{ kolekcja: "ustawienia", id: "ustawienia", przed: w.przed, po: w.po }]));
});
