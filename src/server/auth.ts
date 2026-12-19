import "server-only";
import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { POZIOM, type Dostep, type Obszar } from "@/lib/typy-wspolne";
import { baza } from "./baza";
import { BladApi } from "./api";
import type { Pracownik, PracownikJawny } from "./typy";

/*
 * Logowanie do panelu.
 * - hasła: scrypt (N=16384, r=8, p=1, 64 bajty) z losową solą, porównanie w stałym czasie,
 * - sesja: ciasteczko httpOnly "dobner_sesja" = base64url(JSON {p, w, e}) + "." + HMAC-SHA256(SESJA_SEKRET),
 *   gdzie p = id pracownika, w = wersjaSesji (podbicie wylogowuje wszędzie), e = wygaśnięcie (ms),
 * - SESJA_SEKRET leży w F:\OKULISTA\.env (wczytuje go next.config.ts). Nigdy go nie logujemy.
 *
 * W route handlerach:  const ja = await requirePracownik("magazyn", "edytuje");
 * W stronach panelu:   const ja = await wymagajLogowania();   (przekierowuje na /panel/logowanie)
 */
export const CIASTKO = "dobner_sesja";
const CZAS_SESJI_MS = 12 * 60 * 60 * 1000;
const SCRYPT: ScryptOptions = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function scrypt(haslo: string, sol: Buffer): Promise<Buffer> {
  return new Promise((ok, zle) => scryptCb(haslo.normalize("NFKC"), sol, 64, SCRYPT, (e, k) => (e ? zle(e) : ok(k))));
}

export async function zahashujHaslo(haslo: string): Promise<{ sol: string; skrot: string }> {
  const sol = randomBytes(16);
  const skrot = await scrypt(haslo, sol);
  return { sol: sol.toString("hex"), skrot: skrot.toString("hex") };
}

export async function sprawdzHaslo(haslo: string, zapis: { sol: string; skrot: string } | null): Promise<boolean> {
  /* bez zapisu też liczymy scrypt, żeby czas odpowiedzi nie zdradzał, czy konto istnieje */
  const sol = zapis ? Buffer.from(zapis.sol, "hex") : randomBytes(16);
  const wynik = await scrypt(haslo, sol);
  if (!zapis) return false;
  const oczekiwany = Buffer.from(zapis.skrot, "hex");
  return oczekiwany.length === wynik.length && timingSafeEqual(oczekiwany, wynik);
}

function sekret(): Buffer {
  const s = process.env.SESJA_SEKRET;
  if (!s || s.length < 32) throw new Error("Brak SESJA_SEKRET w F:\\OKULISTA\\.env (co najmniej 32 znaki).");
  return Buffer.from(s, "utf8");
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const podpis = (tresc: string) => createHmac("sha256", sekret()).update(tresc).digest("base64url");

type Sesja = { p: string; w: number; e: number };

export function zrobCiastko(pracownik: Pick<Pracownik, "id" | "wersjaSesji">): { wartosc: string; maxAge: number } {
  const tresc = b64(JSON.stringify({ p: pracownik.id, w: pracownik.wersjaSesji, e: Date.now() + CZAS_SESJI_MS } satisfies Sesja));
  return { wartosc: `${tresc}.${podpis(tresc)}`, maxAge: CZAS_SESJI_MS / 1000 };
}

export const OPCJE_CIASTKA = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

function odczytajSesje(wartosc: string | undefined): Sesja | null {
  if (!wartosc) return null;
  const [tresc, sig] = wartosc.split(".");
  if (!tresc || !sig) return null;
  const a = Buffer.from(sig),
    b = Buffer.from(podpis(tresc));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const s = JSON.parse(Buffer.from(tresc, "base64url").toString("utf8")) as Sesja;
    if (typeof s.p !== "string" || typeof s.w !== "number" || typeof s.e !== "number" || s.e < Date.now()) return null;
    return s;
  } catch {
    return null;
  }
}

/** Zalogowany pracownik albo null. Czyta ciasteczko (strona panelu albo route handler). */
export async function pobierzPracownika(): Promise<Pracownik | null> {
  const s = odczytajSesje((await cookies()).get(CIASTKO)?.value);
  if (!s) return null;
  const lista = await baza.czytaj("pracownicy");
  const p = lista.find((x) => x.id === s.p);
  if (!p || p.stan !== "aktywny" || p.wersjaSesji !== s.w) return null;
  return p;
}

export function maDostep(p: Pick<Pracownik, "prawa">, obszar: Obszar, dostep: Dostep): boolean {
  return p.prawa[obszar] >= POZIOM[dostep];
}

/** Route handler: zalogowany pracownik z prawem do obszaru, inaczej BladApi 401/403 (obsluz() zamienia na JSON {blad}). */
export async function requirePracownik(obszar?: Obszar, dostep: Dostep = "widzi"): Promise<Pracownik> {
  const p = await pobierzPracownika();
  if (!p) throw new BladApi(401, "Zaloguj się ponownie.");
  if (obszar && !maDostep(p, obszar, dostep)) {
    throw new BladApi(403, dostep === "edytuje" ? "Nie masz prawa zmieniać tej części panelu." : "Nie masz dostępu do tej części panelu.");
  }
  return p;
}

/** Strona panelu (Server Component): zalogowany pracownik albo przekierowanie na logowanie. */
export async function wymagajLogowania(obszar?: Obszar, dostep: Dostep = "widzi"): Promise<Pracownik> {
  const p = await pobierzPracownika();
  if (!p) redirect("/panel/logowanie");
  if (obszar && !maDostep(p, obszar, dostep)) redirect("/panel");
  return p;
}

/** Pracownik bez hasła i kodów: tylko taki obiekt wysyłamy do przeglądarki. */
export function jawny(p: Pracownik): PracownikJawny {
  const { haslo, zaproszenie, ...reszta } = p;
  void zaproszenie;
  return { ...reszta, maHaslo: !!haslo };
}
