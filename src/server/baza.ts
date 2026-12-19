import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { KOLEKCJE, type Kolekcja } from "@/lib/typy-wspolne";
import { znacznik } from "@/lib/czas";
import { bazaSupabase } from "./baza-supabase";
import { SCHEMATY, type DaneKolekcji, type WpisHistorii } from "./typy";

/*
 * Magazyn danych. Na Vercelu z kluczem Supabase: baza-supabase.ts. Na komputerze: pliki JSON w
 * strona\dane\<kolekcja>.json (folder w .gitignore), opisane niżej.
 * - pierwszy odczyt kolekcji bez pliku zapisuje seed z src/dane/seed,
 * - każdy zapis jest atomowy (plik tymczasowy + rename) i przechodzi walidację zod,
 * - zmiany jednej kolekcji idą po kolei (mutex w procesie), więc dwa równoczesne zapytania nie gubią zmian,
 * - odczyt jest z pamięci, dopóki plik na dysku się nie zmienił (mtime).
 *
 * Wszystko idzie przez interfejs MagazynDanych, więc reszta kodu (API, panel, Telegram) nie wie, gdzie leżą dane.
 * Funkcja podana do `zmien` może się wykonać drugi raz (Supabase, równoczesny zapis z innej instancji), dlatego
 * nie wysyłaj w niej wiadomości ani nie rób innych skutków poza zmianą kopii.
 */
export interface MagazynDanych {
  /** Cała kolekcja (kopia tylko do odczytu; nie modyfikuj jej, użyj zmien). */
  czytaj<K extends Kolekcja>(kolekcja: K): Promise<Readonly<DaneKolekcji[K]>>;
  /**
   * Odczyt-zmiana-zapis pod blokadą kolekcji. fn dostaje kopię, którą wolno mutować, i zwraca wynik.
   * Jeśli fn rzuci błąd albo dane nie przejdą walidacji, nic się nie zapisuje.
   */
  zmien<K extends Kolekcja, W>(kolekcja: K, fn: (dane: DaneKolekcji[K]) => W | Promise<W>): Promise<W>;
  /** Nadpisanie całej kolekcji (np. reset do seeda). */
  zapisz<K extends Kolekcja>(kolekcja: K, dane: DaneKolekcji[K]): Promise<void>;
  /** Przywróć seed (jedna kolekcja albo wszystkie). */
  resetuj(kolekcja?: Kolekcja): Promise<void>;
  /**
   * Następny odczyt każdej kolekcji sprawdzi, czy inna instancja nie zapisała jej przed chwilą (Supabase oddaje odczyt
   * z pamięci przez 3 s). Dla kodu, w którym kolejne kroki trafiają na różne instancje, np. bot Telegram na webhooku.
   */
  odswiez(): void;
}

/*
 * Vercel (process.env.VERCEL): kod leży na dysku tylko do odczytu, zapisywać wolno jedynie w /tmp. Tam ustawiamy
 * DANE_KATALOG=/tmp/dane (a gdyby zmiennej zabrakło, i tak idziemy do /tmp/dane). Seed jest w kodzie (src/dane/seed),
 * więc pierwszy odczyt kolekcji na świeżej instancji zapisuje go do /tmp i dalej czyta/zapisuje już tam.
 * Zapisy są TYMCZASOWE: znikają, gdy instancja zaśnie albo wstanie nowa (każda ma swoje /tmp). Docelowo baza (Supabase).
 * Lokalnie bez zmian: F:\OKULISTA\strona\dane.
 */
const KATALOG = process.env.DANE_KATALOG || (process.env.VERCEL ? "/tmp/dane" : path.join(process.cwd(), "dane"));

type Pamiec = { dane: unknown; mtime: number };
type Globalne = { pamiec: Map<Kolekcja, Pamiec>; blokady: Map<Kolekcja, Promise<unknown>> };
/* jedna pamięć na proces, także po przeładowaniu modułów w trybie dev */
const g = globalThis as typeof globalThis & { __dobnerBaza?: Globalne };
const stanBazy: Globalne = (g.__dobnerBaza ??= { pamiec: new Map(), blokady: new Map() });

const plik = (k: Kolekcja) => path.join(KATALOG, `${k}.json`);

async function seed<K extends Kolekcja>(k: K): Promise<DaneKolekcji[K]> {
  const { SEEDY } = await import("@/dane/seed");
  return SEEDY[k]() as DaneKolekcji[K];
}

function waliduj<K extends Kolekcja>(k: K, dane: unknown): DaneKolekcji[K] {
  const wynik = SCHEMATY[k].safeParse(dane);
  if (!wynik.success) {
    const pierwszy = wynik.error.issues[0];
    throw new Error(`Dane "${k}" nie pasują do schematu: ${pierwszy?.path.join(".")} ${pierwszy?.message}`);
  }
  return wynik.data as DaneKolekcji[K];
}

