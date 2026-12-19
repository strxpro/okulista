import { obrazWTle } from "@/lib/obraz-w-tle";
import { clamp } from "@/lib/ruch";
import type { Manifest } from "./schematy";

/*
 * KINO: silnik klatek wyrenderowanych w Blenderze (port Kino z rozpiski, kino.js).
 *
 * Sekwencja = manifest JSON { kadr: [szer, wys], klatki: [[plik, x, y, w, h] | null, ...], info: {...} } + pliki WebP.
 * Klatki są przycięte do treści; x, y, w, h mówią, gdzie leżą w pełnym kadrze.
 *
 * Pamięć: skompresowane pliki (kilka MB) trzymamy w całości, a zdekodowane bitmapy tylko w budżecie urządzenia.
 * Gdy cała sekwencja w docelowej skali mieści się w budżecie, dekodujemy wszystko (tablica, przewijanie
 * w obie strony). Gdy nie, dekodujemy okno wokół głowicy (preloader i tablica grają po kolei), a klatki daleko za
 * głowicą zwalniamy. Bitmapy dekodują się w osobnym wątku (Worker z createImageBitmap) i od razu w skali ekranu, więc
 * na telefonie zajmują ułamek pamięci. Na słabych urządzeniach można dekodować co druga klatka (krok).
 *
 *   const { sekwencja, oddaj } = uzyjSekwencji("tablica2");
 *   const s = await sekwencja; s.ustaw({ skala: 0.8, udzial: 0.2 }); await s.gotowe(0, 20);
 *   rysujKlatke(plotno(canvas, w, h), s, 12, okladka(...s.kadr, w, h));
 *   oddaj();   // przy odmontowaniu (bitmapy zwalniane, pobieranie przerwane)
 */
export const KATALOG = "/kino/";

/* schemat manifestu (zod) w ./schematy, ładowany przez import() razem z pierwszym manifestem */
export type { Manifest };

type Obraz = ImageBitmap | HTMLImageElement;
type Klatka = {
  plik: string;
  x: number;
  y: number;
  w: number;
  h: number;
  dane: Blob | null;
  obraz: Obraz | null;
  /** wersja skali, w której zdekodowano obraz */
  wersja: number;
  bajty: number;
  dekoduje: boolean;
  blad: boolean;
  uzyta: number;
};
export type KlatkaDoRysowania = { obraz: Obraz; x: number; y: number; w: number; h: number };

const czekaj = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

/** Budżet na zdekodowane klatki w bajtach, zależnie od pamięci urządzenia. */
export function budzetPamieci(): number {
  if (typeof window === "undefined") return 0;
  const dm = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const dotyk = matchMedia("(pointer: coarse)").matches;
  if (dm != null) return dm <= 2 ? 40e6 : dm <= 4 ? 96e6 : dotyk ? 170e6 : 340e6;
  return dotyk ? 120e6 : 340e6;
}

/** Słabe urządzenie: mniejsza skala dekodowania i rzadsze klatki tam, gdzie nie widać różnicy. */
export function maloPamieci(): boolean {
  if (typeof window === "undefined") return false;
  const dm = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return dm != null ? dm <= 4 : matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 420;
}

/** Gęstość pikseli płótna: najwyżej 2 (jak w rozpisce), na słabym urządzeniu najwyżej 1,5. */
export function gestosc(): number {
  const d = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  return Math.min(d, maloPamieci() ? 1.5 : 2);
}

async function pobierzRaz(url: string, signal: AbortSignal): Promise<Response> {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`Brak ${url} (${r.status})`);
  return r;
}

/** Trzy próby z przerwą: chwilowy brak sieci nie psuje całej sekwencji. */
async function pobierz(url: string, signal: AbortSignal): Promise<Response> {
  for (let p = 0; ; p++) {
    try {
      return await pobierzRaz(url, signal);
    } catch (e) {
      if (signal.aborted || p >= 2) throw e;
      await czekaj(300 * (p + 1));
    }
  }
}

