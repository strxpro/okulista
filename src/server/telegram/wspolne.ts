import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { after } from "next/server";
import { czyJezyk, type Jezyk } from "@/i18n/jezyki";
import { t } from "@/i18n/slownik";
import { slowaTelegrama } from "@/i18n/telegram";

/*
 * Wspólne klocki bota Telegram (funkcja telegram).
 *
 * Next trzyma kod instrumentation (pętla odbioru, harmonogram) i każdy route handler w osobnych paczkach modułów,
 * więc stan, który muszą widzieć wszyscy (czy token działa, nazwa bota, uchwyt pętli), leży na globalThis.
 * Trwały stan (para z właścicielem, kod, offset, propozycje) jest w magazynie danych: kolekcja "telegram".
 */
export type Przycisk = { text: string; callback_data: string };
export type Klawiatura = Przycisk[][];
export type Tresc = { tekst: string; przyciski?: Klawiatura };

type GlobalTg = {
  bot: { ok: boolean | null; nazwa: string | null; kiedy: number };
  petla: {
    wersja: number;
    dziala: boolean;
    przerwij: AbortController | null;
    ostatniOdbior: number;
    ostatniBlad: string | null;
    /** Telegram odmówił getUpdates (409), bo aktualizacje odbiera webhook */
    konflikt?: boolean;
  };
  harmonogram: { wersja: number; timer: ReturnType<typeof setInterval> | null; ostatnio: number };
  odbiornik: ((p: unknown) => void) | null;
  /** czaty, którym wolno jednorazowo napisać spoza pary (pożegnanie po rozłączeniu w panelu) */
  pozegnania: Set<number>;
  /** czaty z suchych przebiegów (test parowania): do nich nic nigdy nie wychodzi naprawdę */
  testowe: Set<number>;
  /** czy uruchomTelegram() już ruszył w tym procesie (instrumentation albo pierwsze zapytanie API) */
  uruchomiony?: boolean;
};
const g = globalThis as typeof globalThis & { __dobnerTelegram?: GlobalTg };
export const tgGlobal: GlobalTg = (g.__dobnerTelegram ??= {
  bot: { ok: null, nazwa: null, kiedy: 0 },
  petla: { wersja: 0, dziala: false, przerwij: null, ostatniOdbior: 0, ostatniBlad: null },
  harmonogram: { wersja: 0, timer: null, ostatnio: 0 },
  odbiornik: null,
  pozegnania: new Set(),
  testowe: new Set(),
});
tgGlobal.testowe ??= new Set();
tgGlobal.pozegnania ??= new Set();

/** Suchy przebieg (test w trybie deweloperskim): wywołania Bot API, które coś wysyłają, trafiają tu zamiast do Telegrama. */
export type WyslaneNaSucho = { metoda: string; parametry: Record<string, unknown> };
export const suchy = new AsyncLocalStorage<WyslaneNaSucho[]>();

export const NAZWA_DOMYSLNA = "optykdobnerbot";
export const token = () => process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "";

/** "strona" = długie odpytywanie z tego serwera, "webhook" = Telegram woła /api/telegram/webhook, inaczej wyłączone */
export function trybOdbioru(): "strona" | "webhook" | "wylaczony" {
  const o = process.env.TELEGRAM_ODBIOR?.trim().toLowerCase();
  return o === "strona" || o === "webhook" ? o : "wylaczony";
}

