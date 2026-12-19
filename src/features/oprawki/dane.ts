import type { Oprawka } from "@/server/typy";
import type { FiltrGalerii } from "@/lib/szyna";
import { clamp } from "@/lib/ruch";
import { bezOgonkow } from "@/lib/utils";

/*
 * Czyste funkcje galerii (serwer i przeglądarka): filtry, kolejność, histogram cen, wymiary i dopasowanie.
 * Port galeria.js z rozpiski. Zasada filtrów: w grupie "lub", między grupami "i". Damskie i męskie obejmują też unisex.
 */
export const KROK = 50;
/** ile kart dokłada "Pokaż więcej" w zwykłej siatce */
export const STRONA = 6;

export type Rodzaj = Oprawka["typ"];
export type Dla = Oprawka["dla"];
export type Material = Oprawka["material"];

export type Filtr = {
  rodzaj: Rodzaj[];
  dla: Dla[];
  material: Material[];
  nowosc: boolean;
  od: number;
  do: number;
  /** szukanie z lupy albo czatu (bez ogonków, wszystkie słowa muszą pasować) */
  q: string;
};
export type Granice = { min: number; max: number };

export const RODZAJE: Rodzaj[] = ["korekcyjne", "przeciwsloneczne"];
export const DLA: Dla[] = ["damskie", "meskie", "unisex"];
export const MATERIALY: Material[] = ["metal", "acetat"];

export function granice(oprawki: readonly Pick<Oprawka, "cena">[]): Granice {
  if (!oprawki.length) return { min: 0, max: KROK * 20 };
  const ceny = oprawki.map((o) => o.cena);
  const min = Math.floor(Math.min(...ceny) / KROK) * KROK;
  const max = Math.max(min + KROK, Math.ceil(Math.max(...ceny) / KROK) * KROK);
  return { min, max };
}

export function pustyFiltr(g: Granice): Filtr {
  return { rodzaj: [], dla: [], material: [], nowosc: false, od: g.min, do: g.max, q: "" };
}

export const cenaRuszona = (f: Filtr, g: Granice) => f.od > g.min || f.do < g.max;

export function ileAktywnych(f: Filtr, g: Granice): number {
  return f.rodzaj.length + f.dla.length + f.material.length + (f.nowosc ? 1 : 0) + (cenaRuszona(f, g) ? 1 : 0) + (f.q ? 1 : 0);
}

/** tekst, w którym szukamy: nazwa, linia, słowa, materiał i kolory w trzech językach, rodzaj */
function stog(o: Oprawka): string {
  return bezOgonkow(
    [
      o.nazwa,
      o.linia,
      o.slowa,
      o.materialOpis.pl,
      o.materialOpis.en,
      o.materialOpis.it,
      ...o.kolory.flatMap((k) => [k.nazwa.pl, k.nazwa.en, k.nazwa.it]),
      o.typ,
      o.typ === "przeciwsloneczne" ? "sloneczne sunglasses sole" : "korekcyjne prescription vista",
      o.dla,
      o.material,
    ].join(" "),
  );
}

export function pasujeTekst(o: Oprawka, q: string): boolean {
  const slowa = bezOgonkow(q).split(/[^a-z0-9]+/).filter((s) => s.length > 1);
  if (!slowa.length) return true;
  const s = stog(o);
  /* "okragle" ma pasować do "okrągłe", "metalowe" do "metal": porównujemy początki słów (min. 4 litery) */
  return slowa.every((w) => s.includes(w) || (w.length > 4 && s.includes(w.slice(0, Math.max(4, w.length - 2)))));
}

export function pasuje(o: Oprawka, f: Filtr): boolean {
  return (
    (!f.rodzaj.length || f.rodzaj.includes(o.typ)) &&
    (!f.dla.length || f.dla.some((v) => (v === "unisex" ? o.dla === "unisex" : o.dla === v || o.dla === "unisex"))) &&
    (!f.material.length || f.material.includes(o.material)) &&
    (!f.nowosc || o.nowosc) &&
    o.cena >= f.od &&
    o.cena <= f.do &&
    (!f.q || pasujeTekst(o, f.q))
  );
}

/** kolejność w zwykłej siatce: najpierw nowości, potem jak w katalogu */
export function kolejnosc(oprawki: readonly Oprawka[]): number[] {
  return oprawki
    .map((_, i) => i)
    .sort((a, b) => Number(oprawki[b].nowosc) - Number(oprawki[a].nowosc) || a - b);
}

