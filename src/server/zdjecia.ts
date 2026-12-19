import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { RODZAJ_BAZY } from "./baza";
import { zdjeciaSupabase, type MagazynZdjec } from "./zdjecia-supabase";

/*
 * Zdjęcia oprawek dodanych przez bota Telegram. Gdzie leżą:
 * - baza "pliki" (komputer): <DANE_KATALOG>/zdjecia/<nazwa>.webp (ten sam katalog co dane, poza gitem),
 * - baza Supabase (Vercel): Supabase Storage, publiczny do odczytu koszyk "oprawki" (zdjecia-supabase.ts),
 * - testy: ZDJECIA_API_ADRES=http://127.0.0.1:<port> kieruje Storage do lokalnej atrapy (na Vercelu pomijane).
 * Stronie oddaje je trasa GET /api/zdjecia/<plik>.webp (nasza domena, "immutable", bo nazwy mają hasz treści).
 * Nazwy tylko nasze: <slug>-<12 znaków hasza>[-540|-1600]; nic spoza tego wzoru nie przechodzi (bez ścieżek z zewnątrz).
 */
export const PLIK_ZDJECIA = /^(?=.{14,72}$)[a-z0-9]+(?:-[a-z0-9]+)*-[0-9a-f]{12}$/;
/** warianty każdego zdjęcia: kafel (siatka, karta, czat), miniatura (panel, telefon), podgląd (lupa, strona oprawki) */
export const ROZMIARY = [
  { przyrostek: "", szer: 1080, wys: 810 },
  { przyrostek: "-540", szer: 540, wys: 405 },
  { przyrostek: "-1600", szer: 1600, wys: 1200 },
] as const;

/** "<plik>.webp", "<plik>-540.webp", "<plik>-1600.webp" -> nazwa pliku w magazynie; cokolwiek innego -> null */
export function nazwaZAdresu(s: string): string | null {
  const m = /^([a-z0-9-]{1,90})\.webp$/.exec(s);
  if (!m) return null;
  const r = /^(.*-[0-9a-f]{12})(-540|-1600)?$/.exec(m[1]);
  return r && PLIK_ZDJECIA.test(r[1]) ? `${m[1]}.webp` : null;
}

const KATALOG = path.join(process.env.DANE_KATALOG || (process.env.VERCEL ? "/tmp/dane" : path.join(process.cwd(), "dane")), "zdjecia");

function zPlikow(): MagazynZdjec {
  const plik = (n: string) => {
    if (!nazwaZAdresu(n)) throw new Error("zla nazwa zdjecia");
    return path.join(KATALOG, n);
  };
  return {
    async zapisz(nazwa, dane) {
      await mkdir(KATALOG, { recursive: true });
      const cel = plik(nazwa);
      const tmp = `${cel}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
      await writeFile(tmp, dane);
      try {
        await rename(tmp, cel);
      } catch (e) {
        await rm(tmp, { force: true });
        throw e;
      }
    },
    async czytaj(nazwa) {
      try {
        return new Uint8Array(await readFile(plik(nazwa)));
      } catch {
        return null;
      }
    },
    async usun(nazwy) {
      for (const n of nazwy) await rm(plik(n), { force: true });
    },
    async sprawdz() {
      return "ok";
    },
  };
}

/** Atrapa Storage tylko na komputerze i tylko pod własnym adresem (jak TELEGRAM_API_ADRES). */
function adresAtrapy(): string | null {
  const a = process.env.ZDJECIA_API_ADRES?.trim();
  if (!a || process.env.VERCEL) return null;
  return /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(a) ? a : null;
}

export function rodzajZdjec(): "pliki" | "supabase" | "atrapa" {
  return adresAtrapy() ? "atrapa" : RODZAJ_BAZY === "supabase" ? "supabase" : "pliki";
}

const g = globalThis as typeof globalThis & { __dobnerZdjecia?: { rodzaj: string; m: MagazynZdjec } };

export function magazynZdjec(): MagazynZdjec {
  const rodzaj = rodzajZdjec();
  if (g.__dobnerZdjecia?.rodzaj === rodzaj) return g.__dobnerZdjecia.m;
  const atrapa = adresAtrapy();
  const m =
    rodzaj === "atrapa" && atrapa
      ? zdjeciaSupabase({ url: atrapa, klucz: "atrapa-lokalna" })
      : rodzaj === "supabase"
        ? zdjeciaSupabase({ url: process.env.SUPABASE_URL ?? "", klucz: process.env.SUPABASE_SECRET_KEY ?? "" })
        : zPlikow();
  g.__dobnerZdjecia = { rodzaj, m };
  return m;
}

/** Wszystkie warianty zdjęć oprawki (do usunięcia szkicu). */
export const plikiZdjecia = (plik: string) => ROZMIARY.map((r) => `${plik}${r.przyrostek}.webp`);