async function dekoduj(dane: Blob, w: number, h: number, s: number): Promise<Obraz> {
  const rw = Math.max(1, Math.round(w * s)),
    rh = Math.max(1, Math.round(h * s));
  if (typeof createImageBitmap === "function") {
    const opcje: ImageBitmapOptions | undefined = s < 0.98 ? { resizeWidth: rw, resizeHeight: rh, resizeQuality: "high" } : undefined;
    const b = await obrazWTle(dane, opcje);
    if (b) return b;
    try {
      return await createImageBitmap(dane, opcje);
    } catch {
      /* przeglądarka bez opcji zmiany rozmiaru: niżej zwykły obraz */
    }
  }
  const url = URL.createObjectURL(dane);
  try {
    const im = new Image();
    im.decoding = "async";
    im.src = url;
    await im.decode();
    return im;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const zamknij = (o: Obraz | null) => {
  if (o && "close" in o) o.close();
};

export class Sekwencja {
  readonly nazwa: string;
  readonly kadr: readonly [number, number];
  readonly info: Readonly<Record<string, unknown>>;
  readonly n: number;
  /** wszystkie pliki pobrane (albo ostatecznie nieudane) */
  readonly pobrane: Promise<void>;
  /** ułamek pobranych plików 0..1 */
  postep = 0;

  private k: (Klatka | null)[];
  private skala = 1;
  private wersja = 0;
  private krok = 1;
  private budzet = 0;
  private uzyte = 0;
  private srodek = 0;
  private okno: [number, number] = [0, 7];
  private wszystko = false;
  private wToku = 0;
  private zamknieta = false;
  private spi = false;
  private czekajacy = new Set<() => boolean>();

  /** co: pobieraj co n-tą klatkę (słaby telefon), pominięte zastępuje najbliższa */
  constructor(nazwa: string, m: Manifest, signal: AbortSignal, co = 1) {
    this.nazwa = nazwa;
    this.kadr = m.kadr;
    this.info = m.info;
    this.n = m.klatki.length;
    this.k = m.klatki.map((q, i) =>
      q ? { plik: q[0], x: q[1], y: q[2], w: q[3], h: q[4], dane: null, obraz: null, wersja: -1, bajty: 0, dekoduje: false, blad: i % co !== 0, uzyta: 0 } : null,
    );
    this.budzet = budzetPamieci() * 0.3;
    this.pobrane = this.pobierzWszystko(signal);
  }

  /** najwyżej 6 pobrań naraz, w kolejności klatek; każda klatka od razu trafia do dekodowania */
  private async pobierzWszystko(signal: AbortSignal) {
    const lista = this.k.map((f, i) => (f && !f.blad ? i : -1)).filter((i) => i >= 0);
    let nast = 0,
      gotowe = 0;
    const watek = async () => {
      while (nast < lista.length && !signal.aborted) {
        const f = this.k[lista[nast++]];
        if (!f) continue;
        try {
          f.dane = await (await pobierz(KATALOG + f.plik, signal)).blob();
        } catch {
          f.blad = true;
        }
        gotowe++;
        this.postep = gotowe / lista.length;
        this.pompa();
      }
    };
    await Promise.all(Array.from({ length: 6 }, watek));
    if (signal.aborted) throw new Error("Przerwane");
    this.powiadom();
  }

  /**
   * skala: rozdzielczość dekodowania względem kadru (0.2..1); udzial: część budżetu pamięci urządzenia;
   * krok: dekoduj co n-tą klatkę (słabe urządzenia, obrót okularów).
   */
  ustaw(o: { skala?: number; udzial?: number; krok?: number }) {
    if (o.udzial != null) this.budzet = budzetPamieci() * o.udzial;
    if (o.krok != null) this.krok = Math.max(1, Math.round(o.krok));
    if (o.skala != null) {
      const s = clamp(o.skala, 0.2, 1);
      if (Math.abs(s - this.skala) / this.skala > 0.18) {
        this.skala = s;
        this.wersja++;
      } else if (this.wersja === 0 && this.skala !== s) this.skala = s;
    }
    let calosc = 0;
    this.k.forEach((f, i) => {
      if (f && i % this.krok === 0) calosc += f.w * f.h * this.skala * this.skala * 4;
    });
    this.wszystko = calosc <= this.budzet;
    this.pompa();
  }

  /** Głowica w klatce i: dekoduj okno [i - wstecz, i + naprzod], resztę zwalniaj w miarę potrzeby. */
  przygotuj(i: number, naprzod = 24, wstecz = 3) {
    this.srodek = clamp(Math.round(i), 0, this.n - 1);
    this.okno = [this.srodek - wstecz, this.srodek + naprzod];
    this.pompa();
  }

  /** Czeka, aż klatki od..od+ile-1 będą zdekodowane (albo nie da się ich wczytać). */
  gotowe(od = 0, ile = this.n): Promise<void> {
    const sprawdz = () => {
      for (let i = Math.max(0, od); i < Math.min(this.n, od + ile); i++) {
        if (i % this.krok) continue;
        const f = this.k[i];
        if (f && !f.blad && !(f.obraz && f.wersja === this.wersja)) return false;
      }
      return true;
    };
    if (sprawdz()) return Promise.resolve();
    return new Promise((ok) => {
      const fn = () => {
        if (!sprawdz() && !this.zamknieta) return false;
        ok();
        return true;
      };
      this.czekajacy.add(fn);
    });
  }

  /** Klatka do narysowania: dokładnie i, a gdy jeszcze się dekoduje, najbliższa gotowa (najpierw wcześniejsze). */
  klatka(i: number): KlatkaDoRysowania | null {
    const j = clamp(Math.round(i), 0, this.n - 1);
    if (!this.k[j]) return null; /* pusta klatka z manifestu: nic nie rysujemy */
    const teraz = performance.now();
    for (let d = 0; d < 16; d++) {
      for (const q of d ? [j - d, j + d] : [j]) {
        const f = q >= 0 && q < this.n ? this.k[q] : null;
        if (f?.obraz) {
          f.uzyta = teraz;
          return f.obraz ? { obraz: f.obraz, x: f.x, y: f.y, w: f.w, h: f.h } : null;
        }
      }
    }
    return null;
  }

  /** Prostokąt w kadrze, który okulary zajmują w którejkolwiek klatce: [x0, y0, x1, y1]. */
  granice(): [number, number, number, number] {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const f of this.k) {
      if (!f) continue;
      x0 = Math.min(x0, f.x);
      y0 = Math.min(y0, f.y);
      x1 = Math.max(x1, f.x + f.w);
      y1 = Math.max(y1, f.y + f.h);
    }
    return Number.isFinite(x0) ? [x0, y0, x1, y1] : [0, 0, this.kadr[0], this.kadr[1]];
  }

  /** Czy klatka i jest gotowa w bieżącej skali. */
  jest(i: number): boolean {
    const f = this.k[clamp(Math.round(i), 0, this.n - 1)];
    return !f || !!(f.obraz && f.wersja === this.wersja) || f.blad;
  }

  private wOknie(i: number) {
    return this.wszystko || (i >= this.okno[0] && i <= this.okno[1]);
  }

  private nastepna(): number {
    let naj = -1,
      d = Infinity;
    const a = this.wszystko ? 0 : Math.max(0, this.okno[0]),
      b = this.wszystko ? this.n - 1 : Math.min(this.n - 1, this.okno[1]);
    for (let i = a; i <= b; i++) {
      if (i % this.krok) continue;
      const f = this.k[i];
      if (!f || !f.dane || f.dekoduje || f.blad || (f.obraz && f.wersja === this.wersja)) continue;
      const dd = Math.abs(i - this.srodek) + (i < this.srodek ? 0.5 : 0);
      if (dd < d) {
        d = dd;
        naj = i;
      }
    }
    return naj;
  }

  private pompa() {
    if (this.zamknieta || this.spi) return;
    while (this.wToku < 3) {
      const i = this.nastepna();
      if (i < 0) break;
      const f = this.k[i];
      if (!f || !f.dane) break;
      f.dekoduje = true;
      this.wToku++;
      const wersja = this.wersja,
        s = this.skala;
      dekoduj(f.dane, f.w, f.h, s)
        .then((o) => {
          if (this.zamknieta || this.spi) return zamknij(o);
          zamknij(f.obraz);
          this.uzyte -= f.bajty;
          f.obraz = o;
          f.wersja = wersja;
          f.bajty = Math.round(f.w * s) * Math.round(f.h * s) * 4;
          f.uzyta = performance.now();
          this.uzyte += f.bajty;
          this.przytnij();
        })
        .catch(() => {
          f.blad = true;
        })
        .finally(() => {
          f.dekoduje = false;
          this.wToku--;
          this.powiadom();
          this.pompa();
        });
    }
  }

  /** ponad budżet: zwolnij klatki najdalej od głowicy, poza oknem; głowica i jej sąsiedzi zostają zawsze */
  private przytnij() {
    if (this.uzyte <= this.budzet) return;
    const kandydaci: number[] = [];
    this.k.forEach((f, i) => {
      if (f?.obraz && Math.abs(i - this.srodek) > 2) kandydaci.push(i);
    });
    kandydaci.sort((a, b) => {
      const wa = this.wOknie(a) ? 1 : 0,
        wb = this.wOknie(b) ? 1 : 0;
      return wa - wb || Math.abs(b - this.srodek) - Math.abs(a - this.srodek);
    });
    for (const i of kandydaci) {
      if (this.uzyte <= this.budzet * 0.9) break;
      const f = this.k[i];
      if (!f?.obraz) continue;
      zamknij(f.obraz);
      f.obraz = null;
      f.wersja = -1;
      this.uzyte -= f.bajty;
      f.bajty = 0;
    }
  }

  private powiadom() {
    for (const fn of [...this.czekajacy]) if (fn()) this.czekajacy.delete(fn);
  }

  /** Zwalnia zdekodowane bitmapy, pliki zostają (telefon, scena daleko od ekranu). obudz() dekoduje klatki od nowa. */
  uspij() {
    this.spi = true;
    for (const f of this.k) {
      if (!f?.obraz) continue;
      zamknij(f.obraz);
      f.obraz = null;
      f.wersja = -1;
      f.bajty = 0;
    }
    this.uzyte = 0;
  }
  obudz() {
    if (!this.spi) return;
    this.spi = false;
    this.pompa();
  }

  /** Zwalnia wszystkie bitmapy i pliki. Sekwencja nie nadaje się potem do użycia. */
  zwolnij() {
    this.zamknieta = true;
    for (const f of this.k) {
      if (!f) continue;
      zamknij(f.obraz);
      f.obraz = null;
      f.dane = null;
    }
    this.uzyte = 0;
    this.powiadom();
  }
}

/* ---------- wspólna pamięć sekwencji z licznikiem użyć ---------- */
type Wpisane = { sekwencja: Promise<Sekwencja>; ref: number; ctrl: AbortController; zegar: ReturnType<typeof setTimeout> | null };
const pamiec = new Map<string, Wpisane>();

async function utworz(nazwa: string, co: number, ctrl: AbortController): Promise<Sekwencja> {
  const [r, { ManifestS }] = await Promise.all([pobierz(`${KATALOG}${nazwa}.json`, ctrl.signal), import("./schematy")]);
  const m = ManifestS.parse(await r.json());
  const s = new Sekwencja(nazwa, m, ctrl.signal, co);
  s.pobrane.catch(() => {});
  return s;
}

/**
 * Sekwencja do użycia przez komponent. Ta sama nazwa = ta sama sekwencja (np. dwie sceny z tą samą tablicą).
 * oddaj() przy odmontowaniu; gdy nikt już nie używa, po chwili (StrictMode, szybki powrót) pamięć jest zwalniana.
 */
export function uzyjSekwencji(plik: string, co = 1): { sekwencja: Promise<Sekwencja>; oddaj: () => void } {
  const nazwa = `${plik}/${co}`;
  let w = pamiec.get(nazwa);
  if (!w) {
    const ctrl = new AbortController();
    const nowy: Wpisane = { sekwencja: utworz(plik, co, ctrl), ref: 0, ctrl, zegar: null };
    nowy.sekwencja.catch(() => {
      if (pamiec.get(nazwa) === nowy) pamiec.delete(nazwa);
    });
    pamiec.set(nazwa, nowy);
    w = nowy;
  }
  const wpis = w;
  wpis.ref++;
  if (wpis.zegar) {
    clearTimeout(wpis.zegar);
    wpis.zegar = null;
  }
  let oddane = false;
  return {
    sekwencja: wpis.sekwencja,
    oddaj: () => {
      if (oddane) return;
      oddane = true;
      wpis.ref--;
      if (wpis.ref > 0) return;
      wpis.zegar = setTimeout(() => {
        if (wpis.ref > 0 || pamiec.get(nazwa) !== wpis) return;
        pamiec.delete(nazwa);
        wpis.ctrl.abort();
        wpis.sekwencja.then((s) => s.zwolnij(), () => {});
      }, 2500);
    },
  };
}

/** Czy sekwencja jest na serwerze (mały manifest, bez pobierania klatek). */
export async function jestSekwencja(nazwa: string): Promise<boolean> {
  try {
    const r = await fetch(`${KATALOG}${nazwa}.json`, { method: "HEAD" });
    return r.ok;
  } catch {
    return false;
  }
}

/* ---------- rysowanie ---------- */
export type Okladka = { s: number; ox: number; oy: number };

/** Kadr kw x kh w oknie vw x vh: cover (wypełnia) albo contain (mieści się). */
export function okladka(kw: number, kh: number, vw: number, vh: number, fit: "cover" | "contain" = "cover"): Okladka {
  const s = (fit === "contain" ? Math.min : Math.max)(vw / kw, vh / kh);
  return { s, ox: (vw - kw * s) / 2, oy: (vh - kh * s) / 2 };
}

/** Płótno w rozmiarze CSS w x h z gęstością pikseli; czyści i zwraca kontekst w jednostkach CSS. */
export function plotno(cv: HTMLCanvasElement, w: number, h: number, d = gestosc()): CanvasRenderingContext2D | null {
  const W = Math.max(1, Math.round(w * d)),
    H = Math.max(1, Math.round(h * d));
  if (cv.width !== W || cv.height !== H) {
    cv.width = W;
    cv.height = H;
  }
  const c = cv.getContext("2d");
  if (!c) return null;
  c.setTransform(d, 0, 0, d, 0, 0);
  c.clearRect(0, 0, w, h);
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = "high";
  return c;
}

/** Rysuje klatkę i sekwencji w układzie o (cover/contain z okladka). Zwraca false, gdy nie było czego rysować. */
export function rysujKlatke(c: CanvasRenderingContext2D, s: Sekwencja, i: number, o: Okladka): boolean {
  const f = s.klatka(i);
  if (!f) return false;
  c.drawImage(f.obraz, o.ox + f.x * o.s, o.oy + f.y * o.s, f.w * o.s, f.h * o.s);
  return true;
}

/* ---------- krzywe ---------- */
export const wyhamuj = (t: number) => 1 - (1 - t) ** 4;
/** rampa: wolno, bardzo szybko, wolno */
export const wolno = (t: number) => (t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2);
/** cubic-bezier jak w CSS, dla krzywych liczonych w JS */
export const krzywaCSS =
  (x1: number, y1: number, x2: number, y2: number) =>
  (x: number): number => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const e = 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3 - x,
        d = 3 * x1 * (1 - t) ** 2 + 6 * (x2 - x1) * t * (1 - t) + 3 * (1 - x2) * t * t;
      if (Math.abs(e) < 1e-5 || !d) break;
      t = clamp(t - e / d);
    }
    return 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
  };
export const faza = (t: number, [a, b]: readonly [number, number]) => clamp((t - a) / (b - a));
