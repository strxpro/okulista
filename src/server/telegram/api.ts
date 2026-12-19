import "server-only";
import { z } from "zod";
import { baza } from "@/server/baza";
import { bezserwerowo, log, sen, suchy, tgGlobal, token, type Klawiatura } from "./wspolne";

/*
 * Klient Bot API (https://core.telegram.org/bots/api). Token tylko z process.env.TELEGRAM_BOT_TOKEN; nigdy go nie
 * wypisujemy, nie logujemy i nie oddajemy w błędach (adres zapytania zawiera token, więc błędy niosą tylko kod i opis
 * z Telegrama, z tokenem zamienionym na ***). Odpowiedzi Telegrama zawsze przez zod.
 *
 * Bezpiecznik: wyslij() pisze wyłącznie do sparowanego czatu właściciela (stan w kolekcji "telegram") albo jeden raz
 * do czatu, który właśnie odłączono w panelu (pożegnanie). Każdy inny adresat = wyjątek, nic nie wychodzi.
 *
 * Ponawianie: tylko gdy wiadomość na pewno nie dotarła (Telegram kazał zwolnić, brak połączenia), najwyżej 3 próby.
 * Po przekroczeniu czasu nie wiadomo, czy Telegram ją ma, więc nie ponawiamy (właściciel dostałby ją dwa razy).
 */
const API = "https://api.telegram.org";
const PROBY = 3;

/**
 * Testy na komputerze: TELEGRAM_API_ADRES=http://127.0.0.1:<port> kieruje wywołania do lokalnej atrapy Telegrama.
 * Na Vercelu zmienna jest pomijana. Inny adres niż własny komputer = błąd, żeby token nie trafił na cudzy serwer.
 */
function adresApi(): string {
  const a = process.env.TELEGRAM_API_ADRES?.trim();
  if (!a || bezserwerowo()) return API;
  if (/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(a)) return a;
  throw new BladTg(0, "TELEGRAM_API_ADRES: dozwolony jest tylko http://127.0.0.1:<port>");
}

export class BladTg extends Error {
  constructor(
    public kod: number,
    public opis: string,
    public czekaj = 0,
    /** true = wiadomość na pewno nie dotarła, a za chwilę może się udać (wolno ponowić) */
    public niedotarlo = false,
  ) {
    super(opis);
  }
}

const Odpowiedz = z.object({
  ok: z.boolean(),
  result: z.unknown().optional(),
  description: z.string().optional(),
  error_code: z.number().optional(),
  parameters: z.object({ retry_after: z.number().optional() }).optional(),
});

const czysc = (s: string) => {
  const t = token();
  return (t ? s.split(t).join("***") : s).slice(0, 200);
};

/* metody, które nic nie wysyłają: w suchym przebiegu idą normalnie */
const TYLKO_ODCZYT = new Set(["getMe", "getUpdates", "getWebhookInfo", "getFile"]);
/* błędy sprzed nawiązania połączenia: zapytanie nie wyszło z serwera */
const BEZ_POLACZENIA = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ENETUNREACH", "EHOSTUNREACH", "UND_ERR_CONNECT_TIMEOUT"]);
let licznikSuchy = 1000;

export async function tg<T>(metoda: string, parametry: Record<string, unknown>, schemat: z.ZodType<T>, ms = 15_000, sygnal?: AbortSignal): Promise<T> {
  for (let proba = 1; ; proba++) {
    try {
      return await wywolaj(metoda, parametry, schemat, ms, sygnal);
    } catch (err) {
      if (!(err instanceof BladTg) || !err.niedotarlo || proba >= PROBY || TYLKO_ODCZYT.has(metoda)) throw err;
      const przerwa = err.kod === 429 ? Math.max(1, err.czekaj) * 1000 : 700 * proba;
      if (przerwa > 15_000) throw err;
      await sen(przerwa);
    }
  }
}

