import { obsluz, ok, tenSamOrigin } from "@/server/api";
import { CIASTKO, OPCJE_CIASTKA } from "@/server/auth";

/* POST /api/auth/wylogowanie {} -> {ok: true}, usuwa ciasteczko sesji. */
export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  const odp = ok({ ok: true });
  odp.cookies.set(CIASTKO, "", { ...OPCJE_CIASTKA, maxAge: 0 });
  return odp;
});
