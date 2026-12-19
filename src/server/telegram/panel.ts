import "server-only";
import { BladApi } from "@/server/api";
import { baza } from "@/server/baza";
import type { Ustawienia } from "@/server/typy";
import { BladTg, sprawdzBota, wyslij } from "./api";
import { wyslijRaport } from "./harmonogram";
import { czytajStan, kodParowania, rozlacz } from "./stan";
import { nastepny } from "./teksty";
import { log, nazwaBota, slowa, tgGlobal, token, trybOdbioru } from "./wspolne";

/*
 * Dane i akcje dla panelu (route handlery /api/telegram/*). Kształt odpowiedzi jak w serwer/api/telegram.py,
 * żeby panel (features/panel/dane-zdalne.ts) działał bez zmian. Token nigdy nie wychodzi poza serwer.
 */
export type StanDlaPanelu = {
  bot: string;
  token_ok: boolean | null;
  polaczony: boolean;
  imie: string | null;
  polaczony_od: string | null;
  kod: string | null;
  kod_wazny_do: string | null;
  kod_sekund: number | null;
  link: string;
  ustawienia: Ustawienia["telegram"];
  nastepny: string | null;
  nastepny_opis: string | null;
  odbior: "strona" | "webhook" | "wylaczony";
  odbior_dziala: boolean;
  ostatni_odbior: string | null;
  raporty_wyslane: number;
};

/** zKodem = false dla osoby, która Ustawienia tylko ogląda: kod parowania daje pełną władzę nad botem, więc go nie dostaje. */
export async function stanDlaPanelu(zKodem = true): Promise<StanDlaPanelu> {
  if (token() && (tgGlobal.bot.ok === null || Date.now() - tgGlobal.bot.kiedy > 10 * 60_000)) await sprawdzBota();
  const st0 = await czytajStan();
  /* niepołączony bot zawsze ma ważny kod do pokazania w panelu */
  if (!st0.czat) await kodParowania(false);
  const [st, ust] = await Promise.all([czytajStan(), baza.czytaj("ustawienia")]);
  const bot = nazwaBota();
  const kod = zKodem && !st.czat && st.kod ? st.kod : null;
  const n = nastepny(ust.telegram, !!st.czat, st.raporty, slowa("pl"));
  const tryb = trybOdbioru();
  const p = tgGlobal.petla;
  return {
    bot: `@${bot}`,
    token_ok: token() ? tgGlobal.bot.ok : false,
    polaczony: !!st.czat,
    imie: st.czat?.imie ?? null,
    polaczony_od: st.czat?.od ?? null,
    kod: kod?.wartosc ?? null,
    kod_wazny_do: kod?.wazneDo ?? null,
    kod_sekund: kod ? Math.max(0, Math.round((Date.parse(kod.wazneDo) - Date.now()) / 1000)) : null,
    link: `https://t.me/${bot}${kod ? `?start=${kod.wartosc}` : ""}`,
    ustawienia: structuredClone(ust.telegram),
    nastepny: n?.kiedy ?? null,
    nastepny_opis: n?.opis ?? null,
    odbior: tryb,
    odbior_dziala: tryb === "webhook" ? true : tryb === "strona" ? p.dziala && (!p.ostatniOdbior || Date.now() - p.ostatniOdbior < 120_000) : false,
    ostatni_odbior: p.ostatniOdbior ? new Date(p.ostatniOdbior).toISOString() : null,
    raporty_wyslane: (st.wyslane ?? []).filter((x) => x.rodzaj === "raport").length,
  };
}

export async function nowyKod(): Promise<StanDlaPanelu> {
  if (!(await kodParowania(true))) throw new BladApi(409, "Bot jest już połączony. Najpierw go rozłącz, potem weź nowy kod.");
  return stanDlaPanelu();
}

/** Rozłączenie: stary czat dostaje jedno neutralne pożegnanie (i znika mu klawiatura), potem bot milczy. */
export async function rozlaczBota(): Promise<StanDlaPanelu> {
  const byl = await rozlacz();
  if (byl && token()) {
    const s = slowa((await baza.czytaj("ustawienia")).telegram.jezyk);
    tgGlobal.pozegnania.add(byl);
    try {
      await wyslij(byl, s.polaczenie.rozlaczono, { usunKlawiature: true });
    } catch (e) {
      log("pozegnanie", e instanceof BladTg ? e.kod : "?");
    } finally {
      tgGlobal.pozegnania.delete(byl);
    }
  }
  return stanDlaPanelu();
}

export type WynikTestu = { ok: true; wyslano: string } | { blad: string; status: number };

export async function testowyRaport(): Promise<WynikTestu> {
  if (!token()) return { status: 503, blad: "Na serwerze nie ma tokenu bota. Dopisz TELEGRAM_BOT_TOKEN w pliku .env." };
  const st = await czytajStan();
  if (!st.czat) return { status: 409, blad: "Bot nie jest jeszcze połączony. Wyślij mu kod z panelu i spróbuj jeszcze raz." };
  try {
    await wyslijRaport("test");
    return { ok: true, wyslano: new Date().toISOString() };
  } catch (e) {
    const b = e instanceof BladTg ? e : null;
    if (b?.kod === 401 || b?.kod === 404) return { status: 503, blad: "Telegram nie przyjmuje tokenu bota. Sprawdź TELEGRAM_BOT_TOKEN w pliku .env." };
    if (b?.kod === 403) return { status: 502, blad: "Bot jest zablokowany w Telegramie. Odblokuj go w rozmowie z botem i spróbuj jeszcze raz." };
    if (b?.kod === 400) return { status: 502, blad: "Telegram nie zna tego czatu. Rozłącz bota i połącz go jeszcze raz nowym kodem." };
    log("test", b ? `${b.kod} ${b.opis}` : "?");
    return { status: 502, blad: "Telegram teraz nie odpowiada. Spróbuj jeszcze raz za chwilę." };
  }
}
