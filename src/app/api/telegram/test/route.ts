import { blad, limit, obsluz, ok, tenSamOrigin } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { testowyRaport } from "@/server/telegram/panel";

/*
 * POST /api/telegram/test (Ustawienia: edytuje) -> {ok: true, wyslano} albo {blad}:
 *   409 bot niepołączony, 503 brak albo zły token, 502 Telegram odrzucił wiadomość lub nie odpowiada.
 * Próbny raport idzie tylko do sparowanego czatu właściciela.
 */
export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  await requirePracownik("ustawienia", "edytuje");
  limit(req, "tg-test", 6, 600_000);
  const w = await testowyRaport();
  return "ok" in w ? ok(w) : blad(w.status, w.blad);
});
