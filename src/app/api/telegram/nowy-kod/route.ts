import { limit, obsluz, ok, tenSamOrigin } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { nowyKod } from "@/server/telegram/panel";

/*
 * POST /api/telegram/nowy-kod (Ustawienia: edytuje) -> stan jak GET /api/telegram/stan, z nowym kodem na 30 minut.
 * 409, gdy bot jest połączony: najpierw rozłączenie, o którym dowiaduje się dotychczasowy czat.
 */
export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  await requirePracownik("ustawienia", "edytuje");
  limit(req, "tg-kod", 20, 600_000);
  return ok(await nowyKod());
});