async function wywolaj<T>(metoda: string, parametry: Record<string, unknown>, schemat: z.ZodType<T>, ms: number, sygnal?: AbortSignal): Promise<T> {
  const nasucho = suchy.getStore();
  if (nasucho && !TYLKO_ODCZYT.has(metoda)) {
    nasucho.push({ metoda, parametry: structuredClone(Object.fromEntries(Object.entries(parametry).map(([k, v]) => [k, v instanceof Blob ? `[plik ${v.size} B]` : v]))) });
    const udawane: unknown =
      metoda === "sendMessage" || metoda === "sendPhoto"
        ? { message_id: ++licznikSuchy, date: Math.floor(Date.now() / 1000), chat: { id: Number(parametry.chat_id) || 0 }, photo: [] }
        : true;
    return schemat.parse(udawane);
  }
  if (!TYLKO_ODCZYT.has(metoda) && tgGlobal.testowe.has(Number(parametry.chat_id))) throw new BladTg(-4, "czat testowy");
  const t = token();
  if (!t) throw new BladTg(0, "brak tokenu");
  const adres = adresApi();
  let surowe: unknown;
  let status = 0;
  /* plik (sendPhoto) idzie jako multipart/form-data, reszta jako JSON */
  const zPlikiem = Object.values(parametry).some((v) => v instanceof Blob);
  let cialo: string | FormData;
  if (zPlikiem) {
    const f = new FormData();
    for (const [k, v] of Object.entries(parametry)) {
      if (v === undefined) continue;
      if (v instanceof Blob) f.append(k, v, `${k}.jpg`);
      else f.append(k, typeof v === "string" ? v : JSON.stringify(v));
    }
    cialo = f;
  } else cialo = JSON.stringify(parametry);
  try {
    const r = await fetch(`${adres}/bot${t}/${metoda}`, {
      method: "POST",
      headers: zPlikiem ? { "User-Agent": "dobner-strona/1.0" } : { "Content-Type": "application/json", "User-Agent": "dobner-strona/1.0" },
      body: cialo,
      signal: sygnal ? AbortSignal.any([sygnal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms),
      cache: "no-store",
    });
    status = r.status;
    surowe = await r.json().catch(() => ({}));
  } catch (e) {
    if (sygnal?.aborted) throw new BladTg(-3, "przerwane");
    /* tylko nazwa i kod błędu sieci (np. TypeError ECONNRESET), nigdy treść: mogłaby zawierać adres z tokenem */
    const kod = e instanceof Error && typeof (e.cause as { code?: unknown } | undefined)?.code === "string" ? String((e.cause as { code: string }).code).slice(0, 30) : "";
    throw new BladTg(-1, e instanceof Error ? `${e.name} ${kod}`.trim() : "siec", 0, BEZ_POLACZENIA.has(kod));
  }
  const o = Odpowiedz.safeParse(surowe);
  if (!o.success) throw new BladTg(status || -2, `zla odpowiedz (HTTP ${status})`);
  if (!o.data.ok) {
    const kod = o.data.error_code ?? status ?? -2;
    throw new BladTg(kod, czysc(o.data.description ?? `HTTP ${status}`), o.data.parameters?.retry_after ?? 0, kod === 429);
  }
  const w = schemat.safeParse(o.data.result);
  if (!w.success) throw new BladTg(-2, `nieoczekiwany wynik ${metoda}`);
  return w.data;
}

/* ---------- getMe (tylko odczyt) ---------- */
const Ja = z.object({ id: z.number(), is_bot: z.boolean(), username: z.string().optional() });

export async function sprawdzBota(): Promise<boolean | null> {
  try {
    const r = await tg("getMe", {}, Ja, 8000);
    tgGlobal.bot = { ok: true, nazwa: r.username ?? null, kiedy: Date.now() };
  } catch (e) {
    const b = e instanceof BladTg ? e : new BladTg(-1, "?");
    tgGlobal.bot = { ...tgGlobal.bot, ok: [0, 401, 404].includes(b.kod) ? false : tgGlobal.bot.ok, kiedy: Date.now() };
    log("getMe", b.kod, b.opis);
  }
  return tgGlobal.bot.ok;
}

/* ---------- wysyłanie: tylko do właściciela ---------- */
async function wolnoPisac(czat: number): Promise<boolean> {
  if (tgGlobal.pozegnania.has(czat)) return true;
  const s = await baza.czytaj("telegram");
  return s.czat?.id === czat;
}

const Wiadomosc = z.object({ message_id: z.number() });

type Opcje = {
  przyciski?: Klawiatura;
  klawiatura?: string[][];
  pole?: string;
  usunKlawiature?: boolean;
  cicho?: boolean;
  /** pole odpowiedzi otwiera się samo (force_reply), tekst to podpowiedź w polu */
  wymusOdpowiedz?: string;
};

export async function wyslij(czat: number, tekst: string, o: Opcje = {}): Promise<number> {
  if (!(await wolnoPisac(czat))) throw new BladTg(-4, "adresat spoza pary");
  const p: Record<string, unknown> = {
    chat_id: czat,
    text: tekst.slice(0, 4000),
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
  };
  if (o.cicho) p.disable_notification = true;
  if (o.przyciski?.length) p.reply_markup = { inline_keyboard: o.przyciski };
  else if (o.klawiatura) {
    p.reply_markup = {
      keyboard: o.klawiatura.map((w) => w.map((text) => ({ text }))),
      resize_keyboard: true,
      is_persistent: true,
      input_field_placeholder: (o.pole ?? "").slice(0, 64),
    };
  } else if (o.usunKlawiature) p.reply_markup = { remove_keyboard: true };
  else if (o.wymusOdpowiedz !== undefined) p.reply_markup = { force_reply: true, input_field_placeholder: o.wymusOdpowiedz.slice(0, 64) };
  const w = await tg("sendMessage", p, Wiadomosc);
  return w.message_id;
}

/* ---------- karta ze zdjęciem (dodawanie oprawek) ---------- */
const WiadomoscZeZdjeciem = z.object({ message_id: z.number(), photo: z.array(z.object({ file_id: z.string() })).optional() });

/** Wysyła zdjęcie (JPEG z pamięci) z podpisem do 1024 znaków i przyciskami pod spodem. Zwraca id wiadomości. */
export async function wyslijZdjecie(czat: number, jpeg: Uint8Array, podpis: string, przyciski?: Klawiatura): Promise<number> {
  if (!(await wolnoPisac(czat))) throw new BladTg(-4, "adresat spoza pary");
  const p: Record<string, unknown> = {
    chat_id: czat,
    photo: new Blob([jpeg as Uint8Array<ArrayBuffer>], { type: "image/jpeg" }),
    caption: podpis.slice(0, 1024),
    parse_mode: "HTML",
  };
  if (przyciski?.length) p.reply_markup = { inline_keyboard: przyciski };
  const w = await tg("sendPhoto", p, WiadomoscZeZdjeciem, 30_000);
  return w.message_id;
}

const niezmieniona = (e: unknown) => e instanceof BladTg && /not modified/i.test(e.opis);

/** Nowy podpis i przyciski pod zdjęciem (editMessageCaption). "message is not modified" nie jest błędem. */
export async function poprawPodpis(czat: number, wiadomosc: number, podpis: string, przyciski?: Klawiatura): Promise<void> {
  if (!(await wolnoPisac(czat))) throw new BladTg(-4, "adresat spoza pary");
  try {
    await tg(
      "editMessageCaption",
      { chat_id: czat, message_id: wiadomosc, caption: podpis.slice(0, 1024), parse_mode: "HTML", reply_markup: { inline_keyboard: przyciski ?? [] } },
      z.unknown(),
    );
  } catch (e) {
    if (!niezmieniona(e)) throw e;
  }
}

/** Same przyciski pod wiadomością (editMessageReplyMarkup), gdy treść się nie zmienia. */
export async function poprawPrzyciski(czat: number, wiadomosc: number, przyciski?: Klawiatura): Promise<void> {
  if (!(await wolnoPisac(czat))) throw new BladTg(-4, "adresat spoza pary");
  try {
    await tg("editMessageReplyMarkup", { chat_id: czat, message_id: wiadomosc, reply_markup: { inline_keyboard: przyciski ?? [] } }, z.unknown());
  } catch (e) {
    if (!niezmieniona(e)) throw e;
  }
}

/** Usuwa własną wiadomość bota (pytanie z force_reply po odpowiedzi). Błąd bez znaczenia. */
export async function usunWiadomosc(czat: number, wiadomosc: number): Promise<void> {
  if (!(await wolnoPisac(czat))) return;
  try {
    await tg("deleteMessage", { chat_id: czat, message_id: wiadomosc }, z.unknown(), 8000);
  } catch {
    /* np. starsza niż 48 h */
  }
}

/** "pisze..." albo "wysyła zdjęcie..." w czacie właściciela. */
export async function akcja(czat: number, rodzaj: "typing" | "upload_photo"): Promise<void> {
  if (!(await wolnoPisac(czat))) return;
  try {
    await tg("sendChatAction", { chat_id: czat, action: rodzaj }, z.unknown(), 5000);
  } catch {
    /* bez znaczenia */
  }
}

/* ---------- pobieranie zdjęć od właściciela (getFile, tylko odczyt) ---------- */
const Plik = z.object({ file_id: z.string(), file_size: z.number().optional(), file_path: z.string().optional() });

/**
 * Pobiera plik z serwera Telegrama do pamięci. Adres pobierania zawiera token, więc nigdzie go nie zapisujemy ani nie
 * logujemy, a błędy niosą tylko status. maks = limit bajtów (większy plik -> BladTg 413, nic nie pobieramy).
 */
export async function pobierzPlik(fileId: string, maks: number): Promise<Uint8Array> {
  const p = await tg("getFile", { file_id: fileId }, Plik, 10_000);
  if (!p.file_path || !/^[\w./-]{1,200}$/.test(p.file_path) || p.file_path.includes("..")) throw new BladTg(-2, "brak sciezki pliku");
  if (p.file_size && p.file_size > maks) throw new BladTg(413, "plik za duzy");
  if (suchy.getStore()) throw new BladTg(-4, "suchy przebieg bez pobierania");
  const t = token();
  if (!t) throw new BladTg(0, "brak tokenu");
  let r: Response;
  try {
    r = await fetch(`${adresApi()}/file/bot${t}/${p.file_path}`, { signal: AbortSignal.timeout(30_000), cache: "no-store", headers: { "User-Agent": "dobner-strona/1.0" } });
  } catch (e) {
    throw new BladTg(-1, e instanceof Error ? e.name : "siec");
  }
  if (!r.ok || !r.body) throw new BladTg(r.status || -2, `pobieranie HTTP ${r.status}`);
  const dl = Number(r.headers.get("content-length") ?? 0);
  if (dl > maks) throw new BladTg(413, "plik za duzy");
  const czesci: Uint8Array[] = [];
  let razem = 0;
  const czytnik = r.body.getReader();
  for (;;) {
    const { done, value } = await czytnik.read();
    if (done) break;
    razem += value.byteLength;
    if (razem > maks) {
      await czytnik.cancel().catch(() => {});
      throw new BladTg(413, "plik za duzy");
    }
    czesci.push(value);
  }
  const wynik = new Uint8Array(razem);
  let o = 0;
  for (const c of czesci) {
    wynik.set(c, o);
    o += c.byteLength;
  }
  return wynik;
}

/** Poprawia własną wiadomość bota (editMessageText). "message is not modified" nie jest błędem. */
export async function popraw(czat: number, wiadomosc: number, tekst: string, przyciski?: Klawiatura): Promise<void> {
  if (!(await wolnoPisac(czat))) throw new BladTg(-4, "adresat spoza pary");
  try {
    await tg(
      "editMessageText",
      {
        chat_id: czat,
        message_id: wiadomosc,
        text: tekst.slice(0, 4000),
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
        reply_markup: { inline_keyboard: przyciski ?? [] },
      },
      z.unknown(),
    );
  } catch (e) {
    if (e instanceof BladTg && /not modified/i.test(e.opis)) return;
    throw e;
  }
}

/** Odpowiedź na kliknięcie przycisku pod wiadomością (krótki dymek u góry ekranu). */
export async function odpowiedzKlik(id: string, tekst = ""): Promise<void> {
  try {
    await tg("answerCallbackQuery", { callback_query_id: id, text: tekst.slice(0, 190) }, z.unknown(), 8000);
  } catch {
    /* klik bez odpowiedzi tylko kręci kółkiem chwilę dłużej */
  }
}

/** "pisze..." w czacie właściciela, gdy bot myśli dłużej (Groq). */
export async function pisze(czat: number): Promise<void> {
  if (!(await wolnoPisac(czat))) return;
  try {
    await tg("sendChatAction", { chat_id: czat, action: "typing" }, z.unknown(), 5000);
  } catch {
    /* bez znaczenia */
  }
}
