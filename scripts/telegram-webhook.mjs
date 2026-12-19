// Przełączanie bota Telegram na stronę publiczną (webhook) i z powrotem. Uruchamiaj z folderu strony:
//   node scripts/telegram-webhook.mjs stan                     co Telegram ma teraz ustawione (tylko odczyt)
//   node scripts/telegram-webhook.mjs ustaw https://adres      wiadomości bota idą na <adres>/api/telegram/webhook
//   node scripts/telegram-webhook.mjs usun                     webhook znika, bota znowu odbiera serwer na komputerze
//
// Token (TELEGRAM_BOT_TOKEN) i sekret (TELEGRAM_WEBHOOK_SECRET) bierze ze zmiennych środowiska, a gdy ich nie ma, z pliku
// .env: DOBNER_ENV_DIR, folder wyżej niż strona, F:\OKULISTA. Nigdy ich nie wypisuje. Bez TELEGRAM_WEBHOOK_SECRET liczy
// sekret z tokenu, tak samo jak serwer (src/app/api/telegram/webhook/route.ts).
// "ustaw" najpierw pyta stronę, czy to ona, czy ma ten sam sekret i czy jest w trybie webhook. Dopiero potem zmienia
// cokolwiek w Telegramie.
// Testy: TELEGRAM_API_ADRES=http://127.0.0.1:<port> (lokalna atrapa Telegrama), wtedy adres strony też może być lokalny.
import { createHmac } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const LOKALNY = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;
const strona = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function zPliku() {
  for (const folder of [process.env.DOBNER_ENV_DIR, path.resolve(strona, ".."), "F:\\OKULISTA"]) {
    const plik = folder && path.join(folder, ".env");
    if (plik && existsSync(plik)) return parseEnv(readFileSync(plik, "utf8"));
  }
  return {};
}
const plik = zPliku();
const zmienna = (n) => (process.env[n] ?? plik[n] ?? "").trim();

const token = zmienna("TELEGRAM_BOT_TOKEN");
const wlasny = zmienna("TELEGRAM_WEBHOOK_SECRET");
const sekret = wlasny || (token ? createHmac("sha256", token).update("dobner-webhook").digest("hex") : "");
const atrapa = zmienna("TELEGRAM_API_ADRES");

/** Tekst bez tokenu i sekretu, na wypadek gdyby trafiły do opisu błędu. */
const czysc = (s) => [token, sekret].filter(Boolean).reduce((t, x) => t.split(x).join("***"), String(s)).slice(0, 300);

class Stop extends Error {}

