import "server-only";
import { createHash } from "node:crypto";
import type sharpTyp from "sharp";

/*
 * Obróbka zdjęcia oprawki od właściciela (sharp, w procesie serwera, bez sieci):
 * 1) przygotuj: obrót z EXIF, najwyżej 2400 px, sRGB bez przezroczystości; mały podgląd JPEG dla modelu wizyjnego;
 *    zgadywanie, gdzie stoi oprawka (różnica od tła przy brzegach + krawędzie) i jaki ma kolor,
 * 2) kadruj: wycięcie 4:3 wokół oprawki (oprawka zajmuje ok. 80% szerokości, jak na kaflach z pracowni), wyrównanie
 *    światła (rozciągnięcie jasności, łagodny balans bieli, jasność jak na kaflach), tło jak na kaflach (niżej),
 *    lekkie wyostrzenie, warianty webp 1600/1080/540 i JPEG do karty w Telegramie.
 * Kafle z pracowni (public/oprawki/*.webp) mają 1080 x 810, neutralne szare tło (ciemniejsze u góry, jaśniejsze u dołu)
 * i średnią jasność ok. 105-155, więc nowe zdjęcie celuje w to samo, żeby nie odstawało w siatce WebGL, karcie, lupie i czacie.
 * Tło (bez nowych pakietów, sam sharp i pętle na pikselach):
 *  - jednolite przy brzegach (papier, gładki blat: mały rozrzut wokół gładkiego modelu oświetlenia) -> przeniesione na
 *    tło kafli mnożnikowo (piksel / model tła * tło kafli), więc cienie zostają (łagodniej), a oprawka pod miękką maską
 *    (kolor, ciemne i jasne miejsca, krawędzie) zostaje nietknięta; cienki drut poza maską tylko zmienia ton razem z tłem,
 *  - niejednolite (drewno, rzeczy na stole) -> delikatne wygaszenie brzegów do tła kafli, oprawka poza zasięgiem.
 */
type Sharp = typeof sharpTyp;
export type Ramka = { x: number; y: number; w: number; h: number };
export type Przygotowane = {
  raw: Buffer;
  szer: number;
  wys: number;
  /** JPEG dla modelu wizyjnego (najwyżej 640 px: mniej tokenów, limit minutowy Groq) i jego wymiary */
  podglad: { jpeg: Buffer; w: number; h: number };
  ramka: Ramka;
  /** heurystyka naprawdę coś znalazła (inaczej ramka to domyślny środek zdjęcia) */
  ramkaPewna: boolean;
  kolor: string;
  /** zdjęcie 240 px (RGB) do szukania oprawki w okolicy prostokąta modelu */
  maly: { px: Buffer; w: number; h: number };
};
/** co zrobiło się z tłem: przeniesione na tło kafli, wygaszone przy brzegach (niejednolite) */
export type RodzajTla = "zastapione" | "wygaszone";
export type Warianty = { pliki: { przyrostek: "" | "-540" | "-1600"; dane: Buffer }[]; karta: Buffer; hasz: string; tlo: RodzajTla };

let s0: Sharp | null | undefined;
async function wezSharp(): Promise<Sharp> {
  if (s0 === undefined) {
    try {
      const m = (await import("sharp")) as unknown as { default?: Sharp };
      s0 = m.default ?? (m as unknown as Sharp);
    } catch {
      s0 = null;
    }
  }
  if (!s0) throw new Error("sharp niedostepny");
  return s0;
}
export async function obrobkaDziala(): Promise<boolean> {
  try {
    await wezSharp();
    return true;
  } catch {
    return false;
  }
}

const MAKS_PIKSELI = 60_000_000;
/* dłuższy bok poniżej tego = miniatura albo zrzut: kafel 1080 px i podgląd 1600 px byłyby rozmyte */
const MIN_BOK = 720;
/* tło pod przezroczystością (oprawka wycięta z tła, PNG od dostawcy): jasna szarość zamiast czerni */
const TLO_PRZEZROCZYSTEGO = "#dddad5";
const FORMATY = new Set(["jpeg", "png", "webp", "heif", "avif", "tiff"]);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Zdjęcie, którego nie warto obrabiać: właściciel dostaje konkretny powód zamiast ogólnego błędu. */
export class BladZdjecia extends Error {
  constructor(public rodzaj: "male" | "duze") {
    super(`zdjecie ${rodzaj}`);
  }
}

