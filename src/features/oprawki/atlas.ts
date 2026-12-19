import { obrazWTle } from "@/lib/obraz-w-tle";

/*
 * Atlas szklanej siatki: 4 kolumny kafli po 640 x 480 (razy k), na każdym zdjęcie, nazwa, cena i znak "Nowość".
 * Powstaje po jednym kaflu: małe płótno w zwykłej pamięci, od razu wgrane w swoje miejsce tekstury. Cały atlas rysowany
 * naraz trzymał w karcie graficznej płótno 2560 x 1920 i szesnaście pełnych zdjęć, a telefon tego nie udźwignął.
 */
export type KafelAtlasu = { zdjecie: string; nazwa: string; cena: string; nowosc: boolean };

export const KOLUMNY = 4;
/** ile następnych zdjęć wczytuje się z wyprzedzeniem */
const ZAPAS = 3;

/** napis na kaflu (w polu 640 x 480): margines, linia ceny i linia nazwy; pn i pc to stopnie nazwy i ceny */
export const napis = (pn: number, pc: number) => {
  const cena = pn > 42 ? 406 : 401;
  return { M: pn > 42 ? 70 : 84, cena, nazwa: cena - pc * 1.05 - 10 };
};

/** zdjęcie od razu w wielkości kafla, zmniejszone w osobnym wątku: rysowanie trwa wtedy chwilę i nie zatrzymuje przewijania */
async function wczytajObraz(src: string, w: number, h: number): Promise<ImageBitmap | HTMLImageElement | null> {
  try {
    const r = await fetch(src),
      b = r.ok ? await obrazWTle(await r.blob(), { resizeWidth: w, resizeHeight: h, resizeQuality: "high" }, true) : null;
    if (b) return b;
  } catch {
    /* niżej zwykły obraz */
  }
  return new Promise((res) => {
    const im = new Image();
    im.decoding = "async";
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });
}

/** krój z next/font (zmienna CSS z listą rodzin), do rysowania na canvas */
function kroj(zmienna: string, zapas: string): string {
  const v = getComputedStyle(document.body).getPropertyValue(zmienna).trim();
  return v || zapas;
}

/** jeden kafel w polu 640 x 480: zdjęcie, podpis i znak "Nowość" z dala od załamującego brzegu */
function rysuj(x: CanvasRenderingContext2D, o: KafelAtlasu, m: ImageBitmap | HTMLImageElement | null, nowosc: string, pn: number, pc: number, tablica: string, tekst: string) {
  const { M, cena: cenaY, nazwa: nazwaY } = napis(pn, pc);
  if (m) x.drawImage(m, 0, 0, 640, 480);
  else {
    const g = x.createLinearGradient(0, 0, 640, 480);
    g.addColorStop(0, "#dcdad5");
    g.addColorStop(1, "#b8b5af");
    x.fillStyle = g;
    x.fillRect(0, 0, 640, 480);
  }
  /* nazwa, która nie mieści się w kaflu, łamie się na dwa wiersze zamiast się ściskać */
  x.font = `${pn}px ${tablica}`;
  const wiersze = [o.nazwa],
    sp = o.nazwa.lastIndexOf(" ");
  if (sp > 0 && x.measureText(o.nazwa).width > 640 - 2 * M) wiersze.splice(0, 1, o.nazwa.slice(0, sp), o.nazwa.slice(sp + 1));
  const gora = 250 - (pn - 42) * 2 - (wiersze.length - 1) * pn;
  const g = x.createLinearGradient(0, gora, 0, 480);
  g.addColorStop(0, "rgba(12,12,11,0)");
  g.addColorStop(1, "rgba(12,12,11,.72)");
  x.fillStyle = g;
  x.fillRect(0, gora, 640, 480 - gora);
  x.fillStyle = "#f4f2ed";
  wiersze.forEach((w, j) => x.fillText(w, M, nazwaY - (wiersze.length - 1 - j) * pn * 1.04, 640 - 2 * M));
  x.font = `500 ${pc}px ${tekst}`;
  x.fillText(o.cena, M, cenaY);
  if (o.nowosc) {
    const pz = Math.round(pc * 0.92),
      wz = Math.round(pz * 1.9);
    x.font = `600 ${pz}px ${tekst}`;
    const w = x.measureText(nowosc).width + pz * 1.8;
    x.fillStyle = "rgba(22,21,20,.88)";
    x.beginPath();
    x.roundRect(M, 70, w, wz, wz / 2);
    x.fill();
    x.fillStyle = "#f5f4f1";
    x.fillText(nowosc, M + pz * 0.9, 70 + wz / 2 + pz * 0.34);
  }
}

/**
 * Rysuje kafle po kolei i oddaje każdy do wgrania. Między kaflami główny wątek jest wolny, a w pamięci stoi najwyżej
 * ZAPAS + 1 zdjęć naraz (następne wczytują się, gdy to się rysuje). wgraj zwraca false, gdy dalsze kafle nie są już potrzebne.
 */
export async function rysujAtlas(kafle: KafelAtlasu[], nowosc: string, k: number, pn: number, pc: number, wgraj: (i: number, c: HTMLCanvasElement) => boolean): Promise<boolean> {
  const tablica = kroj("--font-dobner", '"Arial Black", sans-serif'),
    /* cały stos tekstu (z rodziną polskich liter przed Hankenem), inaczej "zł" w cenie ściągałoby pełny plik latin-ext */
    tekst = kroj("--font-tekst", "system-ui, sans-serif");
  const w = Math.round(640 * k),
    h = Math.round(480 * k);
  const wDrodze: Promise<ImageBitmap | HTMLImageElement | null>[] = [],
    dobierz = (do_: number) => {
      while (wDrodze.length < Math.min(do_, kafle.length)) wDrodze.push(wczytajObraz(kafle[wDrodze.length].zdjecie, w, h));
    };
  dobierz(ZAPAS);
  await Promise.race([
    /* z próbką tekstu: bez niej load() bierze tylko krój spacji, a plik z polskimi literami ("zł", "Nowość") mógłby dojść po rysowaniu */
    Promise.all(
      [
        [`40px ${tablica}`, " "],
        [`500 24px ${tekst}`, "0123456789 zł"],
        [`600 22px ${tekst}`, nowosc],
      ].map(([f, t]) => document.fonts.load(f, t).catch(() => [])),
    ),
    new Promise((r) => setTimeout(r, 1500)),
  ]);
  const c = document.createElement("canvas");
  c.width = 640 * k;
  c.height = 480 * k;
  /* płótno w zwykłej pamięci: i tak trafia od razu do tekstury, a drugi egzemplarz w karcie graficznej tylko by zajmował miejsce */
  const x = c.getContext("2d", { willReadFrequently: true });
  let ok = !!x;
  for (let i = 0; x && ok && i < kafle.length; i++) {
    const m = await wDrodze[i];
    dobierz(i + 1 + ZAPAS);
    x.setTransform(k, 0, 0, k, 0, 0);
    x.imageSmoothingQuality = "high";
    rysuj(x, kafle[i], m, nowosc, pn, pc, tablica, tekst);
    if (m && "close" in m) m.close();
    ok = wgraj(i, c);
    /* przerwane w połowie: to, co już się wczytało, oddaje pamięć */
    if (!ok) for (const q of wDrodze.slice(i + 1)) void q.then((b) => b && "close" in b && b.close());
  }
  /* Safari trzyma pamięć płótna, dopóki ma ono rozmiar */
  c.width = c.height = 0;
  return ok;
}
