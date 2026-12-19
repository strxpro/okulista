import type { DzienWolny, Oprawka, Salon, Ustawienia } from "@/server/typy";
import type { FiltrGalerii } from "@/lib/szyna";
import { bez } from "./wspolne";

/*
 * Katalog dla narzędzi czatu (GET /api/czat/katalog), pobierany raz przy pierwszym otwarciu czatu
 * i odświeżany po zdarzeniu dane:zmiana. Czyste funkcje wyszukiwania i filtrów (jak w rozpisce, czat.js).
 */
export type OprawkaCzatu = Pick<Oprawka, "id" | "nazwa" | "linia" | "cena" | "typ" | "dla" | "material" | "nowosc" | "kolory" | "stan" | "slowa" | "foto">;
export type KatalogCzatu = {
  oprawki: OprawkaCzatu[];
  salony: Salon[];
  wolne: DzienWolny[];
  ustawienia: Pick<Ustawienia, "sobotaSkoczow" | "miesiaceWizyt" | "dniRezerwacji">;
};

let pamiec: Promise<KatalogCzatu> | null = null;

export function pobierzKatalog(sila = false): Promise<KatalogCzatu> {
  if (!pamiec || sila) {
    const p = fetch("/api/czat/katalog", { cache: "no-store", headers: { Accept: "application/json" } }).then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      return (await r.json()) as KatalogCzatu;
    });
    pamiec = p;
    p.catch(() => {
      if (pamiec === p) pamiec = null;
    });
  }
  return pamiec;
}

export const stanRazem = (o: Pick<OprawkaCzatu, "stan">) => o.stan.skoczow + o.stan.wapienica;

/** Oprawka po id, nazwie albo fragmencie nazwy (model czasem pisze nazwę zamiast id). */
export function znajdzOprawke(k: KatalogCzatu, id: unknown): OprawkaCzatu | null {
  const q = bez(id).trim();
  if (!q) return null;
  return (
    k.oprawki.find((o) => o.id === q) ??
    k.oprawki.find((o) => bez(o.nazwa) === q || bez(o.id) === q) ??
    (q.length > 3 ? k.oprawki.find((o) => bez(o.nazwa).includes(q) || q.includes(bez(o.nazwa))) : undefined) ??
    null
  );
}

/** Kolor po slugu albo nazwie w dowolnym języku. */
export function znajdzKolor(o: OprawkaCzatu, kolor: unknown): string | undefined {
  const q = bez(kolor).trim();
  if (!q) return undefined;
  const k = o.kolory.find((x) => x.slug === q || [x.nazwa.pl, x.nazwa.en, x.nazwa.it].some((n) => bez(n) === q));
  return (k ?? o.kolory.find((x) => [x.slug, x.nazwa.pl, x.nazwa.en, x.nazwa.it].some((n) => bez(n).includes(q))))?.slug;
}

/* ---------- filtry galerii: 'nowosc', 'typ:korekcyjne', 'dla:damskie', 'material:metal', 'cena:800' ---------- */
const FILTRY: Record<string, string> = {
  nowosc: "nowosc",
  nowosci: "nowosc",
  nowe: "nowosc",
  new: "nowosc",
  novita: "nowosc",
  korekcyjne: "typ:korekcyjne",
  prescription: "typ:korekcyjne",
  przeciwsloneczne: "typ:przeciwsloneczne",
  sloneczne: "typ:przeciwsloneczne",
  sunglasses: "typ:przeciwsloneczne",
  damskie: "dla:damskie",
  women: "dla:damskie",
  meskie: "dla:meskie",
  men: "dla:meskie",
  unisex: "dla:unisex",
  metal: "material:metal",
  metalowe: "material:metal",
  acetat: "material:acetat",
  acetate: "material:acetat",
  octan: "material:acetat",
};

export function normFiltr(f: unknown): string | null {
  const q = bez(f).trim().replace(/\s+/g, "");
  const m = q.match(/^(?:cena:?|do|max|ponizej|upto)?(\d{2,5})(?:zl|pln)?$/);
  if (m) return `cena:${m[1]}`;
  if (FILTRY[q]) return FILTRY[q];
  const [k, v = ""] = q.split(":");
  if (k === "cena" && Number(v) > 0) return `cena:${Number(v)}`;
  if (k === "nowosc") return "nowosc";
  if (k === "typ" && ["korekcyjne", "przeciwsloneczne"].includes(v)) return `typ:${v}`;
  if (k === "dla" && ["damskie", "meskie", "unisex"].includes(v)) return `dla:${v}`;
  if (k === "material" && ["metal", "acetat"].includes(v)) return `material:${v}`;
  if (["typ", "dla", "material"].includes(k) && FILTRY[v]) return FILTRY[v];
  return null;
}

export function pasuje(o: OprawkaCzatu, F: string[]): boolean {
  const g = new Map<string, string[]>();
  for (const f of F) {
    const [k, v = ""] = f.split(":");
    g.set(k, [...(g.get(k) ?? []), v]);
  }
  return [...g].every(([k, vs]) =>
    vs.some((v) =>
      k === "nowosc"
        ? o.nowosc
        : k === "cena"
          ? o.cena <= Number(v)
          : k === "dla"
            ? o.dla === v || o.dla === "unisex"
            : k === "typ"
              ? o.typ === v
              : k === "material"
                ? o.material === v
                : true,
    ),
  );
}

/** Szukanie po słowach (kształt, kolor, nazwa) jak w galerii: każde słowo musi pasować, końcówki odmiany są luźne. */
export function pasujeSlowa(o: OprawkaCzatu, q: string): boolean {
  const slowa = bez(q)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1);
  if (!slowa.length) return true;
  const s = bez(`${o.nazwa} ${o.linia} ${o.slowa} ${o.kolory.map((k) => `${k.slug} ${k.nazwa.pl} ${k.nazwa.en} ${k.nazwa.it}`).join(" ")}`);
  return slowa.every((w) => s.includes(w) || (w.length > 4 && s.includes(w.slice(0, Math.max(4, w.length - 2)))));
}

/** Lista filtrów czatu na obiekt kontraktu galerii (szyna "galeria:filtruj"). */
export function naFiltrGalerii(F: string[], szukaj = ""): FiltrGalerii {
  const f: FiltrGalerii = { typ: null, dla: null, material: null, nowosci: false, szukaj };
  for (const q of F) {
    const [k, v] = q.split(":");
    if (k === "typ") f.typ = v as FiltrGalerii["typ"];
    else if (k === "dla") f.dla = v as FiltrGalerii["dla"];
    else if (k === "material") f.material = v as FiltrGalerii["material"];
    else if (k === "nowosc") f.nowosci = true;
    else if (k === "cena") f.cenaDo = Number(v);
  }
  return f;
}
