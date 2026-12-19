import { obsluz, ok } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { budujStan } from "@/features/panel/serwer";

/* GET /api/panel/stan -> StanPanelu: wszystko, co zalogowany pracownik może widzieć (jego obszary i salony). */
export const GET = obsluz(async () => {
  const ja = await requirePracownik();
  return ok(await budujStan(ja));
});