/** Vercel i podobne: instancja zasypia po odpowiedzi, więc żadnych zegarów ani pracy w tle poza after(). */
export const bezserwerowo = () => !!(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

/**
 * Tryb "strona", a bota obsługuje już ktoś inny (np. strona na Vercelu ma ustawiony webhook). Wtedy ten serwer nie pisze
 * sam z siebie do właściciela, żeby raporty i powiadomienia nie przychodziły podwójnie. Po usunięciu webhooka wraca sam.
 */
export const ktosInnyOdbiera = () => trybOdbioru() === "strona" && tgGlobal.petla.konflikt === true;

/**
 * Praca po odpowiedzi na bieżące zapytanie. after() trzyma funkcję na Vercelu, aż praca się skończy. Poza zapytaniem
 * (pętla albo zegar na komputerze) after() nie działa, wtedy praca idzie od razu.
 */
export function poOdpowiedzi(co: string, fn: () => Promise<unknown>): void {
  const praca = async () => {
    try {
      await fn();
    } catch (err) {
      log(co, err instanceof Error ? err.message.slice(0, 160) : "?");
    }
  };
  try {
    after(praca);
  } catch {
    void praca();
  }
}

export function nazwaBota(): string {
  const n = tgGlobal.bot.nazwa || process.env.TELEGRAM_BOT_NAME?.trim() || NAZWA_DOMYSLNA;
  return n.replace(/^(https?:\/\/)?(t\.me\/)?@?/, "").replace(/[/\s]+$/, "") || NAZWA_DOMYSLNA;
}

/** Ucieczka HTML dla tekstów Telegrama (parse_mode HTML). */
export const e = (s: string | number) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function log(...a: (string | number)[]) {
  console.log("[telegram]", new Date().toLocaleTimeString("pl-PL", { timeZone: "Europe/Warsaw" }), ...a);
}

export const sen = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function slowa(jezyk: unknown) {
  return t(slowaTelegrama, czyJezyk(jezyk) ? jezyk : "pl");
}
export type SlowaTg = ReturnType<typeof slowa>;
export const jezykBota = (j: unknown): Jezyk => (czyJezyk(j) ? j : "pl");

/** Nazwy salonów w wiadomościach bota (miasta, w każdym języku tak samo). */
export const MIASTO = { skoczow: "Skoczów", wapienica: "Bielsko-Biała" } as const;
export const MIASTO_HISTORIA = { skoczow: "Skoczów", wapienica: "Bielsko-Biała", oba: "oba salony" } as const;

/** "08:00" -> "8:00" */
export const godz = (g: string) => g.replace(/^0(\d)/, "$1");

/** liczba z twardą spacją co trzy cyfry: 12 900 */
export const liczba = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

/** ułamek -> procent: 0.084 -> "8,4%", ze znakiem: "+8,4%", "−3%" */
export function proc(x: number | null, znak = false): string {
  if (x === null || !Number.isFinite(x)) return znak ? "±0%" : "0%";
  const v = Math.round(x * 1000) / 10;
  const a = Math.abs(v);
  const t_ = (a < 10 && a !== Math.round(a) ? a.toFixed(1) : String(Math.round(a))).replace(".", ",");
  return (v < 0 ? "−" : znak && v > 0 ? "+" : "") + t_ + "%";
}

const ISKRY = "▁▂▃▄▅▆▇█";
export function iskry(v: number[]): string {
  if (!v.length) return "";
  const a = Math.min(...v),
    b = Math.max(...v);
  return v.map((x) => ISKRY[b === a ? 0 : Math.round(((x - a) / (b - a)) * 7)]).join("");
}
export function tygodniami(v: number[]): number[] {
  const o: number[] = [];
  for (let i = v.length; i > 0; i -= 7) {
    const k = v.slice(Math.max(0, i - 7), i);
    o.unshift(Math.round((k.reduce((s, x) => s + x, 0) * 7) / k.length));
  }
  return o;
}

/** deterministyczny "los" 0..1 z tekstu (te same liczby przez cały dzień) */
export function los(...k: (string | number)[]): number {
  let h = 2166136261 >>> 0;
  const s = k.join("|");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995) >>> 0;
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** bez polskich znaków, małe litery (wyszukiwanie w tekstach właściciela) */
export const plasko = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ł/g, "l");

/**
 * Dane o zdrowiu w tekście (moce szkieł, recepty, wyniki badań). Takiego tekstu nie wysyłamy do Groq
 * i nie odsyłamy go w żadnej wiadomości.
 */
export function czyZdrowie(tekst: string): boolean {
  const p = plasko(tekst);
  return (
    /[+\-−]\s?\d{1,2}[.,](00|25|50|75)\b/.test(tekst) ||
    /\b(sph|cyl|axis|add)\b\s*[:=]?\s*[+\-−]?\d/i.test(tekst) ||
    /dioptr|recept|prescri|cylind|astygm|\bsfer|\bos\s*\d{1,3}\b|jaskr|zacm|\bzez\b|krotkowzr|dalekowzr|wynik\w* badan|cisnienie w oku|glaucom|cataract/.test(p) ||
    /* moc bez znaku ("moc 2,25", "minus 3"), dioptrie skrótem ("3 dpt"), rozstaw źrenic ("PD 62") */
    /\b(moc\w*|plus|minus|power|potere)\s*[:=]?\s*[+\-−]?\d/.test(p) ||
    /\d\s*(dpt|dptr)\b/.test(p) ||
    /\b(pd|rozstaw\w*)\s*[:=]?\s*\d{2}\b|rozstaw\w* zrenic|\bzrenic/.test(p)
  );
}
