import { z } from "zod";
import { BladApi, cialo, limit, obsluz, ok, tenSamOrigin } from "@/server/api";
import { wypisz } from "@/features/newsletter/serwer";

/*
 * POST /api/newsletter/wypisz { t } -> { ok: true }. Usuwa adres z newslettera i z przypomnień o soczewkach.
 * Przycisk na stronie /wypisz wysyła JSON. Program pocztowy (wypisanie jednym kliknięciem, RFC 8058) wysyła zwykły
 * formularz z tokenem w adresie: ?t=... . Samo otwarcie linku (GET) niczego nie usuwa.
 */
const Token = z.string().min(10, "Ten link jest niepełny.").max(300, "Ten link jest nieprawidłowy.");

export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  limit(req, "newsletter-wypis", 20, 60_000);
  const zAdresu = Token.safeParse(req.nextUrl.searchParams.get("t"));
  const t = zAdresu.success ? zAdresu.data : (await cialo(req, z.object({ t: Token }))).t;
  if (!(await wypisz(t))) throw new BladApi(400, "Ten link jest nieprawidłowy albo niepełny.");
  return ok({ ok: true });
});