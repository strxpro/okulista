import { obsluz, tenSamOrigin } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { cofnijWpis, odpowiedz } from "@/features/panel/serwer";

/*
 * POST /api/panel/historia/[id]/cofnij -> {stan, wpis}   (wpis = nowy wpis "Cofnięte: ...", bez możliwości cofnięcia)
 * 404 brak wpisu, 409 już cofnięte albo dane zmieniły się później, 403 brak prawa edycji obszaru (albo cudza zmiana i nie właściciel).
 */
export const POST = obsluz(async (req, ctx: { params: Promise<{ id: string }> }) => {
  tenSamOrigin(req);
  const ja = await requirePracownik();
  const { id } = await ctx.params;
  await cofnijWpis(ja, id);
  return odpowiedz(ja, null);
});