async function zapiszPlik(k: Kolekcja, dane: unknown) {
  await mkdir(KATALOG, { recursive: true });
  const cel = plik(k);
  const tmp = `${cel}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  await writeFile(tmp, JSON.stringify(dane, null, 1), "utf8");
  /* Windows: rename na otwarty plik potrafi chwilę zwracać EPERM/EBUSY (antywirus, indeksowanie) */
  for (let proba = 0; ; proba++) {
    try {
      await rename(tmp, cel);
      break;
    } catch (e) {
      const kod = (e as NodeJS.ErrnoException).code;
      if (proba < 8 && (kod === "EPERM" || kod === "EBUSY" || kod === "EACCES")) {
        await new Promise((r) => setTimeout(r, 25 * (proba + 1)));
        continue;
      }
      await rm(tmp, { force: true });
      throw e;
    }
  }
  const s = await stat(cel);
  stanBazy.pamiec.set(k, { dane, mtime: s.mtimeMs });
}

async function wczytaj<K extends Kolekcja>(k: K): Promise<DaneKolekcji[K]> {
  const cel = plik(k);
  let s;
  try {
    s = await stat(cel);
  } catch {
    const dane = waliduj(k, await seed(k));
    await zapiszPlik(k, dane);
    return dane;
  }
  const p = stanBazy.pamiec.get(k);
  if (p && p.mtime === s.mtimeMs) return p.dane as DaneKolekcji[K];
  const tekst = await readFile(cel, "utf8");
  try {
    const dane = waliduj(k, JSON.parse(tekst));
    stanBazy.pamiec.set(k, { dane, mtime: s.mtimeMs });
    return dane;
  } catch (e) {
    /* plik nie pasuje do schematu (np. inna wersja kodu): odkładamy go i wracamy do seeda, żeby demo działało */
    const kopia = `${cel}.zly-${Date.now()}`;
    console.warn(`[baza] ${k}.json nie pasuje do schematu (${(e as Error).message}). Odkładam do ${path.basename(kopia)} i wczytuję seed.`);
    await rename(cel, kopia).catch(() => {});
    const dane = waliduj(k, await seed(k));
    await zapiszPlik(k, dane);
    return dane;
  }
}

/** kolejka na kolekcję: następna operacja czeka na poprzednią */
function zBlokada<T>(k: Kolekcja, fn: () => Promise<T>): Promise<T> {
  const poprzednia = stanBazy.blokady.get(k) ?? Promise.resolve();
  const ta = poprzednia.then(fn, fn);
  stanBazy.blokady.set(
    k,
    ta.catch(() => {}),
  );
  return ta;
}

class BazaPlikowa implements MagazynDanych {
  czytaj<K extends Kolekcja>(k: K): Promise<Readonly<DaneKolekcji[K]>> {
    return zBlokada(k, () => wczytaj(k));
  }

  zmien<K extends Kolekcja, W>(k: K, fn: (dane: DaneKolekcji[K]) => W | Promise<W>): Promise<W> {
    return zBlokada(k, async () => {
      const kopia = structuredClone(await wczytaj(k));
      const wynik = await fn(kopia);
      await zapiszPlik(k, waliduj(k, kopia));
      return wynik;
    });
  }

  zapisz<K extends Kolekcja>(k: K, dane: DaneKolekcji[K]): Promise<void> {
    return zBlokada(k, () => zapiszPlik(k, waliduj(k, dane)));
  }

  async resetuj(k?: Kolekcja): Promise<void> {
    for (const kol of k ? [k] : KOLEKCJE) {
      await zBlokada(kol, async () => zapiszPlik(kol, waliduj(kol, await seed(kol))));
    }
  }

  /* każdy odczyt i tak porównuje czas zmiany pliku */
  odswiez(): void {}
}

/* SUPABASE_URL i SUPABASE_SECRET_KEY ustawione (Vercel): dane w Supabase. Bez nich (komputer): pliki w dane/. */
export const RODZAJ_BAZY = process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SECRET_KEY?.trim() ? "supabase" : "pliki";

export const baza: MagazynDanych =
  RODZAJ_BAZY === "supabase"
    ? bazaSupabase({
        url: process.env.SUPABASE_URL ?? "",
        klucz: process.env.SUPABASE_SECRET_KEY ?? "",
        kolekcje: KOLEKCJE,
        publiczne: new Set<Kolekcja>(["oprawki", "salony", "wolne", "ustawienia"]),
        seed,
        waliduj,
      })
    : new BazaPlikowa();

/* ---------- pomocnicze ---------- */

/** Nowe id: przedrostek + czas + losowe znaki, np. "w-mj3k2a-4f9c". */
export function noweId(przedrostek: string): string {
  return `${przedrostek}-${Date.now().toString(36)}-${randomBytes(2).toString("hex")}`;
}

const MAKS_HISTORII = 500;

/** Wpis do historii zmian (panel pokazuje listę i pozwala cofnąć). */
export async function dopiszHistorie(wpis: Omit<WpisHistorii, "id" | "t">): Promise<WpisHistorii> {
  const pelny: WpisHistorii = { ...wpis, id: noweId("h"), t: znacznik() };
  await baza.zmien("historia", (h) => {
    h.unshift(pelny);
    if (h.length > MAKS_HISTORII) h.length = MAKS_HISTORII;
  });
  return pelny;
}
