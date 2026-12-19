import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { BladApi, obsluz, ok, tenSamOrigin } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { baza } from "@/server/baza";
import { raportPrzyOkazji } from "@/server/telegram/harmonogram";
import { dlaNas, obsluzAktualizacje } from "@/server/telegram/obsluga";
import { czytajStan, zajmijKlucz, zmienStan } from "@/server/telegram/stan";
import { poOdpowiedzi, suchy, tgGlobal, token, trybOdbioru, type WyslaneNaSucho } from "@/server/telegram/wspolne";

/*
 * POST /api/telegram/webhook: odbiór aktualizacji od Telegrama w produkcji (TELEGRAM_ODBIOR=webhook).
 *
 * Telegram dokleja nagłówek X-Telegram-Bot-Api-Secret-Token. Sprawdzamy go stałoczasowo z sekretem:
 *   TELEGRAM_WEBHOOK_SECRET z ustawień serwera, a jeśli go nie ma: HMAC-SHA256(token bota, "dobner-webhook") w hex.
 * Bez zgodnego nagłówka -> 401 i nic się nie dzieje.
 *
 * Kolejność (serverless, każde zapytanie może trafić na inną instancję):
 *   1. obcy czat bez kodu parowania -> 200, bez zapisu w bazie,
 *   2. rezerwacja numeru aktualizacji w bazie, jeszcze przed odpowiedzią. Telegram powtarza aktualizację, gdy odpowiedź
 *      się spóźni: druga jest pomijana. Gdy baza nie działa -> 500 i Telegram spróbuje później, więc nic nie ginie,
 *   3. odpowiedź 200, a obsługa idzie w after(): Vercel trzyma funkcję, aż się skończy (najwyżej maxDuration).
 * Ciało bez update_id -> {odbior: tryb}: tak scripts/telegram-webhook.mjs sprawdza, czy sekret się zgadza.
 *
 * Tryb próbny (tylko poza produkcją): nagłówek "x-dobner-proba: 1" + zalogowany pracownik z prawem Ustawienia: edytuje.
 * Aktualizacja przechodzi przez całą obsługę, ale nic nie idzie do Telegrama: odpowiedź {wyslane: [...]} pokazuje,
 * co bot by wysłał. Czat z próby trafia na listę testowych, do których nic nigdy nie wychodzi naprawdę.
 */
export const maxDuration = 60;

function sekret(): string {
  const s = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (s) return s;
  const t = token();
  return t ? createHmac("sha256", t).update("dobner-webhook").digest("hex") : "";
}

/* porównujemy skróty równej długości, więc czas odpowiedzi nie zdradza nawet długości sekretu */
const skrot = (s: string) => createHash("sha256").update(s).digest();
function zgodny(naglowek: string | null): boolean {
  const s = sekret();
  return !!s && !!naglowek && timingSafeEqual(skrot(naglowek), skrot(s));
}

async function proba(req: NextRequest) {
  if (process.env.NODE_ENV === "production") throw new BladApi(404, "Nie ma takiej strony.");
  tenSamOrigin(req);
  await requirePracownik("ustawienia", "edytuje");
  let surowe: unknown;
  try {
    surowe = await req.json();
  } catch {
    throw new BladApi(400, "Nieprawidłowe dane zapytania.");
  }
  const u = (surowe ?? {}) as { message?: { chat?: { id?: unknown } }; callback_query?: { message?: { chat?: { id?: unknown } } } };
  const czat = Number(u.message?.chat?.id ?? u.callback_query?.message?.chat?.id);
  /* czat z próby trafia na listę testowych (do niego nic nie wychodzi naprawdę), ale nigdy sparowany czat właściciela:
     inaczej bot po próbie milczałby wobec właściciela (raporty, powiadomienia) aż do restartu serwera */
  if (Number.isFinite(czat) && (await czytajStan()).czat?.id !== czat) tgGlobal.testowe.add(czat);
  const wyslane: WyslaneNaSucho[] = [];
  await suchy.run(wyslane, () => obsluzAktualizacje(surowe));
  return ok({ wyslane });
}

const przyjete = () => new Response(null, { status: 200 });

export const POST = obsluz(async (req) => {
  if (req.headers.get("x-dobner-proba") === "1") return proba(req);
  if (!zgodny(req.headers.get("x-telegram-bot-api-secret-token"))) return new Response(null, { status: 401 });
  let surowe: unknown;
  try {
    surowe = await req.json();
  } catch {
    return przyjete();
  }
  const tryb = trybOdbioru();
  const id = (surowe as { update_id?: unknown } | null)?.update_id;
  if (typeof id !== "number" || !Number.isSafeInteger(id)) return ok({ odbior: tryb });
  if (tryb !== "webhook") return przyjete(); /* inny tryb: przyjmij i zignoruj */

  raportPrzyOkazji();
  baza.odswiez(); /* poprzednią wiadomość mogła obsłużyć inna instancja: czytamy stan z bazy, nie z pamięci */
  if (!(await dlaNas(surowe))) return przyjete();
  const nowa = await zmienStan((s) => zajmijKlucz(s, `u:${id}`));
  if (nowa) poOdpowiedzi("webhook", () => obsluzAktualizacje(surowe));
  return przyjete();
});
