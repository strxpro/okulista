import { obsluz, ok } from "@/server/api";
import { maDostep, requirePracownik } from "@/server/auth";
import { raportPrzyOkazji } from "@/server/telegram/harmonogram";
import { stanDlaPanelu } from "@/server/telegram/panel";
import { upewnijSieZeDziala } from "@/server/telegram/petla";

/*
 * GET /api/telegram/stan (panel, Ustawienia: widzi) ->
 *   {bot: "@nazwa", token_ok, polaczony, imie, polaczony_od, kod, kod_wazny_do, kod_sekund, link,
 *    ustawienia, nastepny, nastepny_opis, odbior, odbior_dziala, ostatni_odbior, raporty_wyslane}
 * Gdy bot nie jest połączony, zawsze jest ważny kod parowania (30 minut), ale dostaje go tylko osoba z prawem
 * Ustawienia: edytuje (kod i link z kodem; inni mają kod: null). Token nigdy nie wychodzi z serwera.
 */
export const maxDuration = 60; /* raport może wyjść po odpowiedzi (after) */

export const GET = obsluz(async () => {
  const ja = await requirePracownik("ustawienia", "widzi");
  upewnijSieZeDziala();
  raportPrzyOkazji();
  return ok(await stanDlaPanelu(maDostep(ja, "ustawienia", "edytuje")));
});
