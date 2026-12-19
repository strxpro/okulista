import { clamp } from "@/lib/ruch";

/*
 * Układ muru nowości (masonry z rozpiski, galeria.js): każdy kafel idzie do najkrótszej kolumny, pierwszy bierze dwie,
 * a kafle pod nim rosną albo maleją w granicach swoich proporcji, żeby dół był równy.
 * Czysta funkcja: liczy się raz, także na serwerze. Odstęp jest ułamkiem szerokości, więc cały układ to procenty:
 * CSS wybiera wariant (5, 4, 3 albo 2 kolumny), a wysokość muru jest znana, zanim ruszy JS i przyjdą zdjęcia.
 */
export const KOLUMNY = [5, 4, 3, 2] as const;
export type Kolumny = (typeof KOLUMNY)[number];
/** od jakiej szerokości okna który wariant: to samo w kino.css (.nm) */
export const kolumnyDla = (w: number): Kolumny => (w >= 1680 ? 5 : w >= 1100 ? 4 : w >= 640 ? 3 : 2);

export type Ujecie = "hero" | "detal" | "przod" | "bok";
export const UJECIA: readonly Ujecie[] = ["hero", "detal", "przod", "bok"];
/** najwięcej kafli przy 5, 4, 3 i 2 kolumnach */
export const ILE: Record<Kolumny, number> = { 5: 14, 4: 12, 3: 10, 2: 8 };
/* wysokość / szerokość: zwykła, najniższa, najwyższa */
const AR: Record<Ujecie, readonly [number, number, number]> = {
  hero: [0.75, 0.64, 0.92],
  detal: [1.3, 1.04, 1.48],
  przod: [0.88, 0.78, 1],
  bok: [0.8, 0.64, 0.96],
};
const ODSTEP: Record<Kolumny, number> = { 5: 17, 4: 17, 3: 19, 2: 29 };

/** ułamki szerokości i wysokości muru; grupa = kolumny, które płyną razem */
export type Miejsce = { x: number; y: number; w: number; h: number; duzy: boolean; grupa: number };
export type UkladMuru = { /** szerokość / wysokość */ proporcje: number; grup: number; miejsca: Miejsce[] };

type K = { ar: readonly [number, number, number]; x: number; y: number; w: number; h: number; c: number; duzy: boolean };

export function ulozMur(ujecia: readonly Ujecie[], ile: Kolumny): UkladMuru {
  const W = 1000,
    g = ODSTEP[ile],
    cw = (W - (ile - 1) * g) / ile,
    n = Math.min(ujecia.length, ILE[ile]);
  const h = new Array<number>(ile).fill(0),
    /* kafle kolumny pod jej ostatnim dużym kaflem: tylko one mogą zmieniać wysokość, bo nic na nich nie stoi */
    kol: K[][] = Array.from({ length: ile }, () => []),
    oj = h.map((_, q) => q),
    duze: number[] = [],
    kafle: K[] = [];
  const pien = (q: number): number => (oj[q] === q ? q : (oj[q] = pien(oj[q])));
  const ostatni = (q: number): K | undefined => kol[q][kol[q].length - 1];

  for (let i = 0; i < n; i++) {
    const ar = AR[ujecia[i]];
    let span = 1,
      c = 0;
    /* duży kafel: pierwszy zawsze, przy pięciu kolumnach drugi w drugiej połowie, nigdy obok pierwszego */
    if (ile >= 3 && (i === 0 || (ile >= 5 && i >= 7 && i <= n - 4 && duze.length < 2))) {
      let a = -1,
        naj = Infinity;
      for (let q = 0; q < ile - 1; q++) {
        if (duze.some((p) => Math.abs(p - q) <= 1)) continue;
        const roznica = Math.abs(h[q] - h[q + 1]),
          o = ostatni(h[q] < h[q + 1] ? q : q + 1);
        if (roznica >= 0.5 && !(o && o.h + roznica <= o.ar[2] * o.w + 0.5)) continue;
        const v = Math.max(h[q], h[q + 1]) + roznica;
        if (v < naj - 0.5) {
          naj = v;
          a = q;
        }
      }
      if (a >= 0) {
        const nizsza = h[a] < h[a + 1] ? a : a + 1,
          roznica = Math.abs(h[a] - h[a + 1]),
          o = ostatni(nizsza);
        if (roznica >= 0.5 && o) {
          o.h += roznica;
          h[nizsza] += roznica;
        }
        span = 2;
        c = a;
        duze.push(a);
      }
    }
    if (span === 1) c = h.indexOf(Math.min(...h));
    const w = span * cw + (span - 1) * g;
    const t: K = { ar, c, duzy: span === 2, x: c * (cw + g), y: span === 2 ? Math.max(h[c], h[c + 1]) : h[c], w, h: w * (span === 2 ? 0.7 : ar[0]) };
    kafle.push(t);
    for (let q = c; q < c + span; q++) {
      h[q] = t.y + t.h + g;
      if (span === 2) kol[q] = [];
      else kol[q].push(t);
    }
    if (span === 2) oj[pien(c + 1)] = pien(c);
  }

  /* równy dół: kafle pod ostatnim dużym zmieniają wysokość, każdy po trochu, w stronę wspólnej linii */
  const zakres = kol.map((L, q) => [h[q] - L.reduce((s, t) => s + t.h - t.ar[1] * t.w, 0), h[q] + L.reduce((s, t) => s + t.ar[2] * t.w - t.h, 0)]);
  const dol = Math.max(...zakres.map((z) => z[0])),
    gora = Math.min(...zakres.map((z) => z[1])),
    cel = dol <= gora ? clamp(h.reduce((a, b) => a + b) / ile, dol, gora) : (dol + gora) / 2;
  kol.forEach((L, q) => {
    const d = clamp(cel, zakres[q][0], zakres[q][1]) - h[q];
    if (Math.abs(d) < 0.01 || !L.length) return;
    const zapas = L.map((t) => Math.max(0, d > 0 ? t.ar[2] * t.w - t.h : t.h - t.ar[1] * t.w)),
      suma = zapas.reduce((a, b) => a + b, 0);
    if (!suma) return;
    let y = L[0].y;
    L.forEach((t, k) => {
      t.h += (d * zapas[k]) / suma;
      t.y = y;
      y += t.h + g;
    });
    h[q] = y;
  });

  const pnie = [...new Set(h.map((_, q) => pien(q)))],
    H = Math.max(1, Math.max(...h) - g);
  return {
    proporcje: W / H,
    grup: pnie.length,
    miejsca: kafle.map((t) => ({ x: t.x / W, y: t.y / H, w: t.w / W, h: t.h / H, duzy: t.duzy, grupa: pnie.indexOf(pien(t.c)) })),
  };
}