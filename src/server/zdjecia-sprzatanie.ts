import "server-only";
import { baza } from "@/server/baza";
import type { WpisHistorii } from "@/server/typy";
import { magazynZdjec, plikiZdjecia } from "@/server/zdjecia";

/*
 * Sprzątanie zdjęć oprawek po cofnięciu zmiany (panel: Historia > Cofnij, bot: "Cofnij" i "cofnij ostatnią").
 * Kandydaci = zdjęcia, które cofnięta zmiana dodała (są w "po", nie ma ich w "przed"). Usuwamy tylko te, których nie
 * wskazuje już nic: żadna oprawka, żadna otwarta karta bota (zdjęcia wgrane, oprawka jeszcze niezapisana) ani żaden
 * niecofnięty wpis historii (rekord z takim zdjęciem dałoby się jeszcze przywrócić). Wszystkie warianty (plikiZdjecia).
 * Błąd magazynu nie psuje cofnięcia: dane już wróciły, a zbędny plik to tylko miejsce.
 */
const NAZWA = /^[a-z0-9]+(?:-[a-z0-9]+)*-[0-9a-f]{12}$/;
const OTWARTE_KARTY = new Set(["zbiera", "obrabia", "czeka", "zapisuje"]);

type ZmianaRekordu = { kolekcja: string; przed: unknown; po: unknown };

function zdjeciaZ(v: unknown): string[] {
  const pliki = (v as { foto?: { pliki?: unknown } } | null)?.foto?.pliki;
  return Array.isArray(pliki) ? pliki.filter((x): x is string => typeof x === "string" && NAZWA.test(x)) : [];
}

function zmianyWpisu(h: Pick<WpisHistorii, "kolekcja" | "przed" | "po">): ZmianaRekordu[] {
  const po = h.po as { pnZmiany?: unknown } | null | undefined;
  if (po && typeof po === "object" && Array.isArray(po.pnZmiany)) return po.pnZmiany as ZmianaRekordu[];
  return [{ kolekcja: h.kolekcja, przed: h.przed ?? null, po: h.po ?? null }];
}

/** Zdjęcia, które zmiana dodała do oprawek: po jej cofnięciu mogą być już nikomu niepotrzebne. */
export function zdjeciaDodane(zmiany: readonly ZmianaRekordu[]): string[] {
  const wynik = new Set<string>();
  for (const z of zmiany) {
    if (z.kolekcja !== "oprawki") continue;
    const przed = new Set(zdjeciaZ(z.przed));
    for (const p of zdjeciaZ(z.po)) if (!przed.has(p)) wynik.add(p);
  }
  return [...wynik];
}

/** Zdjęcia dodane przez wpis historii (do wywołania po jego cofnięciu). */
export const zdjeciaWpisu = (h: Pick<WpisHistorii, "kolekcja" | "przed" | "po">) => zdjeciaDodane(zmianyWpisu(h));

/** Usuwa z kandydatów pliki, których nic już nie wskazuje. Zwraca, ile zdjęć (kompletów wariantów) usunięto. */
export async function sprzatnijZdjecia(kandydaci: readonly string[], co = "zdjecia: sprzatanie"): Promise<number> {
  const lista = [...new Set(kandydaci)].filter((p) => NAZWA.test(p));
  if (!lista.length) return 0;
  try {
    const [oprawki, historia, telegram] = await Promise.all([baza.czytaj("oprawki"), baza.czytaj("historia"), baza.czytaj("telegram")]);
    const uzywane = new Set<string>();
    for (const o of oprawki) for (const p of o.foto?.pliki ?? []) uzywane.add(p);
    for (const s of telegram.szkice ?? []) {
      const x = s as { status?: unknown; zdjecia?: { plik?: unknown }[] };
      if (typeof x.status === "string" && OTWARTE_KARTY.has(x.status)) for (const z of x.zdjecia ?? []) if (typeof z.plik === "string") uzywane.add(z.plik);
    }
    for (const h of historia) {
      if (h.cofnieto) continue;
      for (const z of zmianyWpisu(h)) {
        if (z.kolekcja !== "oprawki") continue;
        for (const p of [...zdjeciaZ(z.przed), ...zdjeciaZ(z.po)]) uzywane.add(p);
      }
    }
    const zbedne = lista.filter((p) => !uzywane.has(p));
    if (zbedne.length) await magazynZdjec().usun(zbedne.flatMap(plikiZdjecia));
    return zbedne.length;
  } catch (err) {
    console.log("[zdjecia]", co, err instanceof Error ? err.message.slice(0, 120) : "?");
    return 0;
  }
}
