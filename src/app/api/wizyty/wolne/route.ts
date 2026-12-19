import { z } from "zod";
import { limit, obsluz, ok, parametry } from "@/server/api";
import { Data, SalonIdS } from "@/server/typy";
import { USLUGI } from "@/lib/typy-wspolne";
import { daneSalonow, dniSalonu } from "@/features/wizyta/serwer/dostepnosc";

/*
 * GET /api/wizyty/wolne?salon=skoczow&od=2026-12-16&dni=14&usluga=badanie
 * -> { dni: [{ data, otwarte, powod?, godziny: [{ g, wolne }] }], dzis, granica }
 * Liczone na serwerze z godzin salonu, sobót, świąt, istniejących wizyt i czasu usługi. Bez danych osób.
 * Domyślnie od jutra, 14 dni; najwyżej do końca trzeciego miesiąca po bieżącym (ustawienia.miesiaceWizyt).
 */
const Parametry = z.object({
  salon: SalonIdS,
  od: Data.optional(),
  dni: z.coerce.number().int().min(1).max(130).default(14),
  usluga: z.enum(USLUGI).optional(),
});

export const GET = obsluz(async (req) => {
  limit(req, "wizyty-wolne", 120, 60_000);
  const p = parametry(req, Parametry);
  const d = await daneSalonow();
  return ok({ dni: dniSalonu(d, p.salon, p.od ?? d.jutro, p.dni), dzis: d.dzis, granica: d.granica });
});