export async function przygotuj(dane: Uint8Array): Promise<Przygotowane> {
  const S = await wezSharp();
  /* sam nagłówek (bez dekodowania), więc bez limitu: wymiary sprawdzamy niżej, żeby podać właścicielowi powód */
  const meta = await S(dane, { limitInputPixels: false }).metadata();
  if (!meta.format || !FORMATY.has(meta.format)) throw new Error("zly format zdjecia");
  if (meta.width && meta.height) {
    if (meta.width * meta.height > MAKS_PIKSELI) throw new BladZdjecia("duze");
    if (Math.max(meta.width, meta.height) < MIN_BOK) throw new BladZdjecia("male");
  }
  const { data, info } = await S(dane, { limitInputPixels: MAKS_PIKSELI, failOn: "error" })
    .rotate()
    .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
    .flatten({ background: TLO_PRZEZROCZYSTEGO })
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const raw = { width: info.width, height: info.height, channels: 3 as const };
  const pg = await S(data, { raw }).resize({ width: 640, height: 640, fit: "inside" }).jpeg({ quality: 82 }).toBuffer({ resolveWithObject: true });
  const podglad = { jpeg: pg.data, w: pg.info.width, h: pg.info.height };
  const m = await S(data, { raw }).resize({ width: 240 }).raw().toBuffer({ resolveWithObject: true });
  const { ramka, kolor, znaleziona } = szukajOprawki(m.data, m.info.width, m.info.height);
  return { raw: data, szer: info.width, wys: info.height, podglad, ramka, ramkaPewna: znaleziona, kolor, maly: { px: m.data, w: m.info.width, h: m.info.height } };
}

/**
 * Kadr z dwóch źródeł. Model wizyjny wie, CO jest oprawką, ale jego prostokąt bywa przesunięty o kilkanaście procent
 * (zwłaszcza w pionie). Heurystyka (różnica od tła + krawędzie) trafia w brzegi, ale potrafi złapać blok, krawędź stołu
 * albo cień i wtedy jest dużo większa od oprawki.
 * 1) heurystyka podobnej wielkości i zachodzi na prostokąt modelu -> jej brzegi;
 * 2) heurystyka za duża -> szukamy od nowa tylko w okolicy prostokąta modelu (tło liczone przy brzegach tej okolicy) i bierzemy
 *    wynik, gdy jest podobnej wielkości; 3) inaczej prostokąt modelu z małym zapasem.
 */
export function dociagnij(p: Przygotowane, g: Ramka): Ramka {
  const zZapasem = { x: g.x - 0.02, y: g.y - 0.03, w: g.w + 0.04, h: g.h + 0.06 };
  if (p.ramkaPewna && podobna(p.ramka, g)) return p.ramka;
  const zapas = 0.12;
  const ox = clamp(g.x - zapas, 0, 1),
    oy = clamp(g.y - zapas, 0, 1);
  const ow = clamp(g.x + g.w + zapas, 0, 1) - ox,
    oh = clamp(g.y + g.h + zapas, 0, 1) - oy;
  const { px, w, h } = p.maly;
  const x0 = Math.floor(ox * w),
    y0 = Math.floor(oy * h);
  const sw = Math.max(8, Math.round(ow * w)),
    sh = Math.max(8, Math.round(oh * h));
  if (x0 + sw > w || y0 + sh > h) return zZapasem;
  const wyc = Buffer.alloc(sw * sh * 3);
  for (let y = 0; y < sh; y++) px.copy(wyc, y * sw * 3, ((y0 + y) * w + x0) * 3, ((y0 + y) * w + x0 + sw) * 3);
  const { ramka: r, znaleziona } = szukajOprawki(wyc, sw, sh);
  const lok = { x: ox + r.x * ow, y: oy + r.y * oh, w: r.w * ow, h: r.h * oh };
  return znaleziona && podobna(lok, g) ? lok : zZapasem;
}

/** ramka heurystyki podobnej wielkości co prostokąt modelu (model zaniża wysokość) i zachodzi na niego co najmniej w 1/3 */
function podobna(a: Ramka, g: Ramka): boolean {
  if (!(a.w > g.w * 0.6 && a.w < g.w * 1.35 && a.h > g.h * 0.4 && a.h < g.h * 2.2)) return false;
  const iw = Math.min(a.x + a.w, g.x + g.w) - Math.max(a.x, g.x),
    ih = Math.min(a.y + a.h, g.y + g.h) - Math.max(a.y, g.y);
  return iw > 0 && ih > 0 && iw * ih >= Math.min(a.w * a.h, g.w * g.h) / 3;
}

