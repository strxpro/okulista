import { createHash, timingSafeEqual } from "node:crypto";
import { blad, obsluz, ok } from "@/server/api";
import { nalezne } from "@/server/przypomnienia";
import { pocztaGotowa } from "@/server/poczta";
import { wyslijPrzypomnienie } from "@/features/newsletter/listy";
import { oddaj, oznacz, zajmij } from "@/features/newsletter/serwer";
import { sprawdzRaporty } from "@/features/telegram/serwer";
import { dzisiaj } from "@/lib/czas";

/*
 * GET /api/cron/przypomnienia: raz dziennie woła Vercel (vercel.json, "crons") z nagłówkiem Authorization: Bearer CRON_SECRET.
 * Bez CRON_SECRET w ustawieniach trasa jest zamknięta. Bez poczty (RESEND_API_KEY, MAIL_OD) nic nie wysyła i nic nie zmienia.
 * Każde przypomnienie najpierw dostaje stan "wysylane", dopiero potem idzie list: przerwany albo powtórzony przebieg
 * nie wyśle go drugi raz. Wynik to same liczby, bez adresów.
 */
export const maxDuration = 60;
const NARAZ = 30;
const PRZERWA_MS = 600; /* limit dostawcy: kilka listów na sekundę */

const skrot = (s: string) => createHash("sha256").update(s).digest();

export const GET = obsluz(async (req) => {
  const sekret = process.env.CRON_SECRET?.trim();
  if (!sekret || !timingSafeEqual(skrot(req.headers.get("authorization") ?? ""), skrot(`Bearer ${sekret}`))) return blad(401, "Brak dostępu.");

  /* zaległy raport na Telegram, gdyby od ustawionej pory nikt nie odwiedził strony */
  await sprawdzRaporty().catch(() => null);

  const lista = await nalezne(dzisiaj());
  const wynik = { poczta: pocztaGotowa(), doWyslania: lista.length, wyslane: 0, bledy: 0, czeka: lista.length };
  if (!wynik.poczta) return ok(wynik);

  for (const p of lista.slice(0, NARAZ)) {
    if (!(await zajmij(p.id))) continue;
    const w = await wyslijPrzypomnienie(p).catch(() => "niepewny" as const);
    if (w === "pozniej") {
      /* limit albo ustawienia dostawcy: reszta też by nie przeszła, wracamy do niej jutro */
      await oddaj(p.id);
      break;
    }
    await oznacz(p.id, w === "wyslany" ? "wyslane" : "blad");
    if (w === "wyslany") wynik.wyslane++;
    else wynik.bledy++;
    wynik.czeka--;
    await new Promise((r) => setTimeout(r, PRZERWA_MS));
  }
  return ok(wynik);
});