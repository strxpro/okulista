import { z } from "zod";
import { cialo, obsluz, ok, tenSamOrigin } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { baza, dopiszHistorie } from "@/server/baza";
import { KOLEKCJE } from "@/lib/typy-wspolne";

/*
 * POST /api/dane/reset {kolekcja?} -> {ok: true}. Przywraca dane przykładowe (jedną kolekcję albo wszystkie
 * poza historią i stanem Telegrama). Tylko właściciel (ustawienia: edytuje). Po sukcesie klient emituje "dane:zmiana".
 */
const Dane = z.object({ kolekcja: z.enum(KOLEKCJE).optional() });

export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  const ja = await requirePracownik("ustawienia", "edytuje");
  const { kolekcja } = await cialo(req, Dane);
  if (kolekcja) await baza.resetuj(kolekcja);
  else for (const k of KOLEKCJE) if (k !== "historia" && k !== "telegram") await baza.resetuj(k);
  await dopiszHistorie({
    kto: { id: ja.id, nazwa: `${ja.imie} ${ja.nazwisko}`.trim() },
    kolekcja: kolekcja ?? "ustawienia",
    akcja: "zmien",
    opis: kolekcja ? `Przywrócone dane przykładowe: ${kolekcja}` : "Przywrócone wszystkie dane przykładowe",
  });
  return ok({ ok: true });
});