async function telegram(metoda, parametry = {}) {
  if (atrapa && !LOKALNY.test(atrapa)) throw new Stop("TELEGRAM_API_ADRES może wskazywać tylko na ten komputer (http://127.0.0.1:<port>).");
  let o;
  try {
    const r = await fetch(`${atrapa || "https://api.telegram.org"}/bot${token}/${metoda}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parametry),
      signal: AbortSignal.timeout(20_000),
    });
    o = await r.json();
  } catch {
    throw new Stop("Telegram nie odpowiada. Sprawdź internet i spróbuj jeszcze raz.");
  }
  if (!o?.ok) throw new Stop(`Telegram odmówił (${metoda}): ${czysc(o?.error_code ?? "?")} ${czysc(o?.description ?? "")}`);
  return o.result;
}

function adresStrony(tekst) {
  let u;
  try {
    u = new URL(tekst);
  } catch {
    throw new Stop("Podaj adres strony, np. node scripts/telegram-webhook.mjs ustaw https://optyka-dobner.vercel.app");
  }
  if (u.protocol !== "https:" && !(atrapa && LOKALNY.test(u.origin))) throw new Stop("Adres musi zaczynać się od https://");
  if (u.username || u.password) throw new Stop("Adres bez loginu i hasła, proszę.");
  return u.origin;
}

async function pobierz(adres, opcje = {}) {
  try {
    const r = await fetch(adres, { redirect: "manual", signal: AbortSignal.timeout(30_000), ...opcje });
    return { status: r.status, tresc: await r.json().catch(() => null) };
  } catch {
    throw new Stop(`Strona nie odpowiada: ${new URL(adres).origin}`);
  }
}

async function sprawdzStrone(origin) {
  /* najpierw bez sekretu: czy pod tym adresem naprawdę jest nasza strona */
  const z = await pobierz(`${origin}/api/zdrowie`);
  const t = z.tresc;
  if (z.status !== 200 || typeof t?.telegram !== "boolean" || typeof t?.sesja !== "boolean" || typeof t?.baza !== "string")
    throw new Stop(`Pod ${origin} nie ma strony Optyki Dobner (sprawdzone przez /api/zdrowie). Nic nie zmieniam.`);
  if (!t.telegram) throw new Stop("Strona nie ma tokenu bota. Dopisz TELEGRAM_BOT_TOKEN w ustawieniach Vercela i wyślij stronę jeszcze raz.");
  if (t.baza !== "supabase" || t.bazaDziala === false) throw new Stop("Strona nie ma działającej bazy, więc bot zapominałby, z kim jest połączony. Nic nie zmieniam.");

  const w = await pobierz(`${origin}/api/telegram/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": sekret },
    body: "{}",
  });
  if (w.status === 401)
    throw new Stop(
      [
        "Strona ma inny sekret webhooka niż ten komputer. Nic nie zmieniam.",
        "Najprościej: usuń TELEGRAM_WEBHOOK_SECRET w ustawieniach Vercela (i z pliku .env, jeśli tam jest), potem wyślij stronę",
        "jeszcze raz. Wtedy obie strony same liczą ten sam sekret z tokenu bota i nikt nie musi go przepisywać.",
        "Gdy to nie pomoże, na Vercelu jest inny TELEGRAM_BOT_TOKEN niż w pliku .env.",
      ].join("\n"),
    );
  if (w.status !== 200 || typeof w.tresc?.odbior !== "string") throw new Stop(`Strona działa na starszej wersji kodu (odpowiedź ${w.status}). Najpierw wyślij na Vercel nowy kod. Nic nie zmieniam.`);
  if (w.tresc.odbior !== "webhook") throw new Stop("Strona nie jest w trybie webhook. Ustaw na Vercelu TELEGRAM_ODBIOR=webhook, wyślij stronę jeszcze raz i powtórz. Nic nie zmieniam.");
}

async function stan() {
  const i = await telegram("getWebhookInfo");
  if (!i.url) {
    console.log("Webhook: nie ma. Bota odbiera serwer na komputerze (TELEGRAM_ODBIOR=strona).");
  } else {
    console.log(`Webhook: ${czysc(i.url)}`);
    console.log(`Rodzaje wiadomości: ${(i.allowed_updates ?? []).join(", ") || "domyślne"}`);
  }
  console.log(`Wiadomości w kolejce: ${i.pending_update_count ?? 0}`);
  if (i.last_error_date) console.log(`Ostatni błąd: ${new Date(i.last_error_date * 1000).toLocaleString("pl-PL")}, ${czysc(i.last_error_message ?? "?")}`);
  return i;
}

async function main() {
  const [co, adres] = process.argv.slice(2);
  if (!["ustaw", "usun", "stan"].includes(co)) throw new Stop("Użycie: node scripts/telegram-webhook.mjs stan | ustaw https://adres | usun");
  if (!token) throw new Stop("Nie ma TELEGRAM_BOT_TOKEN ani w zmiennych środowiska, ani w pliku .env.");
  if (co === "stan") return void (await stan());
  if (co === "usun") {
    await telegram("deleteWebhook", { drop_pending_updates: false });
    console.log("Webhook usunięty. Serwer na komputerze (TELEGRAM_ODBIOR=strona) przejmie bota w ciągu minuty.");
    return void (await stan());
  }
  const origin = adresStrony(adres ?? "");
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(sekret)) throw new Stop("TELEGRAM_WEBHOOK_SECRET może mieć tylko litery, cyfry, _ i - (najwyżej 256 znaków).");
  await sprawdzStrone(origin);
  await telegram("setWebhook", { url: `${origin}/api/telegram/webhook`, secret_token: sekret, allowed_updates: ["message", "callback_query"], max_connections: 5 });
  console.log("Webhook ustawiony. Bot pisze teraz ze strony publicznej, a serwer na komputerze sam zamilknie.");
  await stan();
}

try {
  await main();
} catch (e) {
  console.error(e instanceof Stop ? e.message : `Nieoczekiwany błąd: ${czysc(e instanceof Error ? e.message : e)}`);
  process.exitCode = 1;
}
