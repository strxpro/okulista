import type { NextRequest } from "next/server";
import { obsluz, ok } from "@/server/api";
import { baza } from "@/server/baza";
import { pobierzPracownika } from "@/server/auth";
import { maKlucz, odswiezListe, stanModeli } from "@/features/czat/serwer/groq";

/*
 * GET /api/czat/stan -> {dziala, wlaczony, model}
 *   dziala: klucz Groq jest ustawiony i właściciel nie wyłączył czatu (przycisk czatu chowa się, gdy wlaczony = false).
 *   Zalogowany pracownik dostaje też kandydatów i kary modeli; ?odswiez=1 wymusza nową listę modeli z Groq.
 * Nigdy nie zwraca klucza.
 */
export const GET = obsluz(async (req: NextRequest) => {
  const [ustawienia, pracownik] = await Promise.all([baza.czytaj("ustawienia"), pobierzPracownika()]);
  const klucz = maKlucz();
  if (pracownik && klucz && req.nextUrl.searchParams.get("odswiez")) await odswiezListe(true);
  const m = stanModeli();
  return ok({
    dziala: klucz && ustawienia.czatWlaczony,
    wlaczony: ustawienia.czatWlaczony,
    model: m.model,
    /* asystent panelu działa niezależnie od włącznika czatu na stronie, potrzebny tylko klucz i zalogowany pracownik */
    ...(pracownik ? { panel: klucz, kandydaci: m.kandydaci, kara: m.kara } : {}),
  });
});