/* ---------- gdzie jest oprawka (bez sieci) ---------- */
function mediana(v: number[]): number {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  return s[s.length >> 1];
}
function percentyl(v: number[], p: number): number {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))];
}
const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((x) => clamp(Math.round(x), 0, 255).toString(16).padStart(2, "0")).join("")}`;

/** tło = mediana pikseli przy brzegach; oprawka = to, co od tła odstaje kolorem albo krawędzią */
function maska(px: Buffer, w: number, h: number, x0: number, y0: number, x1: number, y1: number) {
  const ring = Math.max(2, Math.round(Math.min(x1 - x0, y1 - y0) * 0.07));
  const br: number[] = [],
    bg: number[] = [],
    bb: number[] = [];
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      if (x - x0 >= ring && x1 - 1 - x >= ring && y - y0 >= ring && y1 - 1 - y >= ring) continue;
      const i = (y * w + x) * 3;
      br.push(px[i]);
      bg.push(px[i + 1]);
      bb.push(px[i + 2]);
    }
  const tlo = [mediana(br), mediana(bg), mediana(bb)];
  const s = new Float32Array(w * h);
  const brzeg: number[] = [];
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 3;
      const d = Math.abs(px[i] - tlo[0]) + Math.abs(px[i + 1] - tlo[1]) + Math.abs(px[i + 2] - tlo[2]);
      const j = x + 1 < x1 ? i + 3 : i,
        k = y + 1 < y1 ? i + w * 3 : i;
      const gr = Math.abs(px[i] - px[j]) + Math.abs(px[i + 1] - px[j + 1]) + Math.abs(px[i] - px[k]) + Math.abs(px[i + 1] - px[k + 1]);
      const v = d * 0.7 + gr * 1.2;
      s[y * w + x] = v;
      if (x - x0 < ring || x1 - 1 - x < ring || y - y0 < ring || y1 - 1 - y < ring) brzeg.push(v);
    }
  const prog = Math.max(42, percentyl(brzeg, 0.9) * 1.6);
  return { s, prog, tlo };
}

function szukajOprawki(px: Buffer, w: number, h: number): { ramka: Ramka; kolor: string; znaleziona: boolean } {
  const { s, prog } = maska(px, w, h, 0, 0, w, h);
  const kol = new Float64Array(w),
    rz = new Float64Array(h);
  let razem = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (s[y * w + x] > prog) {
        kol[x]++;
        rz[y]++;
        razem++;
      }
  let ramka: Ramka = { x: 0.1, y: 0.2, w: 0.8, h: 0.6 };
  let znaleziona = false;
  if (razem > w * h * 0.006) {
    const tnij = (v: Float64Array) => {
      const cel = razem * 0.03;
      let a = 0,
        b = v.length - 1,
        sa = 0,
        sb = 0;
      while (a < b && sa + v[a] < cel) sa += v[a++];
      while (b > a && sb + v[b] < cel) sb += v[b--];
      return [a, b + 1];
    };
    const [xa, xb] = tnij(kol),
      [ya, yb] = tnij(rz);
    if (xb - xa > w * 0.12 && yb - ya > h * 0.06) {
      ramka = { x: xa / w, y: ya / h, w: (xb - xa) / w, h: (yb - ya) / h };
      znaleziona = true;
    }
  }
  /* kolor: w środku ramki tło liczymy od nowa (np. zdjęcie leży na blacie), oprawka = to, co od niego odstaje */
  const x0 = Math.floor(ramka.x * w),
    y0 = Math.floor(ramka.y * h),
    x1 = Math.min(w, Math.ceil((ramka.x + ramka.w) * w)),
    y1 = Math.min(h, Math.ceil((ramka.y + ramka.h) * h));
  const wn = maska(px, w, h, x0, y0, x1, y1);
  const r: number[] = [],
    g: number[] = [],
    b: number[] = [];
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 3;
      const d = Math.abs(px[i] - wn.tlo[0]) + Math.abs(px[i + 1] - wn.tlo[1]) + Math.abs(px[i + 2] - wn.tlo[2]);
      if (d > Math.max(40, wn.prog * 0.6)) {
        r.push(px[i]);
        g.push(px[i + 1]);
        b.push(px[i + 2]);
      }
    }
  const kolor = r.length > 8 ? hex(mediana(r), mediana(g), mediana(b)) : hex(wn.tlo[0], wn.tlo[1], wn.tlo[2]);
  return { ramka, kolor, znaleziona };
}

/** Ramka od modelu albo z heurystyki: sensowna = mieści się w zdjęciu i nie jest maleńka. */
export function ramkaOk(r: Ramka | null | undefined): r is Ramka {
  return !!r && [r.x, r.y, r.w, r.h].every((v) => Number.isFinite(v)) && r.x >= -0.02 && r.y >= -0.02 && r.w > 0.12 && r.h > 0.05 && r.x + r.w <= 1.02 && r.y + r.h <= 1.02;
}

/* ---------- kadr 4:3, światło, warianty ---------- */
export async function kadruj(p: Przygotowane, r: Ramka): Promise<Warianty> {
  const S = await wezSharp();
  const W = p.szer,
    H = p.wys;
  const fx = clamp(r.x, 0, 1) * W,
    fy = clamp(r.y, 0, 1) * H,
    fw = clamp(r.w, 0.05, 1) * W,
    fh = clamp(r.h, 0.05, 1) * H;
  let bw = Math.max(fw / 0.8, ((fh / 0.6) * 4) / 3, 480);
  let bh = (bw * 3) / 4;
  if (bw > W) {
    bw = W;
    bh = (bw * 3) / 4;
  }
  if (bh > H) {
    bh = H;
    bw = (bh * 4) / 3;
  }
  const lewo = Math.round(clamp(fx + fw / 2 - bw / 2, 0, W - bw)),
    /* oprawka odrobinę poniżej środka, jak na kaflach z pracowni (więcej powietrza nad nią niż pod nią) */
    gora = Math.round(clamp(fy + fh / 2 - bh * 0.53, 0, H - bh));
  const raw = { width: W, height: H, channels: 3 as const };
  const ew = Math.min(W - lewo, Math.round(bw)),
    eh = Math.min(H - gora, Math.round(bh));
  /* gdzie w kadrze stoi oprawka (ułamki): tej okolicy wygaszanie brzegów nie dotyka */
  const oprawkaWKadrze: Ramka = { x: (fx - lewo) / ew, y: (fy - gora) / eh, w: fw / ew, h: fh / eh };
  const kadr = await S(p.raw, { raw })
    .extract({ left: lewo, top: gora, width: ew, height: eh })
    .resize({ width: 1600, height: 1200, fit: "cover", kernel: "lanczos3" })
    .normalise({ lower: 1, upper: 99.6 })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const kraw = { width: kadr.info.width, height: kadr.info.height, channels: 3 as const };
  const st = await S(kadr.data, { raw: kraw }).stats();
  const [mr, mg, mb] = st.channels.map((c) => Math.max(1, c.mean));
  const srednia = (mr + mg + mb) / 3;
  /* balans bieli w 60% (kolorowa oprawka na jasnym tle nie może wyblaknąć), jasność do ok. 132 jak na kaflach.
     Jasność krzywą gamma, nie mnożeniem: cienie się otwierają, a światła nie przepalają. */
  const wb = [mr, mg, mb].map((m) => clamp(1 + 0.6 * (srednia / m - 1), 0.88, 1.14));
  const luma = clamp(0.299 * mr * wb[0] + 0.587 * mg * wb[1] + 0.114 * mb * wb[2], 20, 235);
  const gamma = clamp(Math.log(132 / 255) / Math.log(luma / 255), 0.62, 1.25);
  const lut = wb.map((f) => Uint8Array.from({ length: 256 }, (_, v) => Math.round(255 * Math.pow(Math.min(1, (v * f) / 255), gamma))));
  const px = kadr.data;
  for (let i = 0; i + 2 < px.length; i += 3) {
    px[i] = lut[0][px[i]];
    px[i + 1] = lut[1][px[i + 1]];
    px[i + 2] = lut[2][px[i + 2]];
  }
  const tlo = tloJakNaKaflach(px, kraw.width, kraw.height, oprawkaWKadrze);
  /* lekkie odszumienie (szum matrycy telefonu waży w webp więcej niż sama oprawka), potem wyostrzenie */
  const gotowy = await S(px, { raw: kraw }).median(3).modulate({ saturation: 0.96 }).sharpen({ sigma: 0.6 }).raw().toBuffer();
  const z = (szer: number, wys: number) => S(gotowy, { raw: kraw }).resize({ width: szer, height: wys, kernel: "lanczos3" });
  const [w1600, w1080, w540, karta] = await Promise.all([
    z(1600, 1200).webp({ quality: 82, effort: 4 }).toBuffer(),
    z(1080, 810).webp({ quality: 80, effort: 4 }).toBuffer(),
    z(540, 405).webp({ quality: 78, effort: 4 }).toBuffer(),
    z(1280, 960).jpeg({ quality: 84, mozjpeg: true }).toBuffer(),
  ]);
  const hasz = createHash("sha256").update(w1080).digest("hex").slice(0, 12);
  return {
    pliki: [
      { przyrostek: "", dane: w1080 },
      { przyrostek: "-540", dane: w540 },
      { przyrostek: "-1600", dane: w1600 },
    ],
    karta,
    hasz,
    tlo,
  };
}

/* ---------- tło jak na kaflach z pracowni ---------- */
const gladko = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Jasność tła kafla w punkcie (ułamki kadru): ciemniej u góry, jaśniej u dołu, lekko przygaszone rogi (jak w pracowni). */
function jasnoscKafla(u: number, v: number): number {
  const pion = 110 + 36 * gladko(0.1, 1, v);
  const dx = u - 0.5,
    dy = v - 0.55;
  return pion * (1 - 0.08 * Math.min(1, (dx * dx + dy * dy) / 0.5));
}
/** stały (powtarzalny) drobny szum ok. ±2 jak faktura betonu na kaflach: płaskie tło wyglądałoby sztucznie */
function szum(x: number, y: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (((h & 0xffff) + ((h >>> 16) & 0xffff)) / 65535 - 1) * 2.2;
}
/* odcień tła kafli: neutralna szarość, odrobinę cieplejsza (niebieski o 2 niżej) */
const ODCIEN = [0.5, 0.5, -1.5];

/** Rozwiązanie układu n x n (eliminacja Gaussa z wyborem elementu): współczynniki gładkiego modelu tła. */
function rozwiaz(a: number[][], b: number[]): number[] {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let m = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(a[r][i]) > Math.abs(a[m][i])) m = r;
    [a[i], a[m]] = [a[m], a[i]];
    [b[i], b[m]] = [b[m], b[i]];
    const d = a[i][i] || 1e-9;
    for (let r = i + 1; r < n; r++) {
      const f = a[r][i] / d;
      for (let c = i; c < n; c++) a[r][c] -= f * a[i][c];
      b[r] -= f * b[i];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let c = i + 1; c < n; c++) s -= a[i][c] * x[c];
    x[i] = s / (a[i][i] || 1e-9);
  }
  return x;
}
const cechy = (u: number, v: number) => [1, u, v, u * u, u * v, v * v];

/**
 * Sumy 3 w poziomie jednego wiersza (brzeg liczony podwójnie), do rozmycia 3 x 3 w locie: wykrywanie oprawki patrzy na
 * obraz rozmyty 3 x 3, więc pojedyncze piksele szumu z telefonu (zwłaszcza w ciemniejszym rogu) nie udają oprawki i w
 * podmienionym tle nie zostają ciemne kropki. Druty mają na 1600 px kilka pikseli i więcej. Trzy wiersze w obiegu
 * zamiast kopii całego obrazu: mniej pamięci i szybciej (kadr 1600 x 1200 to 5,8 mln bajtów na kanały).
 */
function sumyWiersza(px: Buffer, W: number, y: number, o: Uint16Array) {
  const w0 = y * W * 3;
  for (let x = 0; x < W; x++) {
    const a = w0 + (x > 0 ? x - 1 : x) * 3,
      b = w0 + x * 3,
      c = w0 + (x < W - 1 ? x + 1 : x) * 3,
      j = x * 3;
    o[j] = px[a] + px[b] + px[c];
    o[j + 1] = px[a + 1] + px[b + 1] + px[c + 1];
    o[j + 2] = px[a + 2] + px[b + 2] + px[c + 2];
  }
}

/**
 * Miękka maska oprawki (0-255) w miejscu: maksimum 3 x 3 (zapas o piksel), potem dwa rozmycia pudełkowe 3 x 3 złożone w
 * jeden filtr 1-2-3-2-1 na oś (to samo co dwa przebiegi pudełka, brzeg powielony). Bajty zamiast liczb zmiennoprzecinkowych
 * i jeden bufor pomocniczy: cztery przebiegi po obrazie zamiast sześciu i ok. 4 MB pamięci zamiast ok. 50.
 */
function miekkaMaska(m: Uint8Array, w: number, h: number): void {
  const t = new Uint8Array(m.length);
  for (let y = 0; y < h; y++) {
    const r = y * w;
    for (let x = 0; x < w; x++) {
      const a = m[r + (x > 0 ? x - 1 : x)],
        b = m[r + x],
        c = m[r + (x < w - 1 ? x + 1 : x)];
      t[r + x] = a > b ? (a > c ? a : c) : b > c ? b : c;
    }
  }
  for (let y = 0; y < h; y++) {
    const g = (y > 0 ? y - 1 : y) * w,
      s = y * w,
      d = (y < h - 1 ? y + 1 : y) * w;
    for (let x = 0; x < w; x++) {
      const a = t[g + x],
        b = t[s + x],
        c = t[d + x];
      m[s + x] = a > b ? (a > c ? a : c) : b > c ? b : c;
    }
  }
  /* 1-2-3-2-1 / 9 w poziomie (m -> t) i w pionie (t -> m) */
  for (let y = 0; y < h; y++) {
    const r = y * w;
    for (let x = 0; x < w; x++) {
      const x1 = x > 0 ? x - 1 : 0,
        x2 = x > 1 ? x - 2 : 0,
        x3 = x < w - 1 ? x + 1 : w - 1,
        x4 = x < w - 2 ? x + 2 : w - 1;
      t[r + x] = ((m[r + x2] + 2 * m[r + x1] + 3 * m[r + x] + 2 * m[r + x3] + m[r + x4] + 4) / 9) | 0;
    }
  }
  for (let y = 0; y < h; y++) {
    const y2 = (y > 1 ? y - 2 : 0) * w,
      y1 = (y > 0 ? y - 1 : 0) * w,
      s = y * w,
      y3 = (y < h - 1 ? y + 1 : h - 1) * w,
      y4 = (y < h - 2 ? y + 2 : h - 1) * w;
    for (let x = 0; x < w; x++) m[s + x] = ((t[y2 + x] + 2 * t[y1 + x] + 3 * t[s + x] + 2 * t[y3 + x] + t[y4 + x] + 4) / 9) | 0;
  }
}

/**
 * Tło zdjęcia z telefonu do wyglądu kafli (w miejscu, na pikselach po wyrównaniu światła). Model tła: gładka
 * powierzchnia 2. stopnia na kanał, dopasowana do pierścienia przy brzegach (bloki 8 x 8, dwa przebiegi z odrzuceniem
 * odstających, np. kubek przy krawędzi). Rozrzut wokół modelu mówi, czy tło jest jednolite.
 */
export function tloJakNaKaflach(px: Buffer, W: number, H: number, oprawka: Ramka): RodzajTla {
  const B = 8,
    w = Math.floor(W / B),
    h = Math.floor(H / B);
  const male = new Float32Array(w * h * 3);
  for (let by = 0; by < h; by++)
    for (let bx = 0; bx < w; bx++) {
      let r = 0,
        g = 0,
        b = 0;
      for (let y = by * B; y < by * B + B; y++)
        for (let x = bx * B; x < bx * B + B; x++) {
          const i = (y * W + x) * 3;
          r += px[i];
          g += px[i + 1];
          b += px[i + 2];
        }
      const j = (by * w + bx) * 3;
      male[j] = r / (B * B);
      male[j + 1] = g / (B * B);
      male[j + 2] = b / (B * B);
    }
  const pas = Math.max(2, Math.round(h * 0.07));
  const pierscien: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < pas || y < pas || w - 1 - x < pas || h - 1 - y < pas) pierscien.push(y * w + x);
  const uv = (i: number) => [((i % w) + 0.5) / w, (Math.floor(i / w) + 0.5) / h].map((t) => t * 2 - 1);
  const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
  let wsp: number[][] = [];
  let uzyte = pierscien;
  let sigma = 0,
    sigmaKol = 0,
    odstaje = 0;
  for (let przebieg = 0; przebieg < 2; przebieg++) {
    wsp = [0, 1, 2].map((c) => {
      const a = Array.from({ length: 6 }, () => new Array<number>(6).fill(0)),
        b = new Array<number>(6).fill(0);
      for (const i of uzyte) {
        const [u, v] = uv(i);
        const f = cechy(u, v);
        for (let r = 0; r < 6; r++) {
          b[r] += f[r] * male[i * 3 + c];
          for (let k = 0; k < 6; k++) a[r][k] += f[r] * f[k];
        }
      }
      for (let r = 0; r < 6; r++) a[r][r] += 1e-3;
      return rozwiaz(a, b);
    });
    const model = (i: number, c: number) => {
      const [u, v] = uv(i);
      const f = cechy(u, v);
      return f.reduce((s, x, k) => s + x * wsp[c][k], 0);
    };
    const reszty = pierscien.map((i) => {
      const d = [0, 1, 2].map((c) => male[i * 3 + c] - model(i, c));
      const dl = luma(d[0], d[1], d[2]);
      return { i, dl, dk: Math.max(Math.abs(d[0] - dl), Math.abs(d[1] - dl), Math.abs(d[2] - dl)) };
    });
    sigma = 1.4826 * mediana(reszty.map((r) => Math.abs(r.dl)));
    sigmaKol = 1.4826 * mediana(reszty.map((r) => r.dk));
    const prog = Math.max(4 * sigma, 8);
    odstaje = reszty.filter((r) => Math.abs(r.dl) > prog || r.dk > Math.max(4 * sigmaKol, 8)).length / reszty.length;
    uzyte = reszty.filter((r) => Math.abs(r.dl) <= prog && r.dk <= Math.max(4 * sigmaKol, 8)).map((r) => r.i);
    if (uzyte.length < 30) break;
  }
  const tloSrodek = [0, 1, 2].map((c) => wsp[c][0]);
  const jednolite = sigma <= 5 && sigmaKol <= 4 && odstaje <= 0.3 && luma(tloSrodek[0], tloSrodek[1], tloSrodek[2]) >= 80;
  const u0 = (x: number) => ((x + 0.5) / W) * 2 - 1,
    v0 = (y: number) => ((y + 0.5) / H) * 2 - 1;

  if (!jednolite) {
    /* wygaszenie brzegów: pas ~8% wysokości (po bokach ~6% szerokości) miękko przechodzi w tło kafla; okolica oprawki
       (prostokąt z 3% zapasu, miękko) zostaje bez zmian */
    const ox0 = (oprawka.x - 0.03) * W,
      ox1 = (oprawka.x + oprawka.w + 0.03) * W,
      oy0 = (oprawka.y - 0.03) * H,
      oy1 = (oprawka.y + oprawka.h + 0.03) * H;
    const Dg = 0.08 * H,
      Db = 0.06 * W,
      ochrona = 0.04 * W;
    /* w środkowych wierszach zmienia się tylko pas przy lewym i prawym brzegu: środek wiersza pomijamy w całości */
    const pasB = Math.ceil(Db) + 1;
    for (let y = 0; y < H; y++) {
      const dy = Math.min(y, H - 1 - y) / Dg;
      const zaY = Math.max(oy0 - y, y - oy1, 0);
      const tylkoBoki = dy >= 1 && W - pasB > pasB;
      for (let x = 0; x < W; x++) {
        if (tylkoBoki && x === pasB) x = W - pasB;
        const dx = Math.min(x, W - 1 - x) / Db;
        const brzeg = gladko(0, 1, Math.min(dx, dy));
        if (brzeg >= 1) continue;
        const zaX = Math.max(ox0 - x, x - ox1, 0);
        const a = Math.max(brzeg, 1 - gladko(0, ochrona, Math.hypot(zaX, zaY)));
        if (a >= 1) continue;
        const i = (y * W + x) * 3;
        const L = jasnoscKafla(x / W, y / H) + szum(x, y);
        for (let c = 0; c < 3; c++) px[i + c] = clamp(Math.round(a * px[i + c] + (1 - a) * (L + ODCIEN[c])), 0, 255);
      }
    }
    return "wygaszone";
  }

  /*
   * jednolite: każdy piksel przenosimy mnożnikowo z modelu tła na tło kafla (piksel / tło * kafel), więc cień zostaje
   * cieniem, a szary drut czy krawędź cienia zachowują kontrast z tłem. Chronimy (maska na pełnej rozdzielczości, z
   * minimalnym zapasem, bez poświaty) tylko to, czemu mnożnik zmieniłby kolor: barwne, bardzo ciemne i jaśniejsze od tła.
   */
  const N = W * H;
  /* model tła w wierszu: a + b*u + c*u^2 na kanał (szybko, bez tablic na piksel) */
  const wiersz = new Float64Array(9);
  const doWiersza = (y: number) => {
    const v = v0(y);
    for (let c = 0; c < 3; c++) {
      const q = wsp[c];
      wiersz[c * 3] = q[0] + q[2] * v + q[5] * v * v;
      wiersz[c * 3 + 1] = q[1] + q[4] * v;
      wiersz[c * 3 + 2] = q[3];
    }
  };
  /*
   * Pętle po pikselach trzymają wszystko w zmiennych lokalnych (model tła t0-t2, jasność względem tła s, odchyłka dk);
   * wspólne zmienne zmieniane przez funkcje pomocnicze były w V8 kilka razy wolniejsze. Szum progu barwy liczymy w pasie
   * przy brzegach (zależy od telefonu), co trzeci piksel.
   */
  const proba: number[] = [];
  const pasP = Math.round(H * 0.07);
  for (let y = 0; y < H; y += 3) {
    doWiersza(y);
    for (let x = 0; x < W; x += 3) {
      if (x >= pasP && y >= pasP && W - 1 - x >= pasP && H - 1 - y >= pasP) continue;
      const u = u0(x);
      const t0 = Math.max(1, wiersz[0] + wiersz[1] * u + wiersz[2] * u * u),
        t1 = Math.max(1, wiersz[3] + wiersz[4] * u + wiersz[5] * u * u),
        t2 = Math.max(1, wiersz[6] + wiersz[7] * u + wiersz[8] * u * u);
      /* rozmycie 3 x 3 tego jednego piksela (brzeg powielony, jak w pętli maski) */
      let r = 0,
        g = 0,
        b = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = Math.min(H - 1, Math.max(0, y + dy)) * W;
        for (let dx = -1; dx <= 1; dx++) {
          const i = (yy + Math.min(W - 1, Math.max(0, x + dx))) * 3;
          r += px[i];
          g += px[i + 1];
          b += px[i + 2];
        }
      }
      r = ((r + 4) / 9) | 0;
      g = ((g + 4) / 9) | 0;
      b = ((b + 4) / 9) | 0;
      const Lb = 0.299 * t0 + 0.587 * t1 + 0.114 * t2;
      proba.push(odchylkaBarwy(r, g, b, (0.299 * r + 0.587 * g + 0.114 * b) / Lb, t0, t1, t2, Lb));
    }
  }
  const tK = Math.max(8, 2.5 * percentyl(proba, 0.75) + 4);
  /* maska oprawki (0-255): wykrywanie na obrazie rozmytym 3 x 3 w locie (trzy wiersze sum w obiegu) */
  const maska = new Uint8Array(N);
  let hG = new Uint16Array(W * 3),
    hS = new Uint16Array(W * 3),
    hD = new Uint16Array(W * 3);
  sumyWiersza(px, W, 0, hS);
  hG.set(hS);
  sumyWiersza(px, W, H > 1 ? 1 : 0, hD);
  for (let y = 0; y < H; y++) {
    if (y > 0) {
      const t = hG;
      hG = hS;
      hS = hD;
      hD = t;
      sumyWiersza(px, W, y < H - 1 ? y + 1 : y, hD);
    }
    doWiersza(y);
    const rw = y * W;
    for (let x = 0; x < W; x++) {
      const u = u0(x);
      const t0 = Math.max(1, wiersz[0] + wiersz[1] * u + wiersz[2] * u * u),
        t1 = Math.max(1, wiersz[3] + wiersz[4] * u + wiersz[5] * u * u),
        t2 = Math.max(1, wiersz[6] + wiersz[7] * u + wiersz[8] * u * u);
      const j = x * 3;
      const r = ((hG[j] + hS[j] + hD[j] + 4) / 9) | 0,
        g = ((hG[j + 1] + hS[j + 1] + hD[j + 1] + 4) / 9) | 0,
        b = ((hG[j + 2] + hS[j + 2] + hD[j + 2] + 4) / 9) | 0;
      const Lb = 0.299 * t0 + 0.587 * t1 + 0.114 * t2;
      const s = (0.299 * r + 0.587 * g + 0.114 * b) / Lb;
      const dk = odchylkaBarwy(r, g, b, s, t0, t1, t2, Lb);
      /* barwne; prawie czarne (cień rzadko schodzi poniżej 0,35 jasności tła); wyraźnie jaśniejsze od tła (połysk;
         słabszy nadmiar przenosi się sam jako jaśniejszy od nowego tła) */
      const v = Math.max(gladko(tK, tK + 22, dk), gladko(0.62, 0.8, 1 - s), gladko(0.15, 0.3, s - 1));
      maska[rw + x] = (v * 255 + 0.5) | 0;
    }
  }
  miekkaMaska(maska, W, H);
  /* ułamek jasności tła w potędze 0,65 z tablicy: cień zostaje cieniem, łagodniej (jak miękkie światło w pracowni) */
  const POTEGA = Float32Array.from({ length: 1025 }, (_, i) => Math.pow(Math.max(i / 1024, 0.02), 0.65));
  /* jasność tła kafla (jasnoscKafla) rozpisana na wiersz i kolumnę */
  const dx2 = new Float32Array(W);
  for (let x = 0; x < W; x++) dx2[x] = (x / W - 0.5) ** 2;
  const o0 = ODCIEN[0],
    o1 = ODCIEN[1],
    o2 = ODCIEN[2];
  for (let y = 0; y < H; y++) {
    doWiersza(y);
    const v = y / H;
    const pion = 110 + 36 * gladko(0.1, 1, v),
      dy2 = (v - 0.55) ** 2;
    const rw = y * W;
    for (let x = 0; x < W; x++) {
      const k = rw + x;
      const a = Math.min(1, maska[k] * (1.15 / 255));
      if (a >= 1) continue;
      const u = u0(x);
      const t0 = Math.max(1, wiersz[0] + wiersz[1] * u + wiersz[2] * u * u),
        t1 = Math.max(1, wiersz[3] + wiersz[4] * u + wiersz[5] * u * u),
        t2 = Math.max(1, wiersz[6] + wiersz[7] * u + wiersz[8] * u * u);
      const i = k * 3;
      const p0 = px[i],
        p1 = px[i + 1],
        p2 = px[i + 2];
      const Lb = 0.299 * t0 + 0.587 * t1 + 0.114 * t2;
      const s = (0.299 * p0 + 0.587 * p1 + 0.114 * p2) / Lb;
      const L = pion * (1 - 0.08 * Math.min(1, (dx2[x] + dy2) / 0.5)) + szum(x, y);
      /* jasność względem tła (neutralnie: barwa tła w cieniu nie przechodzi), jaśniejsze od tła o 60% różnicy;
         drobna reszta barwy (to, czego nie tłumaczy samo przyciemnienie) zostaje w 1/3, w skali nowego tła */
      const r2 = s < 1 ? POTEGA[(s * 1024) | 0] : 1 + Math.min(s - 1, 0.5) * 0.6;
      const skala = (L / Lb) * 0.35,
        z = 1 - a;
      px[i] = clamp(Math.round(a * p0 + z * ((L + o0) * r2 + (p0 - s * t0) * skala)), 0, 255);
      px[i + 1] = clamp(Math.round(a * p1 + z * ((L + o1) * r2 + (p1 - s * t1) * skala)), 0, 255);
      px[i + 2] = clamp(Math.round(a * p2 + z * ((L + o2) * r2 + (p2 - s * t2) * skala)), 0, 255);
    }
  }
  return "zastapione";
}

/**
 * Odchyłka barwy piksela (r, g, b) od "przyciemnionego tła" (s razy model tła t0-t2): największa różnica kanału.
 * Odchyłka w stronę barwy samego tła (cień na niebieskim materiale wychodzi bardziej niebieski) to wciąż tło.
 */
function odchylkaBarwy(r: number, g: number, b: number, s: number, t0: number, t1: number, t2: number, Lb: number): number {
  const d0 = r - s * t0,
    d1 = g - s * t1,
    d2 = b - s * t2;
  let dk = Math.max(Math.abs(d0), Math.abs(d1), Math.abs(d2));
  if (dk > 6) {
    const b0 = t0 - Lb,
      b1 = t1 - Lb,
      b2 = t2 - Lb;
    const nb2 = b0 * b0 + b1 * b1 + b2 * b2;
    const il = d0 * b0 + d1 * b1 + d2 * b2;
    if (nb2 > 25 && il > 0) dk *= 1 - (0.9 * il * il) / (nb2 * (d0 * d0 + d1 * d1 + d2 * d2));
  }
  return dk;
}

/** JPEG do karty z gotowego zdjęcia webp (karta istniejącej oprawki). */
export async function jpegKarty(webp: Uint8Array): Promise<Buffer> {
  const S = await wezSharp();
  return S(webp).resize({ width: 1280, height: 960, fit: "cover" }).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
}
