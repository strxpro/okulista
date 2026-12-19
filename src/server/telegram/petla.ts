import "server-only";
import { z } from "zod";
import { BladTg, sprawdzBota, tg } from "./api";
import { podlaczPowiadomienia, uruchomHarmonogram } from "./harmonogram";
import { obsluzAktualizacje } from "./obsluga";
import { czytajStan, przeniesZPodgladu, zmienStan } from "./stan";
import { bezserwerowo, log, sen, tgGlobal, token, trybOdbioru } from "./wspolne";

/*
 * Start bota w procesie serwera Next (src/instrumentation.ts -> uruchomTelegram()).
 *
 * TELEGRAM_ODBIOR (F:\OKULISTA\.env):
 *   "strona"  - ten serwer odbiera wiadomości długim odpytywaniem (getUpdates) i wysyła raporty. Tryb lokalny.
 *   "webhook" - Telegram woła POST /api/telegram/webhook (Vercel). Tu tylko podłączenie powiadomień; raporty sprawdza
 *               zwykły ruch i cron (harmonogram.ts), bo zegar nie przeżywa między zapytaniami.
 *   brak      - bot wyłączony w tym procesie (np. drugi serwer albo podgląd rozpiski ma odbiór).
 * Na jeden token wolno mieć jednego odbiorcę: dwa procesy z getUpdates dostają 409 i dublują raporty.
 * Dlatego podgląd rozpiski (serwer/serwer.py) przy TELEGRAM_ODBIOR=strona nie odpytuje.
 * Gdy strona na Vercelu ma ustawiony webhook, getUpdates na komputerze dostaje 409: pętla czeka i co minutę pyta
 * ponownie, a raporty i powiadomienia stąd milczą. Po usunięciu webhooka komputer sam wraca do odbierania.
 *
 * Pętla jest jedna na proces: wersja na globalThis, a start nowej (np. ponowne register() w trybie dev) przerywa
 * poprzednią w trakcie getUpdates (AbortController), więc nigdy nie ma dwóch naraz.
 */
export async function uruchomTelegram(): Promise<void> {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const tryb = trybOdbioru();
  if (tryb === "wylaczony") {
    log("odbior wylaczony (TELEGRAM_ODBIOR nie jest 'strona' ani 'webhook')");
    return;
  }
  /* Vercel (serverless): instancje zasypiają, więc długie odpytywanie nie ma sensu i dublowałoby odbiór z komputera */
  if (bezserwerowo() && tryb === "strona") {
    log("Vercel: odbior 'strona' (getUpdates) wylaczony, bot dziala lokalnie");
    return;
  }
  if (!token()) {
    log("brak TELEGRAM_BOT_TOKEN, bot nie startuje");
    return;
  }
  tgGlobal.uruchomiony = true;
  /* od razu, nie w tle: pierwsze zapytanie na świeżej instancji może być właśnie rezerwacją */
  podlaczPowiadomienia();
  if (bezserwerowo()) return;
  /* w tle: register() musi skończyć się szybko, bo serwer czeka na nie przed pierwszym zapytaniem */
  void start(tryb).catch((err: unknown) => log("start", err instanceof Error ? err.message.slice(0, 160) : "?"));
}

/**
 * Zapasowy start z tras API (/api/telegram/*, /api/zdarzenia): gdy serwer wystartował, zanim kod bota istniał,
 * albo register() z jakiegoś powodu go nie uruchomił. Tani: tylko sprawdzenie flagi na globalThis.
 */
export function upewnijSieZeDziala() {
  if (tgGlobal.uruchomiony || process.env.NEXT_PHASE === "phase-production-build") return;
  if (trybOdbioru() === "wylaczony" || !token()) return;
  void uruchomTelegram();
}

async function start(tryb: "strona" | "webhook") {
  try {
    await przeniesZPodgladu();
  } catch (err) {
    log("przeniesienie z podgladu", err instanceof Error ? err.message.slice(0, 120) : "?");
  }
  const ok = await sprawdzBota();
  log("bot", ok ? `@${tgGlobal.bot.nazwa ?? "?"}` : ok === false ? "token odrzucony" : "brak polaczenia", "tryb", tryb);
  uruchomHarmonogram();
  if (tryb === "strona") void petla();
}

const Lista = z.array(z.object({ update_id: z.number().int() }).passthrough());

async function petla() {
  const p = tgGlobal.petla;
  const wersja = ++p.wersja;
  p.przerwij?.abort();
  p.dziala = true;
  let bledy = 0;
  log("odbior: start (getUpdates)");
  while (p.wersja === wersja) {
    const ac = new AbortController();
    p.przerwij = ac;
    try {
      const st = await czytajStan();
      const ups = await tg("getUpdates", { ...(st.offset ? { offset: st.offset } : {}), timeout: 25, allowed_updates: ["message", "callback_query"] }, Lista, 40_000, ac.signal);
      p.ostatniOdbior = Date.now();
      p.ostatniBlad = null;
      if (p.konflikt) log("odbior: wraca na ten serwer");
      p.konflikt = false;
      bledy = 0;
      for (const u of ups) {
        if (p.wersja !== wersja) break;
        await zmienStan((s) => {
          s.offset = Math.max(s.offset, u.update_id + 1);
        });
        try {
          await obsluzAktualizacje(u);
        } catch (err) {
          log("obsluga", err instanceof BladTg ? `${err.kod} ${err.opis}` : err instanceof Error ? err.message.slice(0, 160) : "?");
        }
      }
    } catch (err) {
      if (p.wersja !== wersja) break;
      const b = err instanceof BladTg ? err : new BladTg(-1, err instanceof Error ? err.message.slice(0, 80) : "?");
      p.ostatniBlad = `${b.kod} ${b.opis}`;
      bledy++;
      if (b.kod === 409) {
        if (/webhook/i.test(b.opis)) {
          if (!p.konflikt) log("409: bota obsluguje strona na Vercelu (webhook). Ten serwer milczy i pyta co minute, czy wrocic.");
          p.konflikt = true;
          await sen(60_000);
        } else {
          log("409: inny odbiorca na tym tokenie (drugi serwer). Czekam 15 s.");
          await sen(15_000);
        }
      } else if (b.kod === 429) {
        await sen(Math.max(1, b.czekaj) * 1000);
      } else if (b.kod === 401 || b.kod === 404 || b.kod === 0) {
        tgGlobal.bot.ok = false;
        log("token odrzucony albo brak tokenu, ponowna proba za 2 min");
        await sen(120_000);
      } else {
        if (bledy <= 3 || bledy % 20 === 0) log("getUpdates", b.kod, b.opis);
        await sen(Math.min(60_000, 2000 * 2 ** Math.min(bledy, 5)));
      }
    }
  }
  if (p.wersja === wersja) p.dziala = false;
}

/** Zatrzymanie pętli (np. przed testem albo przy wyłączaniu). */
export function zatrzymajTelegram() {
  tgGlobal.petla.wersja++;
  tgGlobal.petla.przerwij?.abort();
  tgGlobal.petla.dziala = false;
  if (tgGlobal.harmonogram.timer) clearInterval(tgGlobal.harmonogram.timer);
  tgGlobal.harmonogram.timer = null;
}
