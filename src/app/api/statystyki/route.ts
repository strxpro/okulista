import { z } from "zod";
import { obsluz, ok, parametry } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { statystyki } from "@/server/telegram/statystyki";

/*
 * GET /api/statystyki?zakres=7d|30d|90d (panel, Statystyki: widzi) -> Statystyki (src/server/telegram/statystyki.ts).
 * Sumy ze zdarzeń bez ciasteczek. Póki prawdziwych danych jest mało, liczby zawierają dane przykładowe
 * i odpowiedź ma przykladowe: true (oraz dane_przykladowe: true dla panelu). Pełny opis pól: ARCH.md, rozdział Telegram.
 */
const Zapytanie = z.object({ zakres: z.enum(["7d", "30d", "90d"]).default("7d") });

export const GET = obsluz(async (req) => {
  await requirePracownik("statystyki", "widzi");
  const { zakres } = parametry(req, Zapytanie);
  return ok(await statystyki(zakres));
});