/**
 * Histogram cen: słupek tym wyższy, im częściej klienci wybierają tę cenę (popularność z danych), wygładzony
 * i nigdy zerowy (minimum .14), żeby suwak nie wyglądał na pusty.
 */
export function popularnosc(oprawki: readonly Oprawka[], g: Granice): number[] {
  const kub = Math.max(1, Math.round((g.max - g.min) / KROK));
  const h = new Array<number>(kub).fill(0);
  for (const o of oprawki) {
    const w = (o.popularnosc || 1) * (o.nowosc ? 1.15 : 1),
      b = clamp(Math.floor((o.cena - g.min) / KROK), 0, kub - 1);
    for (let j = 0; j < kub; j++) h[j] += w * Math.exp(-(((j - b) / 1.2) ** 2) / 2);
  }
  const m = Math.max(...h) || 1;
  return h.map((v) => 0.14 + (0.86 * v) / m);
}

export const sumaStanu = (o: Pick<Oprawka, "stan">) => o.stan.skoczow + o.stan.wapienica;

/* ---------- opis w podglądzie: wymiary i dopasowanie ---------- */
export function wymiary(o: Pick<Oprawka, "wymiar">) {
  const [szk = 0, most = 0, zaus = 0] = (o.wymiar.match(/\d+/g) ?? []).map(Number);
  return { szk, most, zaus, cala: szk && most ? 2 * szk + most + 14 : 0 };
}

export type KluczTwarzy = "waska" | "srednia" | "szeroka";
export const twarz = (cala: number): KluczTwarzy | null => (!cala ? null : cala < 132 ? "waska" : cala <= 140 ? "srednia" : "szeroka");

export type KluczWagi = "bardzo" | "ciezkie" | "wsamraz";
export const lekkosc = (waga: number): KluczWagi => (waga <= 15 ? "bardzo" : waga >= 28 ? "ciezkie" : "wsamraz");

export type KluczKsztaltu = "pilotki" | "kocie" | "geometryczne" | "kwadrat" | "prostokat" | "okragle";
export function ksztalt(o: Pick<Oprawka, "slowa" | "nazwa">): KluczKsztaltu {
  const c = bezOgonkow(`${o.slowa} ${o.nazwa}`);
  if (/pilotk/.test(c)) return "pilotki";
  if (/kocie/.test(c)) return "kocie";
  if (/geometr|szesciok/.test(c)) return "geometryczne";
  if (/kwadrat|duze/.test(c)) return "kwadrat";
  if (/prostok/.test(c)) return "prostokat";
  return "okragle";
}

export type KluczMaterialu = "materialAcetat" | "materialTytan" | "materialMetal";
export function rodzajMaterialu(o: Pick<Oprawka, "material" | "materialOpis" | "linia" | "slowa">): KluczMaterialu {
  if (o.material === "acetat") return "materialAcetat";
  if (/tytan/i.test(`${o.materialOpis.pl} ${o.linia} ${o.slowa}`)) return "materialTytan";
  return "materialMetal";
}

/** "w", "i", "z" nie zostają na końcu wiersza (twarda spacja po jednoliterowym słowie) */
export function bezSierot(s: string): string {
  return s.replace(/(^|[\s(„])([aiouwzAIOUWZ])\s+(?=\S)/g, "$1$2 ");
}

/** filtr z szyny (lupa, czat: pojedyncze wartości) -> stan filtrów galerii */
export function zFiltraGalerii(f: FiltrGalerii, g: Granice): Filtr {
  const wynik = pustyFiltr(g);
  if (f.typ) wynik.rodzaj = [f.typ];
  if (f.dla) wynik.dla = [f.dla];
  if (f.material) wynik.material = [f.material];
  wynik.nowosc = !!f.nowosci;
  wynik.q = (f.szukaj ?? "").trim().slice(0, 60);
  const od = Number(f.cenaOd) || g.min,
    d = Number(f.cenaDo) || g.max;
  wynik.od = clamp(Math.floor((od - g.min) / KROK) * KROK + g.min, g.min, g.max - KROK);
  wynik.do = clamp(Math.ceil((d - g.min) / KROK) * KROK + g.min, wynik.od + KROK, g.max);
  return wynik;
}
