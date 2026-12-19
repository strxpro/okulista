import { obsluz, ok } from "@/server/api";
import { jawny, requirePracownik } from "@/server/auth";

/* GET /api/auth/ja -> {pracownik} (bez hasła) albo 401 {blad}. */
export const GET = obsluz(async () => {
  const p = await requirePracownik();
  return ok({ pracownik: jawny(p) });
});
