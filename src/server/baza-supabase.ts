import type { Kolekcja } from "@/lib/typy-wspolne";
import type { MagazynDanych } from "./baza";
import type { DaneKolekcji } from "./typy";

/*
 * Magazyn danych w Supabase (tabela public.kolekcje, SQL w supabase/kolekcje.sql). Jeden wiersz na kolekcję:
 * nazwa, dane (jsonb), wersja. Ten sam interfejs co pliki, więc API, panel i Telegram nie widzą różnicy.
 * - zapis przechodzi tylko wtedy, gdy wersja w bazie jest ta sama co przy odczycie. Gdy inna instancja zapisała
 *   wcześniej, zmiana liczy się jeszcze raz na świeżych danych, więc nic nie ginie,
 * - odczyt najpierw pyta o numer wersji i pobiera całość dopiero wtedy, gdy się zmieniła,
 * - gdy baza nie odpowiada (darmowa zasypia po tygodniu bez ruchu), strona pokazuje ostatnie znane albo przykładowe
 *   dane publiczne, a zapisy i dane osobowe zgłaszają błąd.
 * Klucz serwerowy jest tylko w process.env i w nagłówkach zapytań, nigdy w logach ani w kodzie klienta.
 * Plik ma wyłącznie importy typów, dzięki temu da się go sprawdzić samym Node (testy na atrapie PostgREST).
 */
type Opcje = {
  url: string;
  klucz: string;
  kolekcje: readonly Kolekcja[];
  /** Kolekcje, które przy awarii bazy wolno pokazać z danych przykładowych. */
  publiczne: ReadonlySet<Kolekcja>;
  seed: <K extends Kolekcja>(k: K) => Promise<DaneKolekcji[K]>;
  waliduj: <K extends Kolekcja>(k: K, dane: unknown) => DaneKolekcji[K];
};
type Wpis = { dane: unknown; wersja: number; t: number; pokolenie: number };

const SWIEZE_MS = 3000;
const LIMIT_CZASU_MS = 8000;
const PROBY = 7;

const sen = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function bazaSupabase(o: Opcje): MagazynDanych {
  const tabela = `${o.url.trim().replace(/\/+$/, "")}/rest/v1/kolekcje`;
  const klucz = o.klucz.trim();
  const pamiec = new Map<Kolekcja, Wpis>();
  const blokady = new Map<Kolekcja, Promise<unknown>>();
  /* odswiez() zwiększa numer: odczyt zaczęty wcześniej, nawet jeszcze w drodze, przestaje być świeży */
  let pokolenie = 0;

  async function zapytaj<T>(zapytanie: string, metoda = "GET", tresc?: unknown, prefer?: string): Promise<T[]> {
    const odp = await fetch(tabela + zapytanie, {
      method: metoda,
      headers: {
        apikey: klucz,
        Authorization: `Bearer ${klucz}`,
        "Content-Type": "application/json",
        ...(prefer ? { Prefer: prefer } : {}),
      },
      body: tresc === undefined ? undefined : JSON.stringify(tresc),
      signal: AbortSignal.timeout(LIMIT_CZASU_MS),
    });
    const tekst = await odp.text();
    if (!odp.ok) {
      let kod = "";
      try {
        kod = String((JSON.parse(tekst) as { code?: unknown }).code ?? "");
      } catch {
        /* odpowiedź bez JSON */
      }
      throw new Error(`Baza odpowiedziała ${odp.status} ${kod}`.trim());
    }
    return tekst ? (JSON.parse(tekst) as T[]) : [];
  }

  function zapamietaj(k: Kolekcja, dane: unknown, wersja: number, odPokolenia: number): Wpis {
    const w = { dane, wersja, t: Date.now(), pokolenie: odPokolenia };
    pamiec.set(k, w);
    return w;
  }

  /** Zapis pod warunkiem wersji. Zwraca nową wersję albo null, gdy ktoś zapisał wcześniej. */
  async function podmien(k: Kolekcja, wersja: number, dane: unknown): Promise<number | null> {
    const wiersze = await zapytaj<{ wersja: number }>(
      `?nazwa=eq.${k}&wersja=eq.${wersja}&select=wersja`,
      "PATCH",
      { dane, wersja: wersja + 1, zmieniono: new Date().toISOString() },
      "return=representation",
    );
    return wiersze.length ? wersja + 1 : null;
  }

  async function pobierz(k: Kolekcja): Promise<Wpis> {
    const p = pokolenie;
    const stary = pamiec.get(k);
    if (stary) {
      const [w] = await zapytaj<{ wersja: number }>(`?nazwa=eq.${k}&select=wersja`);
      if (w && w.wersja === stary.wersja) {
        stary.t = Date.now();
        stary.pokolenie = p;
        return stary;
      }
    }
    for (let proba = 0; proba < PROBY; proba++) {
      const [r] = await zapytaj<{ dane: unknown; wersja: number }>(`?nazwa=eq.${k}&select=dane,wersja`);
      if (!r) {
        const dane = o.waliduj(k, await o.seed(k));
        await zapytaj("?on_conflict=nazwa", "POST", { nazwa: k, dane, wersja: 1 }, "resolution=ignore-duplicates,return=minimal");
        continue;
      }
      let dane: unknown;
      try {
        dane = o.waliduj(k, r.dane);
      } catch (e) {
        /* wiersz nie pasuje do schematu (inna wersja kodu): kopia zostaje pod osobną nazwą, wraca seed */
        const kopia = `${k}__zly_${Date.now()}`;
        console.warn(`[baza] ${k} nie pasuje do schematu (${(e as Error).message}). Kopia: ${kopia}, wczytuję seed.`);
        await zapytaj("", "POST", { nazwa: kopia, dane: r.dane, wersja: r.wersja }, "return=minimal");
        const nowe = o.waliduj(k, await o.seed(k));
        const wersja = await podmien(k, r.wersja, nowe);
        if (wersja === null) continue;
        return zapamietaj(k, nowe, wersja, p);
      }
      return zapamietaj(k, dane, r.wersja, p);
    }
    throw new Error(`Nie udało się odczytać kolekcji "${k}" z bazy`);
  }

  /** kolejka na kolekcję w tej instancji; między instancjami pilnuje wersja */
  function zBlokada<T>(k: Kolekcja, fn: () => Promise<T>): Promise<T> {
    const ta = (blokady.get(k) ?? Promise.resolve()).then(fn, fn);
    blokady.set(
      k,
      ta.catch(() => {}),
    );
    return ta;
  }

  const swiezy = (k: Kolekcja) => {
    const p = pamiec.get(k);
    return p && p.pokolenie === pokolenie && Date.now() - p.t < SWIEZE_MS ? p : null;
  };

  async function nadpisz(k: Kolekcja, dane: unknown): Promise<void> {
    for (let proba = 0; proba < PROBY; proba++) {
      const w = await pobierz(k);
      const p = pokolenie;
      const wersja = await podmien(k, w.wersja, dane);
      if (wersja !== null) {
        zapamietaj(k, dane, wersja, p);
        return;
      }
      await sen(30 * (proba + 1) + Math.random() * 60);
    }
    throw new Error(`Nie udało się zapisać kolekcji "${k}", spróbuj jeszcze raz`);
  }

  return {
    async czytaj<K extends Kolekcja>(k: K): Promise<Readonly<DaneKolekcji[K]>> {
      const p = swiezy(k);
      if (p) return p.dane as DaneKolekcji[K];
      return zBlokada(k, async () => {
        const teraz = swiezy(k);
        if (teraz) return teraz.dane as DaneKolekcji[K];
        try {
          return (await pobierz(k)).dane as DaneKolekcji[K];
        } catch (e) {
          const ostatni = pamiec.get(k);
          if (!ostatni && !o.publiczne.has(k)) throw e;
          console.warn(`[baza] ${k}: ${(e as Error).message}. Pokazuję ${ostatni ? "ostatnie znane" : "przykładowe"} dane.`);
          return ostatni ? (ostatni.dane as DaneKolekcji[K]) : o.waliduj(k, await o.seed(k));
        }
      });
    },

    zmien<K extends Kolekcja, W>(k: K, fn: (dane: DaneKolekcji[K]) => W | Promise<W>): Promise<W> {
      return zBlokada(k, async () => {
        for (let proba = 0; proba < PROBY; proba++) {
          const w = await pobierz(k);
          const kopia = structuredClone(w.dane) as DaneKolekcji[K];
          const wynik = await fn(kopia);
          const dane = o.waliduj(k, kopia);
          if (JSON.stringify(dane) === JSON.stringify(w.dane)) return wynik;
          const p = pokolenie;
          const wersja = await podmien(k, w.wersja, dane);
          if (wersja !== null) {
            zapamietaj(k, dane, wersja, p);
            return wynik;
          }
          await sen(30 * (proba + 1) + Math.random() * 60);
        }
        throw new Error(`Nie udało się zapisać kolekcji "${k}", spróbuj jeszcze raz`);
      });
    },

    zapisz<K extends Kolekcja>(k: K, dane: DaneKolekcji[K]): Promise<void> {
      return zBlokada(k, () => nadpisz(k, o.waliduj(k, dane)));
    },

    async resetuj(k?: Kolekcja): Promise<void> {
      for (const kol of k ? [k] : o.kolekcje) {
        await zBlokada(kol, async () => nadpisz(kol, o.waliduj(kol, await o.seed(kol))));
      }
    },

    odswiez(): void {
      pokolenie++;
    },
  };
}
