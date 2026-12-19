/* schematy (zod/mini) w ./schematy, ładowane przez import() razem z karuzela.json, a nie w pierwszej paczce strony */
import { okno, przewiniecie } from "@/lib/klatka";
import { clamp, mix, ss } from "@/lib/ruch";
import { zmienTekst } from "@/lib/zmien-tekst";
import { katMiedzy, naWektor, obroc, obrotnica, odwroc, PROSTO, razy, rozloz, zWektora, type Q, type Wektor } from "./kwaternion";
import type { OkularyGL, ParaSceny } from "./okulary-gl";
import { KATALOG, wyhamuj } from "./silnik";
import type { WpisKaruzeli } from "./schematy";

/*
 * KARUZELA W HERO (pierwowzór: rozpiska/karuzela.js, dawny opis: rozpiska/KARUZELA.md). Czysta logika DOM, bez Reacta.
 *
 * Sześć oprawek leży wokół napisu jak na stole. Para na środku (miejsce 0) stoi przodem i lekko się kołysze, pozostałe leżą po
 * bokach w różnej głębi i też lekko żyją. Co ok. 5,6 s następna para zamienia się miejscem ze środkową: obie widać przez całą
 * drogę, jadą po łukach jedną krzywą (LOT) i mijają się w głębi, bliższa nad dalszą. Kliknięta para powiększa się i po chwili wraca.
 *
 * Położenie pary to suma: tor (miejsce albo lot) + życie (dryf, paralaksa, przewijanie) + to, co zrobił człowiek (obrót,
 * przeniesienie) + powiększenie. Każdy składnik jest ciągły razem z prędkością, więc można go przerwać w każdej chwili bez skoku.
 * Obrót idzie za palcem w każdą stronę i bez granic, także po skosie i po kole (obroc w kwaternion.ts). Po krótkim spokoju para
 * jedną drogą wraca do swojej pozy i na swoje miejsce. Przenosi się ją po dłuższym nieruchomym przytrzymaniu.
 *
 * Palec: o tym, czyj jest gest, decyduje pierwszy touchmove po 5 px. Ruch w bok i po skosie (do ok. 63° od poziomu) od razu
 * należy do pary i strona stoi (preventDefault), prosty ruch w górę i w dół zostaje przeglądarce. Po krótkim przytrzymaniu każdy
 * kierunek należy do pary. Dalej palec prowadzą same zdarzenia dotyku, więc Safari i Chrome zachowują się tak samo.
 *
 * Telefon i tablet (SCENA): wszystkie modele stoją na jednym płótnie na całe hero, rysowane razem w każdej klatce. Położenie
 * i obraz pary są zawsze z tej samej chwili, nie ma warstw ani filtrów CSS. Para w dłoni i powiększona jest nad napisami i
 * podpisem, cała; reszta pod nimi. Na komputerze każda para ma swoje płótno, a pod napisami blednie (ods).
 *
 * Pierwsze malowanie to zdjęcie w pozie postoju (lekkie "-m", pełne tylko na dużym ekranie z gęstymi pikselami), potem w tej
 * samej pozie przejmuje je model (okulary-gl.ts). Bez WebGL i przy oszczędzaniu danych zdjęcia zostają na stałe: pary zamieniają
 * się miejscami, powiększają i dają się przenosić, ale się nie obracają. Dlatego w public/kino są tylko kadry postoju (kąty z MIEJSCA).
 */

export type Oprawka = { id: string; nazwa: string; cena: number };
export type ElementyKaruzeli = {
  sekcja: HTMLElement;
  pary: HTMLElement[];
  /** uchwyty miejsc: [0] środek (z fokusem), reszta tylko dla wskaźnika */
  chwyty: HTMLElement[];
  cien: HTMLElement;
  podpis: HTMLElement;
  nazwa: HTMLElement;
  cena: HTMLElement;
  zobacz: HTMLButtonElement;
  wstecz: HTMLButtonElement;
  dalej: HTMLButtonElement;
  live: HTMLElement;
  /** miejsce na wspólne płótno 3D (telefon i tablet) */
  scena: HTMLElement;
};
export type OpcjeKaruzeli = {
  /** nazwa i cena z bazy (panel może je zmienić); null = tej oprawki nie ma w katalogu */
  oprawka: (id: string) => Oprawka | null;
  zl: (cena: number) => string;
  /** opis środkowej pary dla czytnika ekranu; obraca: jest 3D, strzałki obracają (inaczej zmieniają parę) */
  opis: (nazwa: string, cena: string, obraca: boolean) => string;
  opisZobacz: (nazwa: string, cena: string) => string;
  otworz: (id: string, zrodlo: HTMLElement) => void;
};

type Klatka = WpisKaruzeli | null;
/** stan zdjęcia: undefined = nie pobrane, 0 = brak, 1 = w drodze, bitmapa = gotowe */
type Stan = undefined | 0 | 1 | ImageBitmap;
type Zestaw = { krok: number; q: number; n: number; kl: Klatka[]; k: Stan[]; b: (Blob | null)[]; pr: number[] };
type Model = { i: number; id: string; nazwa: string; cena: number; fw: number; os: [number, number]; Z: Zestaw };
/* wszystko, co w zamianie płynie jedną krzywą */
const POLA = ["x", "y", "w", "z", "tilt", "blur", "op", "kon", "kat", "kol", "wl", "wp", "wg", "wd"] as const;
/**
 * x, y: środek; w: szerokość przodu; z: głębia 0 (daleko) .. 1 (blisko); tilt, kat: przechył na kartce i kąt postoju (°, ze
 * znakiem); kol: 1 = szerokie kołysanie środka; wl, wp, wg, wd: ile pikseli wolno odpłynąć w lewo, prawo, górę i dół
 */
type Widok = Record<(typeof POLA)[number], number>;
type Pkt = { x: number; y: number };
/** chwyt: para ma uchwyt; lupa: gdzie i jak duża staje po kliknięciu */
type Miejsce = Widok & { chwyt: boolean; lupa: Pkt & { w: number } };
/** ruch w jednym wymiarze: położenie, prędkość i cel pośredni (dla miękkiego startu) */
type Ruch = { x: number; v: number; g: number };
type Prost = { x0: number; y0: number; x1: number; y1: number };
type Lot = {
  od: Widok;
  t0: number;
  dl: number;
  /** wygięcie łuku (px) i zmiana wielkości w połowie drogi: bliższa rośnie, dalsza maleje */
  gx: number;
  gy: number;
  lift: number;
  dalej: boolean;
  /** skręt w stronę jazdy (°) */
  skret: number;
  /** ograniczony ruch: para jest już na nowym miejscu (przeniknięcie) */
  po: boolean;
};
type Para = {
  i: number;
  m: Model;
  el: HTMLElement;
  cv: HTMLCanvasElement;
  c: CanvasRenderingContext2D;
  s: number;
  /** tor w tej klatce i jego prędkość (px/s) */
  V: Widok;
  vx: number;
  vy: number;
  vw: number;
  /** reszta po poprzednim ruchu: wygasa, żeby nowy tor nie szarpnął */
  rx: Ruch;
  ry: Ruch;
  rw: Ruch;
  ruch: Lot | null;
  tryb: "spoczynek" | "drag" | "luz" | "klawisz" | "lupa" | "powrot";
  /** obrót od człowieka (w osiach ekranu, dołożony do pozy postoju) i jego prędkość (rad/s) */
  d: Q;
  om: Wektor;
  /** reszta drogi obrotu do celu (powrót, klawiatura, powiększenie) i ten cel */
  zw: [Ruch, Ruch, Ruch];
  cel: Q;
  /** rozpęd po puszczeniu: w bok i w dół (rad/s), hamowanie tego rozpędu (1/s) */
  wo: number;
  wp: number;
  tar: number;
  /** ruch palca do oddania w tej klatce i ten sprzed złapania, oddawany miękko (rad): nic nie ginie i nic nie skacze */
  nowy: [number, number];
  dlug: [number, number];
  /** powiększona patrzy lekko w tę stronę, z której leżała */
  strona: number;
  /** przeniesienie (px) i ustępowanie niesionej parze */
  nx: Ruch;
  ny: Ruch;
  ux: Ruch;
  uy: Ruch;
  /** chwila ostatniego dotknięcia */
  qt: number;
  /** własny zegar pary: staje, gdy ktoś ją trzyma, więc dryf zamiera i rusza bez skoku */
  t: number;
  wol: number;
  /** od kiedy stoi model (s): kołysanie rośnie od zera */
  od3: number;
  /** powiększenie 0..1, czy ma trwać, do kiedy, cel (zapamiętany, bo para może zmienić miejsce) */
  lup: Ruch;
  lupCel: 0 | 1;
  lupDo: number;
  lx: Ruch;
  ly: Ruch;
  lw: Ruch;
  lcel: Pkt & { w: number };
  /** 0..1: para w drodze pod napisami blednie */
  nap: Ruch;
  zan: number;
  /** 0..1: przygaszenie, gdy powiększona jest inna para */
  tlo: Ruch;
  /** uniesienie: 0..1, gdy para jest niesiona (ok. 0,35 = zaraz da się przenieść) */
  un: Ruch;
  unCel: number;
  nies: boolean;
  /** wskaźnik i przewijanie widziane przez tę parę (daleka reaguje później), paralaksa w px do podglądu */
  px: Ruch;
  py: Ruch;
  ps: Ruch;
  par: [number, number];
  /** poza bez człowieka (kąt, pochylenie w rad i razem), poza na ekranie i ta, którą już narysowano */
  bo: number;
  bp: number;
  b: Q;
  q: Q;
  qn: Q;
  /** 0..1: przechył miejsca prostuje się, gdy para jest w dłoni */
  prost: Ruch;
  /** 0..1: wymazywanie pary nad napisami */
  ods: Ruch;
  /** zdjęcia: kąt (°), poprzedni kąt i przejście między nimi */
  a: number;
  a0: number;
  am: number;
  /** 0..1: model wchodzi na zdjęcie */
  gl: number;
  klucz: string;
  /** na ekranie: środek, szerokość, przechył (°); gęstość płótna; warstwa */
  X: number;
  Y: number;
  W: number;
  tilt: number;
  r: number;
  rt: number;
  zi: number;
  hov: number;
  /** 0..1: para pojawia się dopiero ze swoją pierwszą klatką */
  jest: number;
};
type Ciag = {
  id: number;
  el: HTMLElement;
  p: Para;
  x: number;
  y: number;
  /** wskaźnik w hero i punkt złapania względem środka pary (gdy niesiona) */
  hx: number;
  hy: number;
  ox: number;
  oy: number;
  lx: number;
  ly: number;
  lt: number;
  /** chwila dotknięcia według zdarzenia */
  ts: number;
  ruch: number;
  typ: string;
  nies: boolean;
  /** palec złapał parę: strona się nie przewija */
  zlapany: boolean;
  /** ten gest należy do przeglądarki (przewijanie strony) */
  oddany: boolean;
  /** który dotyk prowadzi parę (zdarzenia touch); null: mysz i pióro, prowadzą zdarzenia pointer */
  tid: number | null;
  przytrzymaj?: ReturnType<typeof setTimeout>;
};
/** waga: na ile para lecąca pod napisem blednie (pod wielkimi literami tytułu mało, bo i tak je widać) */
type Napis = Prost & { waga: number };
/** teksty: słowa tytułu, wiersze i guziki, każdy osobno; napisy: wiersze, guziki i na końcu podpis pary (nad nimi para blednie) */
type Uklad = {
  W: number;
  H: number;
  /** całe hero: wspólne płótno 3D */
  SW: number;
  SH: number;
  wf: number;
  cw: number;
  ch: number;
  sloty: Miejsce[];
  waski: boolean;
  napisy: Prost[];
  teksty: Napis[];
  /** gdzie i jak duża staje po kliknięciu para z punktu (x, y); blisko: im więcej, tym mniej się odsuwa od napisów */
  lupa: (x: number, y: number, w0: number, srodkowa: boolean, blisko?: number) => Pkt & { w: number };
};

const K = {
  CZAS: 5.6,
  PO_PAUZIE: 1.6 /* s między zamianami; najmniej po wyjściu z pauzy albo po zabawie */,
  CISZA: 4500 /* ms bez ruchu wskaźnika: kursor leżący nad parą już nie wstrzymuje zamiany */,
  LOT: [1.6, 2.1],
  ZAKLADKA: 0.07 /* s: zamiana przy krótkiej i najdłuższej drodze (miękkie końce wliczone); bliższa rusza chwilę po dalszej */,
  SPOKOJ: 1.4 /* s od puszczenia do powrotu */,
  TARCIE: 3.4,
  ROZPED: 1.4 /* 1/s i rad: krótki rozpęd po puszczeniu; szybki rzut hamuje mocniej, żeby para nie poleciała dalej niż ok. 80° */,
  PROG_BOK: 3,
  PROG: 5 /* px: po tylu palec mówi, dokąd idzie, wyraźnie w bok wcześniej (Safari zaczyna przewijać po ok. 10, a szybki palec robi tyle w jednym ruchu) */,
  UKOS: 0.5 /* w bok co najmniej tyle drogi co w pionie (ok. 63° od poziomu): obracanie, mniej: przewijanie strony */,
  LUPA: 1.5 /* s od kliknięcia: dojście i ok. 1 s trzymania */,
  ZLAP: 260,
  UNIES: 440,
  NIES: 950 /* ms całkiem bez ruchu: palec łapie parę; para zaczyna się unosić; daje się przenieść */,
  KADR3: 1.44 /* bok kadru pary w szerokościach przodu (mieści się w każdej pozie) */,
} as const;
/* częstości (1/s) ruchów bez sprężynowania: im większa, tym szybciej; 98% drogi po ok. 6-7,5/ω */
const OM = { POWROT: 3.5, LUPA: 8.5, ZWIJ: 5.2, NIES: 15, RESZTA: 6 } as const;

/* miejsca po bokach: x, y (ułamki hero), szerokość przodu (vmin), głębia 0 (daleko) .. 1 (blisko), przechył (°), kąt postoju (°) */
const MIEJSCA = {
  szeroki: [
    [0.13, 0.6, 35, 0.86, -5, 30],
    [0.885, 0.2, 27, 0.62, 7, 330],
    [0.22, 0.88, 24, 0.44, 4, 30],
    [0.13, 0.18, 20, 0.14, -9, 40],
    [0.9, 0.91, 19, 0.26, -7, 320],
  ],
  /* wąsko: jedna duża para na środku, a z boków zapowiedź: pary wystają zza krawędzi ekranu i leżą za napisami */
  waski: [
    [0.97, 0.55, 22, 0.5, 14, 330],
    [0.03, 0.57, 24, 0.62, -12, 30],
    [0.1, 0.07, 20, 0.14, 12, 40],
    [0.84, 0.95, 26, 0.38, -8, 320],
    [0.15, 0.96, 24, 0.25, 10, 30],
  ],
} as const;
/* głębia: dalej = lekko miękka, bledsza i mniej kontrastowa, ale każda para ma być czytelna jako oprawka, nigdy smuga */
const glebia = (g: number, waski: boolean, w: number) => ({
  /* mała para dostaje mniej rozmycia: liczy się jego stosunek do grubości oprawki */
  blur: mix(1.7, 0, ss(0.12, 0.95, g)) * clamp(w / 190, 0.35, 1),
  op: mix(waski ? 0.84 : 0.93, 1, ss(0.05, 0.8, g)),
  kon: mix(0.93, 1, ss(0, 0.9, g)),
});

/* stałe przyciski strony: menu i język u góry, kontakt, lupa i czat na dole */
const STALE = [".pw-menu .tabs", ".pw-jezyk .tabs", ".pw-dol .btn", ".pw-lupa", ".cz-kropla"];
const NAPISY = [".kn-h1", ".kn-r1", ".kn-r2", ".kn-r3", ".kn-akcje"];

/* ---- krzywe i ruch ---- */
/* rampa prędkości zamiany z jednym szczytem: miękki start, szybko (ok. 2 x średnia), długie miękkie lądowanie */
const LOT = (() => {
  const n = 240,
    t = [0];
  for (let i = 1; i <= n; i++) {
    const u = (i - 0.5) / n;
    t.push(t[i - 1] + u ** 1.8 * (1 - u) ** 2.8);
  }
  return (u: number) => {
    const x = clamp(u) * n,
      i = Math.min(n - 1, x | 0);
    return mix(t[i], t[i + 1], x - i) / t[n];
  };
})();
const RAD = Math.PI / 180,
  DWA = Math.PI * 2;
const ruch = (x = 0): Ruch => ({ x, v: 0, g: x });
/* do celu bez przestrzału, z zachowaniem prędkości: szybki start, miękkie dojście (dokładny wzór, więc nie zależy od liczby klatek) */
const dojdz = (s: Ruch, cel: number, om: number, dt: number) => {
  const a = s.x - cel,
    b = s.v + om * a,
    e = Math.exp(-om * dt);
  s.x = cel + (a + b * dt) * e;
  s.v = (s.v - om * b * dt) * e;
};
/* to samo za celem, który sam płynie od g: także start jest miękki */
const dojdzMiekko = (s: Ruch, cel: number, om: number, dt: number) => {
  s.g = cel + (s.g - cel) * Math.exp(-om * dt);
  dojdz(s, s.g, om, dt);
};
const stoi = (s: Ruch, cel: number, ile: number) => Math.abs(s.x - cel) < ile && Math.abs(s.v) < ile * 6;
const mieszaj = (A: Widok, B: Widok, e: number): Widok => {
  const r = { ...A };
  for (const k of POLA) r[k] = mix(A[k], B[k], e);
  return r;
};
/* miękka granica: małe wychylenie 1:1, duże nie wyjdzie poza g */
const granica = (d: number, g: number) => g * Math.tanh(d / g);
const mod = (a: number, n: number) => ((a % n) + n) % n;
/* paralaksa: udział w ruchu według głębi (daleko 0,12, środek 1) */
const waga = (z: number) => mix(0.12, 1, clamp((z - 0.12) / 0.88));
const jestObraz = (b: Stan): b is ImageBitmap => typeof b === "object";
const zachodzi = (r: Prost, p: Prost) => !(r.x1 <= p.x0 || r.x0 >= p.x1 || r.y1 <= p.y0 || r.y0 >= p.y1);
/* wspólne pole dwóch prostokątów */
const wspolne = (r: Prost, p: Prost) => Math.max(0, Math.min(r.x1, p.x1) - Math.max(r.x0, p.x0)) * Math.max(0, Math.min(r.y1, p.y1) - Math.max(r.y0, p.y0));
const czekaj = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

export type Karuzela = ReturnType<typeof stworzKaruzele>;

export function stworzKaruzele(E: ElementyKaruzeli, O: OpcjeKaruzeli) {
  const S = E.sekcja,
    { chwyty, cien, podpis: pod } = E,
    uch = chwyty[0];
  const koniec = new AbortController(),
    sygnal = koniec.signal;
  /* palec: jedno wspólne płótno 3D; telefon: z lekkiego zestawu co druga klatka (36, co 10°), zdjęcia w mniejszej rozdzielczości */
  const SCENA = matchMedia("(pointer: coarse)").matches,
    TEL = SCENA && Math.min(screen.width, screen.height) < 820;
  const gest = () => Math.min(devicePixelRatio || 1, TEL ? 1.5 : 2);
  /* zapas gęstości 3D: rzadki ekran dwa razy gęściej, gęsty trochę; razem ok. 2,5 piksela na piksel strony */
  const zapas = () => clamp(2.5 / gest(), 1, 2);
  const oszczednie = !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  const mq = matchMedia("(prefers-reduced-motion: reduce)");
  let mniej = mq.matches;

  let M: Model[] = [],
    P: Para[] = [],
    N = 0,
    L: Uklad | null = null,
    nr = 0,
    gotowe = false,
    chceWejsc = false,
    wejscie = 0,
    czas = 0,
    zegar = 0,
    t0 = 0,
    wolne = 0,
    /** ile razy zmniejszono już gęstość, bo sprzęt nie nadąża */
    stopien = 0,
    utraty = 0;
  let nad = false,
    fokus = false,
    drag: Ciag | null = null,
    wLocie = 0,
    bylaPauza = false,
    hovS = -1,
    ostatniaPompa = 0;
  /* wskaźnik dla paralaksy: mysz względem środka okna, palec względem miejsca dotknięcia (bez skoku), -1..1 */
  const wsk = { x: 0, y: 0, ost: 0, wraca: true };
  let dotyk: { id: number; x: number; y: number } | null = null;
  /* skręt środkowej pary za kursorem: tylko mysz i tylko, gdy nikt niczego nie obraca */
  const kuX = ruch(),
    kuY = ruch(),
    cienK = ruch();
  /* 3D: "czeka" = modele w drodze (stoją zdjęcia), "nie" = zostają zdjęcia */
  let T3: "start" | "czeka" | "tak" | "nie" = oszczednie ? "nie" : "start",
    GL: OkularyGL | null = null,
    plotno: HTMLCanvasElement | null = null,
    ostScena: ParaSceny[] = [],
    odpoczywa = false;
  /* wspólne płótno: 2 piksele na piksel strony, na tablecie i wolnym sprzęcie mniej (najwyżej ok. 2,4 mln pikseli) */
  const gestScena = (l: Uklad) => Math.min(devicePixelRatio || 1, [2, 1.5, 1.2][stopien], Math.sqrt(2.4e6 / (l.SW * l.SH)));
  const w3 = (p: Para) => T3 === "tak" && p.gl > 0;
  let KX = 1.4,
    KY = 0.64,
    AF = 0.46;

  /* pauza = bez samoczynnej zamiany (pary dalej oddychają); kursor, który leży bez ruchu, po chwili nie wstrzymuje */
  const pauza = () =>
    (nad && performance.now() - wsk.ost < K.CISZA) || fokus || !!drag || !wejscie || mniej || document.hidden || document.documentElement.classList.contains("stop");
  /* ktoś się bawi: para obrócona, przeniesiona, powiększona albo właśnie wraca */
  const zabawa = (p: Para) => p.tryb !== "spoczynek" || p.lupCel === 1 || p.lup.x > 0.002;
  const nast = () => (nr + 1) % N;
  const paraW = (s: number) => P.find((p) => p.s === s);
  const katSpoczynku = (p: Para) => (L ? L.sloty[p.s].kat : 0);

  /* ---- zdjęcia postoju: pobieranie z kolejką, dekodowanie poza wątkiem i zwalnianie ---- */
  const kadr = (p: Para, a: number) => Math.round(mod(a, 360) / p.m.Z.krok) % p.m.Z.n;
  /* kadr, który para pokazuje, i ten, który zaraz pokaże; gdy przejmie ją model, żaden */
  const potrzebny = (p: Para, k: number) =>
    p.gl < 1 && (k === kadr(p, p.a) || k === kadr(p, katSpoczynku(p)) || (p.am < 1 && k === kadr(p, p.a0)) || (T3 === "nie" && k === 0 && p.i === nast()));
  async function plik(Z: Zestaw, k: number): Promise<Blob> {
    const jest = Z.b[k];
    if (jest) return jest;
    const f = Z.kl[k];
    if (!f) throw new Error("Pusta klatka");
    for (let proba = 0; ; proba++) {
      try {
        /* błąd zapamiętany przez przeglądarkę nie wraca: kolejne podejścia idą pod innym adresem */
        const r = await fetch(`${KATALOG}${f[0]}${proba || Z.pr[k] ? `?p=${Z.pr[k]}-${proba}` : ""}`, { signal: sygnal });
        if (!r.ok) throw new Error(`Brak ${f[0]}`);
        return (Z.b[k] = await r.blob());
      } catch (e) {
        if (sygnal.aborted || proba >= 2) throw e;
        await czekaj(400 * (proba + 1));
      }
    }
  }
  function pobierz(p: Para, k: number) {
    const Z = p.m.Z;
    Z.k[k] = 1;
    wLocie++;
    plik(Z, k)
      .then((b) => createImageBitmap(b))
      .then(
        (bm) => {
          if (!sygnal.aborted && potrzebny(p, k)) {
            Z.k[k] = bm;
            p.klucz = "";
          } else {
            bm.close();
            Z.k[k] = undefined;
          }
        },
        (e: unknown) => {
          Z.k[k] = 0;
          if (sygnal.aborted) return;
          console.warn(e instanceof Error ? e.message : e);
          Z.b[k] = null;
          /* chwilowy brak sieci nie zostawia pustej pary: jeszcze trzy podejścia co 8 s */
          if (++Z.pr[k] < 4)
            setTimeout(() => {
              if (Z.k[k] !== 0 || sygnal.aborted) return;
              Z.k[k] = undefined;
              pompa();
            }, 8000);
        },
      )
      .finally(() => {
        wLocie--;
        pompa();
      });
  }
  function pompa() {
    if (!P.length || !L || sygnal.aborted) return;
    /* w czasie preloadera dwa pobrania naraz (ma pierwszeństwo); najpierw środkowa */
    const lim = wejscie ? 4 : 2;
    for (const p of [P[nr], ...P])
      for (let k = 0; k < p.m.Z.n; k++) {
        if (wLocie >= lim) return;
        if (p.m.Z.k[k] === undefined && potrzebny(p, k)) pobierz(p, k);
      }
  }
  const sprzataj = () =>
    P.forEach((p) =>
      p.m.Z.k.forEach((b, k) => {
        if (!jestObraz(b) || potrzebny(p, k)) return;
        b.close();
        p.m.Z.k[k] = undefined;
      }),
    );
  /* następna wjeżdża dopiero z obrazem (albo po 3 s z tym, co ma): bez pustego środka na wolnej sieci */
  const gotowaNastepna = () => {
    if (T3 !== "nie") return P.every((q) => q.gl >= 1);
    const k = P[nast()].m.Z.k;
    return jestObraz(k[0]) || (zegar > K.CZAS + 3 && k.some(jestObraz));
  };

  /* ---- rysowanie pary: model albo zdjęcie ---- */
  const spoczywa = (p: Para) => p.s !== 0 && !p.ruch && !zabawa(p) && p.un.x < 0.01;
  /* gęstość płótna (względem wielkości środkowej pary): tyle, ile para zajmie na ekranie; przy powiększeniu od razu docelowa */
  function gestoscPary(p: Para, l: Uklad) {
    let s = p.s === 0 ? 1 : clamp((l.sloty[p.s].w / l.wf) * 1.15, 0.3, 1);
    if (p.ruch) s = Math.max(s, Math.min(1, p.ruch.od.w / l.wf));
    if (p.un.x > 0.01) s = Math.max(s, 0.7);
    const duza = p.lupCel || p.lup.x > 0.002;
    if (duza) s = Math.max(s, p.lw.x / l.wf);
    /* powiększoną ogląda się z bliska: na telefonie gęściej niż resztę */
    return Math.round((duza ? Math.min(devicePixelRatio || 1, 2) : gest()) * Math.min(s, zapas()) * 20) / 20;
  }
  /* zauszniki przechylonej pary wchodzą na napisy i guziki: tam para blednie do śladu, miękko przy brzegu, więc tekst zostaje czytelny */
  function odslonNapisy(p: Para, l: Uklad, r: number, W: number, H: number) {
    const { c } = p,
      sk = p.W / l.wf,
      zas = (l.cw * sk) / 2,
      N = 7;
    c.save();
    c.translate(W / 2, H / 2);
    c.rotate(-p.tilt * RAD);
    c.scale(r / sk, r / sk);
    c.translate(-p.X, -p.Y);
    c.globalCompositeOperation = "destination-out";
    c.globalAlpha = 0.26 * p.ods.x;
    for (const q of l.napisy) {
      /* podpis (ostatni) stoi tuż przy parze: węższy brzeg, żeby nie zabierał jej w pozie postoju */
      const brzeg = q === l.napisy[l.napisy.length - 1] ? 5 : 15;
      if (q.x1 < p.X - zas || q.x0 > p.X + zas || q.y1 < p.Y - zas || q.y0 > p.Y + zas) continue;
      for (let i = 0; i < N; i++) {
        const z = brzeg - (i * (brzeg + 3)) / (N - 1);
        c.beginPath();
        c.roundRect(q.x0 - z, q.y0 - z, q.x1 - q.x0 + 2 * z, q.y1 - q.y0 + 2 * z, 20);
        c.fill();
      }
    }
    c.restore();
  }
  /* o ile pikseli ekranu para jest obrócona względem tego, co już narysowano */
  const roznica = (p: Para) => katMiedzy(p.q, p.qn) * p.W * 0.9 * gest();
  const klucz3 = (p: Para) => `3|${p.r}|${p.gl}|${p.ods.x > 0.01 ? `${p.ods.x.toFixed(2)}|${p.X.toFixed(0)}|${p.Y.toFixed(0)}|${p.W.toFixed(0)}` : ""}`;
  function rysuj(p: Para, l: Uklad) {
    const { cv, c, m } = p,
      Z = m.Z,
      r = p.r,
      /* parzyste: środek kadru zawsze w środku piksela, także po zmianie rozdzielczości */
      W = Math.max(2, 2 * Math.round((l.cw * r) / 2)),
      H = Math.max(2, 2 * Math.round((l.ch * r) / 2));
    /* zmiana rozmiaru czyści płótno: dopiero gdy zaraz będzie nowy obraz */
    const czysto = () => {
      if (cv.width !== W || cv.height !== H) {
        cv.width = W;
        cv.height = H;
      } else c.clearRect(0, 0, W, H);
    };
    if (!SCENA && T3 === "tak" && GL && p.gl > 0) {
      const klucz = klucz3(p);
      if (klucz === p.klucz && roznica(p) < 0.06) return;
      const zdj = p.gl < 1 && jestObraz(Z.k[kadr(p, p.a)]);
      czysto();
      if (zdj) zdjecie(p, l, r, W, H, kadr(p, p.a));
      if (GL.rysuj(c, m.id, p.q, W, H, l.wf * r, zdj ? p.gl : 1, l.cw * gest())) {
        p.klucz = zdj ? "" : klucz;
        p.qn = p.q;
        if (p.ods.x > 0.01) odslonNapisy(p, l, r, W, H);
        return;
      }
    }
    /* w zamianie zdjęcie ze starego kąta przenika w zdjęcie z nowego */
    const k = kadr(p, p.a),
      k0 = kadr(p, p.a0),
      dwa = p.am < 1 && k0 !== k && jestObraz(Z.k[k0]) && jestObraz(Z.k[k]),
      klucz = `${W}x${H}|${k}|${dwa ? `${k0}|${p.am.toFixed(2)}` : ""}`;
    if (klucz === p.klucz || (!jestObraz(Z.k[k]) && !jestObraz(Z.k[k0]))) return;
    p.klucz = klucz;
    czysto();
    if (!dwa) return zdjecie(p, l, r, W, H, jestObraz(Z.k[k]) ? k : k0);
    c.globalAlpha = 1 - p.am;
    zdjecie(p, l, r, W, H, k0);
    c.globalAlpha = p.am;
    c.globalCompositeOperation = "lighter";
    zdjecie(p, l, r, W, H, k);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
  }
  function zdjecie({ c, m }: Para, l: Uklad, r: number, W: number, H: number, k: number) {
    const Z = m.Z,
      b = Z.k[k],
      f = Z.kl[k];
    if (!jestObraz(b) || !f) return;
    c.imageSmoothingQuality = "high";
    const s = (l.wf * r) / (m.fw * Z.q);
    c.drawImage(b, W / 2 - m.os[0] * Z.q * s + f[1] * s, H / 2 - m.os[1] * Z.q * s + f[2] * s, f[3] * s, f[4] * s);
  }

  /* ---- tor: miejsce albo lot między miejscami ---- */
  function tor(p: Para, l: Uklad): Widok {
    const B = l.sloty[p.s],
      r = p.ruch;
    if (!r) return B;
    const u = (czas - r.t0) / r.dl;
    if (u >= 1) {
      p.ruch = null;
      return B;
    }
    if (mniej) {
      r.po ||= u >= 0.4;
      return r.po ? B : r.od;
    }
    if (u <= 0) return r.od;
    /* wszystko idzie jedną krzywą: droga, łuk, wielkość, głębia, rozmycie, kąt */
    const e = LOT(u),
      s = Math.sin(Math.PI * e),
      V = mieszaj(r.od, B, e);
    V.x += r.gx * s;
    V.y += r.gy * s;
    V.w *= 1 + r.lift * s;
    V.kat += r.skret * s;
    if (r.dalej) V.blur += 1.1 * s * clamp(V.w / 190, 0.35, 1);
    return V;
  }
  /* zasięg pary w kadrze postoju (skręcona o 20–40°: zauszniki wystają w bok) */
  const zasieg = (x: number, y: number, w: number, g = 0): Prost => ({ x0: x - w * 0.62 - g, y0: y - w * 0.26 - g, x1: x + w * 0.62 + g, y1: y + w * 0.26 + g });
  const przodem = (x: number, y: number, w: number): Prost => ({ x0: x - w * 0.5, y0: y - w * 0.21, x1: x + w * 0.5, y1: y + w * 0.21 });

  /* ---- zamiana miejsc dwóch par (samoczynna i strzałki) ---- */
  function zamien(a: Para | undefined, b: Para | undefined, reczny = false) {
    const l = L;
    if (!gotowe || !l || !a || !b || a === b) return;
    for (const p of P) if (p.lupCel) zwin(p);
    /* ruszają stąd, gdzie naprawdę są: także w połowie innego lotu i przeniesione */
    const od = [a, b].map((p): Widok => ({ ...p.V, x: p.V.x + p.nx.x, y: p.V.y + p.ny.x })),
      sa = a.s,
      stary = nr;
    a.s = b.s;
    b.s = sa;
    nr = paraW(0)?.i ?? nr;
    [a, b].forEach((p, i) => {
      const A = od[i],
        B = l.sloty[p.s],
        dx = B.x - A.x,
        dy = B.y - A.y,
        d = Math.hypot(dx, dy) || 1,
        dalej = p.s !== 0;
      const [gx, gy] = dalej || mniej ? [0, 0] : luk(A, B, l);
      p.ruch = {
        od: A,
        t0: czas + (dalej || mniej ? 0 : K.ZAKLADKA),
        dl: mniej ? 0.8 : clamp(1.45 + d / 2300, K.LOT[0], K.LOT[1]),
        gx,
        gy,
        lift: dalej ? -0.1 : 0.07,
        dalej,
        skret: clamp(dx / 18, -14, 14) * (dalej ? 0.7 : 1),
        po: false,
      };
      /* prędkość z poprzedniego ruchu wygasa obok nowego toru, zamiast urwać się w jednej klatce */
      p.rx.v += p.vx + p.nx.v;
      p.ry.v += p.vy + p.ny.v;
      p.rw.v += p.vw;
      p.nx = ruch();
      p.ny = ruch();
      p.a0 = p.am < 0.5 ? p.a0 : p.a;
      p.am = 0;
      p.a = B.kat;
      if (p.tryb === "luz" || p.tryb === "klawisz" || p.tryb === "lupa") wroc(p);
    });
    /* dalsza jedzie przeciwnym łukiem: mijają się, a nie przenikają */
    const [n, f] = a.s === 0 ? [a.ruch, b.ruch] : [b.ruch, a.ruch];
    if (n && f && !mniej) {
      f.gx = -n.gx * 0.9;
      f.gy = -n.gy * 0.9;
    }
    if (osobno(a, b)) {
      a.zi = poziomCel(a);
      b.zi = poziomCel(b);
    }
    zegar = 0;
    if (nr !== stary) podpis(reczny);
    pompa();
  }
  /* wygięcie łuku bliższej pary: w dół albo w górę (w bok), zależnie od tego, gdzie obie mniej wchodzą na napisy i poza ekran */
  function luk(A: Widok, B: Widok, l: Uklad): [number, number] {
    const dx = B.x - A.x,
      dy = B.y - A.y,
      d = Math.hypot(dx, dy) || 1,
      h = clamp(d * 0.15, 30, 120),
      zn = dx > 0 ? 1 : -1,
      nx = (-dy / d) * zn,
      ny = (dx / d) * zn;
    const koszt = (z: number, w: number) => {
      const x = (A.x + B.x) / 2 + nx * h * z,
        y = (A.y + B.y) / 2 + ny * h * z,
        r = przodem(x, y, w),
        poza = Math.max(0, -r.x0) + Math.max(0, r.x1 - l.W) + Math.max(0, -r.y0) + Math.max(0, r.y1 - l.H);
      return l.teksty.reduce((s, q) => s + wspolne(r, q), 0) / (w * w * 0.42) + (poza / w) * 2;
    };
    const w = (A.w + B.w) / 2,
      dol = koszt(1, w * 1.07) + koszt(-1, w * 0.9),
      gora = koszt(-1, w * 1.07) + koszt(1, w * 0.9) + 0.1,
      z = dol <= gora ? h : -h;
    /* bliższa nie wyjeżdża za dolny ani górny brzeg hero */
    const y = (A.y + B.y) / 2,
      hp = (w * AF) / 2 + 10;
    return [nx * z, clamp(y + ny * z, Math.min(hp, y), Math.max(l.H - hp, y)) - y];
  }
  const idzO = (d: number) => {
    if (!drag && gotowe) zamien(P[mod(nr + d, N)], P[nr], true);
  };

  /* ---- warstwy: bliższa nad dalszą, powiększona i niesiona nad wszystkimi, wszystkie pod napisami (kino.css) ---- */
  const poziomCel = (p: Para) =>
    p.nies || p.un.x > 0.5 ? 9 : p.lupCel ? 8 : p.lup.x > 0.02 || p.tryb !== "spoczynek" ? 7 : p.s === 0 ? 6 : p.ruch ? 2 : p.V.z > 0.6 ? 5 : p.V.z > 0.34 ? 4 : 3;
  const osobno = (a: Para, b: Para) => !zachodzi(przodem(a.X, a.Y, a.W), przodem(b.X, b.Y, b.W));
  /* warstwa zmienia się tylko wtedy, gdy nie widać przeskoku: para nie zachodzi na żadną, z którą zamieniłaby kolejność
     (przy tej samej warstwie decyduje kolejność w dokumencie); w spoczynku pary mają swoje miejsca i nie ma na co czekać */
  function ustawPoziom(p: Para) {
    const cel = poziomCel(p);
    if (cel === p.zi) return;
    if (cel < 8) {
      const r = zasieg(p.X, p.Y, p.W),
        cicha = (q: Para) => !q.ruch && !zabawa(q);
      for (const q of P) {
        if (q === p || (cicha(p) && cicha(q))) continue;
        const nadQ = (z: number) => z > q.zi || (z === q.zi && p.i > q.i);
        if (nadQ(p.zi) !== nadQ(cel) && zachodzi(r, zasieg(q.X, q.Y, q.W))) return;
      }
    }
    p.zi = cel;
  }

  /* ---- powiększenie po kliknięciu ---- */
  /* poza powiększonej: prawie przodem, z odrobiną skrętu i pochylenia, i tylko lekko żyje */
  const celLupy = (p: Para): Q => razy(obrotnica((p.strona * 7 - p.V.kat * 0.3) * RAD + p.bo * 0.3, 4 * RAD + p.bp * 0.3), odwroc(p.b));
  function powieksz(p: Para) {
    const l = L;
    if (!gotowe || !l) return;
    for (const q of P) if (q !== p && q.lupCel) zwin(q);
    const m = l.sloty[p.s];
    /* w locie rośnie tam, gdzie ją kliknięto (z małym wyprzedzeniem), a nie na drugim końcu trasy */
    const cel = (p.lcel = p.ruch && !mniej ? l.lupa(p.X + p.vx * 0.16, p.Y + p.vy * 0.16, m.w, p.s === 0, 2.4) : m.lupa);
    if (p.lup.x < 0.02) {
      p.lx = ruch(cel.x);
      p.ly = ruch(cel.y);
      p.lw = ruch(cel.w);
    }
    p.lupCel = 1;
    p.lup.g = 1;
    p.lupDo = czas + K.LUPA;
    if (!w3(p) || mniej) {
      if (p.tryb === "spoczynek") p.tryb = "lupa";
      return;
    }
    /* delikatny obrót ku widzowi, krótszą stroną */
    p.strona = Math.abs(p.V.kat) > 5 ? Math.sign(p.V.kat) : 0;
    p.tryb = "lupa";
    celuj(p, celLupy(p));
  }
  function zwin(p: Para) {
    if (!p.lupCel) return;
    p.lupCel = 0;
    p.lup.g = p.lup.x;
    if (p.tryb === "lupa") wroc(p);
  }

  /* ---- obrót: za palcem w każdą stronę, rozpęd, spokój i powrót jedną drogą ---- */
  let podW = 1,
    podO = 0,
    czekaPodpis = false;
  /* nowy cel obrotu: zostaje reszta drogi krótszą stroną, a prędkość przechodzi w nią bez szarpnięcia */
  function celuj(p: Para, cel: Q) {
    const e = 1e-3,
      wst = odwroc(cel),
      a = naWektor(razy(p.d, wst)),
      b = naWektor(razy(razy(zWektora([p.om[0] * e, p.om[1] * e, p.om[2] * e]), p.d), wst)),
      ciagla = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.5;
    const os = (i: 0 | 1 | 2): Ruch => ({ x: a[i], v: ciagla ? (b[i] - a[i]) / e : 0, g: a[i] });
    p.cel = cel;
    p.zw = [os(0), os(1), os(2)];
  }
  function wroc(p: Para) {
    p.tryb = "powrot";
    celuj(p, PROSTO);
    p.wo = p.wp = 0;
    for (const s of [p.nx, p.ny]) s.g = s.x;
  }
  const zaPalcem = (p: Para, dx: number, dy: number) => {
    if (dx || dy) p.d = razy(obroc(razy(p.d, p.b), dx, dy), odwroc(p.b));
  };
  const doCelu = (p: Para, cel: Q) => (p.d = razy(zWektora([p.zw[0].x, p.zw[1].x, p.zw[2].x]), cel));
  function obracaj(p: Para, dt: number) {
    const trzyma = drag?.p === p,
      byl = p.d;
    if (p.tryb === "drag" || p.tryb === "luz") {
      const ile = 1 - Math.exp(-dt / 0.05);
      zaPalcem(p, p.nowy[0] + p.dlug[0] * ile, p.nowy[1] + p.dlug[1] * ile);
      p.dlug = [p.dlug[0] * (1 - ile), p.dlug[1] * (1 - ile)];
    } else if (p.dlug[0] || p.dlug[1]) p.dlug = [0, 0];
    p.nowy = [0, 0];
    switch (p.tryb) {
      case "spoczynek":
      case "drag":
        break;
      case "luz": {
        /* krótki rozpęd, potem spokój; para trzymana bez ruchu czeka */
        if (mniej) p.wo = p.wp = 0;
        const h = Math.exp(-p.tar * dt),
          ile = (1 - h) / p.tar;
        zaPalcem(p, p.wo * ile, p.wp * ile);
        p.wo *= h;
        p.wp *= h;
        if (!p.nies) {
          const hn = Math.exp(-7 * dt);
          p.nx.x += p.nx.v * dt;
          p.ny.x += p.ny.v * dt;
          p.nx.v *= hn;
          p.ny.v *= hn;
        }
        if (!trzyma && czas - p.qt > K.SPOKOJ) wroc(p);
        break;
      }
      case "klawisz":
      case "lupa":
        for (const s of p.zw) dojdz(s, 0, p.tryb === "lupa" ? 7 : 9, dt);
        doCelu(p, p.tryb === "lupa" ? celLupy(p) : p.cel);
        dojdzMiekko(p.nx, 0, OM.POWROT, dt);
        dojdzMiekko(p.ny, 0, OM.POWROT, dt);
        if (p.tryb === "klawisz" ? czas - p.qt > K.SPOKOJ + 1 : !p.lupCel) wroc(p);
        break;
      case "powrot": {
        const om = mniej ? 9 : OM.POWROT;
        for (const s of [...p.zw, p.nx, p.ny]) dojdzMiekko(s, 0, om, dt);
        doCelu(p, PROSTO);
        if (p.zw.every((s) => stoi(s, 0, 0.0008)) && stoi(p.nx, 0, 0.1) && stoi(p.ny, 0, 0.1)) {
          p.tryb = "spoczynek";
          p.d = PROSTO;
          for (const s of [p.nx, p.ny]) s.x = s.v = s.g = 0;
        }
        break;
      }
    }
    const w = naWektor(razy(p.d, odwroc(byl)));
    p.om = dt ? [w[0] / dt, w[1] / dt, w[2] / dt] : [0, 0, 0];
  }

  /* ---- podpis ---- */
  const dane = (m: Model) => O.oprawka(m.id) ?? m;
  function podpis(reczny: boolean) {
    const m = M[nr];
    if (!m) return;
    const o = dane(m),
      c = O.zl(o.cena);
    uch.setAttribute("aria-label", O.opis(o.nazwa, c, T3 !== "nie"));
    E.zobacz.setAttribute("aria-label", O.opisZobacz(o.nazwa, c));
    if (reczny) wpisz(E.live, `${o.nazwa}, ${c}`);
    /* gdy podpis zaraz zgaśnie na czas lotu, nazwa zmienia się dopiero, gdy go nie widać */
    czekaPodpis = P.some((p) => p.ruch) && !nad && !fokus;
    if (czekaPodpis) return;
    zmienTekst(E.nazwa, o.nazwa);
    zmienTekst(E.cena, c);
  }
  /* podmiana samego tekstu, bez wstawiania węzłów: w środku lotu nie przelicza stylów całej strony (reguły :has) */
  function wpisz(el: HTMLElement, t: string) {
    const w = el.firstChild;
    if (w instanceof Text && w === el.lastChild) w.data = t;
    else el.textContent = t;
  }
  function wpiszPodpis() {
    czekaPodpis = false;
    const m = M[nr];
    if (!m) return;
    const o = dane(m);
    for (const [el, t] of [
      [E.nazwa, o.nazwa],
      [E.cena, O.zl(o.cena)],
    ] as const)
      if (el.childElementCount) zmienTekst(el, t);
      else wpisz(el, t);
  }
  const otworz = () => {
    const m = M[nr];
    if (m) O.otworz(m.id, E.zobacz);
  };

  /* ---- układ: miejsce na środek (wolne od napisów i guzików) i miejsca po bokach ---- */
  /* prostokąt w hero bez transformacji (napisy w czasie wejścia są przesunięte) */
  const prostW = (el: HTMLElement): Prost => {
    let x = 0,
      y = 0;
    for (let e: HTMLElement | null = el; e && e !== S; e = e.offsetParent as HTMLElement | null) {
      x += e.offsetLeft;
      y += e.offsetTop;
    }
    return { x0: x, y0: y, x1: x + el.offsetWidth, y1: y + el.offsetHeight };
  };
  const napisy = () => NAPISY.flatMap((s) => Array.from(S.querySelectorAll<HTMLElement>(s)));
  const stale = () => STALE.flatMap((s) => Array.from(document.querySelectorAll<HTMLElement>(s)));
  /* najbliższe miejscu docelowemu położenie (i największa szerokość), w którym para niczego nie dotyka; zakres > 1: szersze szukanie */
  function dopasuj(cel: Pkt & { w: number }, prz: Prost[], W: number, H: number, zakres = 1) {
    const R = Math.max(90, cel.w * 1.1) * zakres,
      krok = zakres > 1 ? 12 : 8;
    for (let w = cel.w; w >= cel.w * 0.5; w *= 0.93) {
      let naj: (Pkt & { w: number }) | null = null,
        nd = 1e9;
      for (let dy = -R; dy <= R; dy += krok)
        for (let dx = -R; dx <= R; dx += krok) {
          const d = Math.hypot(dx, dy * 1.25);
          if (d >= nd || d > R * 1.25) continue;
          const r = zasieg(cel.x + dx, cel.y + dy, w);
          if (r.x0 < 4 || r.x1 > W - 4 || r.y0 < 16 || r.y1 > H - 6 || prz.some((p) => zachodzi(r, p))) continue;
          nd = d;
          naj = { x: cel.x + dx, y: cel.y + dy, w };
        }
      if (naj) return naj;
    }
    return null;
  }
  type War = "p" | "o" | "l";
  type Srodek = Pkt & { w: number; war: War; lx: number; ly: number };
  function uklad() {
    if (!N || sygnal.aborted) return;
    ostatniUklad = podpisUkladu();
    const b = S.getBoundingClientRect(),
      W = S.clientWidth,
      H = Math.min(b.height, innerHeight),
      vmin = Math.min(innerWidth, innerHeight) / 100,
      G = 16,
      MG = 18,
      GORA = 72;
    const [, r1, , r3, ak] = NAPISY.map((s) => {
      const e = S.querySelector<HTMLElement>(s);
      return e ? prostW(e) : { x0: 0, y0: 0, x1: 0, y1: 0 };
    });
    const wiersze = [".kn-r1", ".kn-r2", ".kn-r3"].map((s) => S.querySelector<HTMLElement>(s)).filter((e) => !!e).map(prostW),
      prawo = Math.max(...wiersze.map((r) => r.x1));
    const przeszkody = napisy()
      .map(prostW)
      .filter((r) => r.x1 > r.x0 && r.y1 > r.y0)
      .map((r) => ({ x0: r.x0 - G, y0: r.y0 - G, x1: r.x1 + G, y1: r.y1 + G }));
    /* stałe przyciski strony mogą być schowane (przesunięte): liczymy je przy brzegu, przy którym stoją */
    const brzeg = stale()
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width && r.height)
      .map((r) => {
        const naDole = r.top + r.height / 2 > innerHeight / 2 || r.top > innerHeight;
        return { x0: r.left - b.left - G, x1: r.right - b.left + G, y0: naDole ? H - 18 - r.height - G : 0, y1: naDole ? H : 18 + r.height + G };
      });
    const pH = pod.offsetHeight || 54,
      pW = pod.offsetWidth || 320,
      odst = clamp((ak.y0 - r3.y1) * 0.07, 12, 20),
      odstO = 22, /* podpis obok pary: zauszniki są szersze niż przód */
      wszystko = [...przeszkody, ...brzeg];
    /* para (w obrocie szersza niż z przodu) i podpis: pod nią ('p'), po jej prawej ('o') albo po lewej ('l') */
    const prost = (cx: number, cy: number, w: number, war: War, r: number): [Prost, Prost] => {
      const h = w * AF,
        pa = { x0: cx - w * r, y0: cy - h / 2, x1: cx + w * r, y1: cy + h / 2 };
      let l = clamp(cx - pW / 2, MG, Math.max(MG, W - MG - pW)),
        t = pa.y1 + odst;
      if (war === "o") {
        pa.x1 = cx + w * 0.56;
        l = pa.x1 + odstO;
        t = cy - pH / 2;
      } else if (war === "l") {
        pa.x0 = cx - w * 0.56;
        l = pa.x0 - odstO - pW;
        t = cy - pH / 2;
      }
      return [pa, { x0: l, y0: t, x1: l + pW, y1: t + pH }];
    };
    let HS = H; /* dół szukania: ekran, a w ostateczności całe hero (wyższe niż ekran) */
    const wRamce = (q: Prost) => q.x0 >= MG && q.x1 <= W - MG && q.y0 >= GORA && q.y1 <= HS - MG,
      czyste = (q: Prost, prz: Prost[]) => prz.every((p) => !zachodzi(q, p));
    /* poz 0: wszystko omijamy; 1: para może wejść pod stałe przyciski, podpis nie; 2: stałe przyciski pomijamy */
    const wolne = (cx: number, cy: number, w: number, war: War, r: number, poz: number) => {
      const [pa, pd] = prost(cx, cy, w, war, r);
      return wRamce(pa) && wRamce(pd) && czyste(pa, poz ? przeszkody : wszystko) && czyste(pd, poz < 2 ? wszystko : przeszkody);
    };
    const ustaw = (o: Pkt & { w: number; war: War }, r: number): Srodek => {
      const [, pd] = prost(o.x, o.y, o.w, o.war, r);
      return { ...o, lx: pd.x0, ly: pd.y0 };
    };
    /* gdy przewidziane miejsce zawodzi: największa para, która się gdzieś mieści, najbliżej pref */
    const szukaj = (pref: Pkt, r: number, poz: number, wMax: number, wMin = 96): Srodek | null => {
      const naW = (w: number) => {
        let naj: (Pkt & { w: number; war: War }) | null = null,
          nd = 1e9;
        for (let cy = GORA; cy <= HS - MG; cy += 10)
          for (let cx = MG; cx <= W - MG; cx += 10) {
            const d = Math.abs(cy - pref.y) + Math.abs(cx - pref.x) * 0.6;
            if (d >= nd) continue;
            for (const war of ["p", "o", "l"] as const)
              if (wolne(cx, cy, w, war, r, poz)) {
                nd = d;
                naj = { x: cx, y: cy, w, war };
                break;
              }
          }
        return naj;
      };
      let wynik = naW(wMin),
        lo = wMin,
        hi = wMax;
      if (!wynik) return null;
      while (hi - lo > 8) {
        const m = (lo + hi) / 2,
          o = naW(m);
        if (o) {
          lo = m;
          wynik = o;
        } else hi = m;
      }
      return ustaw(wynik, r);
    };
    /* wąsko para stoi w luce pod wierszami, chyba że CSS położył napisy w lewej kolumnie (małe okno leżące na boku) */
    const obok = W <= 900 && prawo < W * 0.64,
      srodek = W <= 900 && !obok,
      rr = srodek ? 0.56 : KX * 0.46,
      dol = r3.y1,
      gora = Math.min(ak.y0, H - MG);
    let best: Srodek | null = null;
    if (!srodek) {
      const cyT = (r1.y0 + r3.y1) / 2,
        cxT = prawo + (W - prawo) / 2;
      for (let w = Math.min(560, W * 0.34); w >= 180 && !best; w -= 10) {
        let naj = 1e9,
          k: Pkt | null = null;
        for (let cy = GORA; cy <= H; cy += 8)
          for (let cx = W - MG - w * KX * 0.46; cx >= W * 0.55; cx -= 8) {
            const d = Math.abs(cy - cyT) + Math.abs(cx - cxT) * 0.6;
            if (d >= naj || !wolne(cx, cy, w, "p", rr, 0)) continue;
            naj = d;
            k = { x: cx, y: cy };
          }
        if (k) best = ustaw({ ...k, w, war: "p" }, rr);
      }
    }
    /* wąsko: luka między wierszami a guzikami. Podpis pod parą, a gdy luka jest niska, obok niej */
    const wLuce = (poz: number): Srodek | null => {
      const g0 = dol + G,
        g1 = Math.min(ak.y0 - G, HS - MG),
        luka = g1 - g0,
        cy = (g0 + g1) / 2;
      /* oddech nad parą i pod nią (ponad stałe G): rośnie z luką, w najniższych oknach znika, żeby para nie była za mała */
      const o1 = clamp((luka - 150) * 0.2, 0, 16),
        o2 = clamp((luka - 100) * 0.2, 0, 14);
      const w1 = Math.min((luka - pH - odst - 4 - 2 * o1) / AF, W * 0.72, 520),
        w2 = Math.min((luka - 4 - 2 * o2) / AF, (W - 2 * MG - pW - odstO) / (KX * 0.46 + 0.56), 520);
      const k =
        w2 > w1 * 1.25
          ? { x: (W - (w2 * (KX * 0.46 + 0.56) + odstO + pW)) / 2 + w2 * KX * 0.46, y: cy, w: w2, war: "o" as const }
          : { x: W / 2, y: g0 + (luka - (w1 * AF + odst + pH)) / 2 + (w1 * AF) / 2, w: w1, war: "p" as const };
      return k.w >= 110 && wolne(k.x, k.y, k.w, k.war, rr, poz) ? ustaw(k, rr) : null;
    };
    if (srodek) best = wLuce(0);
    const pref = srodek ? { x: W / 2, y: (dol + gora) / 2 } : { x: (prawo + W) / 2, y: (r1.y0 + r3.y1) / 2 },
      wMax = srodek ? Math.min(W * 0.72, 520) : Math.min(560, W * 0.34);
    for (let poz = 0; poz < 3 && !best; poz++) best = szukaj(pref, rr, poz, wMax);
    if (!best && b.height > H + 8) {
      HS = b.height;
      best = (srodek && wLuce(2)) || szukaj(pref, rr, 2, wMax);
    }
    best ??= ustaw({ x: W / 2 - (pW + odst) / 2, y: clamp((dol + gora) / 2, GORA + 48, H - MG - 48), w: 96, war: "o" }, rr);

    /* ile wolno odpłynąć, zanim para dotknie napisu, guzika albo podpisu (te, na których i tak leży, nie liczą się) */
    const podR: Prost = { x0: best.lx, y0: best.ly, x1: best.lx + pW, y1: best.ly + pH },
      teksty = [...S.querySelectorAll<HTMLElement>(".kn-h1 .kn-w, .kn-rzad, .kn-akcje .btn")]
        .map((e): Napis => ({ ...prostW(e), waga: e.matches(".kn-w") ? 0.22 : 1 }))
        .filter((r) => r.x1 > r.x0),
      staleR = brzeg.map((r) => ({ x0: r.x0 + G, x1: r.x1 - G, y0: r.y0 ? r.y0 + G : 18, y1: r.y0 ? H - 18 : r.y1 - G }));
    const luzy = (x: number, y: number, w: number) => {
      const r = { x0: x - w * 0.56, x1: x + w * 0.56, y0: y - w * 0.225, y1: y + w * 0.225 },
        px = w * 0.5 + 2,
        o = { wl: 90, wp: 90, wg: 90, wd: 90 };
      for (const q of [...teksty, podR]) {
        if (q.y0 - 6 < r.y1 && q.y1 + 6 > r.y0) {
          if (q.x1 <= r.x0 + 4) o.wl = Math.min(o.wl, r.x0 - q.x1);
          else if (q.x0 >= r.x1 - 4) o.wp = Math.min(o.wp, q.x0 - r.x1);
        }
        if (q.x0 < x + px && q.x1 > x - px) {
          if (q.y1 <= r.y0 + 4) o.wg = Math.min(o.wg, r.y0 - q.y1);
          else if (q.y0 >= r.y1 - 4) o.wd = Math.min(o.wd, q.y0 - r.y1);
        }
      }
      for (const k of ["wl", "wp", "wg", "wd"] as const) o[k] = Math.max(4, o[k] * 0.7);
      return o;
    };
    /* powiększona para: cała na ekranie, jak najbliżej swojego miejsca i jak najmniej na napisach i guzikach; na szerokim ekranie woli
       zajść za wielką literę tytułu niż odjechać daleko od miejsca kliknięcia */
    const [blisko0, tytul] = srodek ? [1, 1] : [1.35, 0.75];
    const lupaDla = (x: number, y: number, w0: number, srodkowa: boolean, blisko = blisko0) => {
      const w = Math.min(srodkowa ? best.w * 1.5 : clamp(w0 * 1.8, best.w * 0.92, best.w * 1.3), W - 42, (H * 0.6) / AF),
        hx = w * 0.53,
        /* pochylona ku widzowi sięga niżej niż przód w pozie postoju */
        hy = w * Math.max(AF / 2, 0.255) + 4,
        krok = 14,
        zakres = w * 0.95;
      let naj = { x: clamp(x, hx + 10, W - hx - 10), y: clamp(y, hy + 10, H - hy - 10), w },
        nk = Infinity;
      for (let cy = Math.max(hy + 10, y - zakres); cy <= Math.min(H - hy - 10, y + zakres); cy += krok)
        for (let cx = Math.max(hx + 10, Math.min(x, W - hx - 10) - zakres); cx <= Math.min(W - hx - 10, Math.max(x, hx + 10) + zakres); cx += krok) {
          const r = { x0: cx - hx, x1: cx + hx, y0: cy - hy, y1: cy + hy },
            /* własny podpis środkowej pary liczy się słabiej: lepiej nachodzi na niego niż na napisy. Na telefonie powiększona jest nad
               napisami, ale stałe przyciski dalej by ją zasłoniły, więc liczą się mocniej */
            zak = (teksty.reduce((s, q) => s + wspolne(r, q) * (q.waga < 1 ? tytul : 1), 0) + staleR.reduce((s, q) => s + wspolne(r, q), 0) * (SCENA ? 4 : 1) + wspolne(r, podR) * (srodkowa ? 0.6 : 1)) / (4 * hx * hy),
            k = zak * 4 + (Math.hypot(cx - x, cy - y) / w) * blisko;
          if (k < nk) {
            nk = k;
            naj = { x: cx, y: cy, w };
          }
        }
      return naj;
    };
    const s0: Miejsce = { x: best.x, y: best.y, w: best.w, z: 1, tilt: 0, kat: 0, kol: 1, blur: 0, op: 1, kon: 1, ...luzy(best.x, best.y, best.w), chwyt: true, lupa: lupaDla(best.x, best.y, best.w, true) };
    const zajete: Prost[] = [
      ...wszystko,
      { x0: best.x - best.w * 0.72, y0: best.y - (best.w * AF) / 2 - 14, x1: best.x + best.w * 0.72, y1: best.y + (best.w * AF) / 2 + 14 },
      { x0: best.lx - 14, y0: best.ly - 10, x1: best.lx + pW + 14, y1: best.ly + pH + 14 },
    ];
    const sloty = [s0];
    for (const [fx, fy, sv, gl, tilt, kat] of srodek ? MIEJSCA.waski : MIEJSCA.szeroki) {
      const cel = { x: fx * W, y: fy * H, w: Math.min(sv * vmin, best.w * (srodek ? 0.9 : 1)) };
      const f = srodek ? null : dopasuj(cel, zajete, W, H) || dopasuj(cel, zajete, W, H, 3);
      /* para bez wolnego pola leży za napisami: miękka i bledsza, jak na wąskim */
      const s: Miejsce = { ...(f ?? cel), z: gl, tilt, kat: mniej ? 0 : kat > 180 ? kat - 360 : kat, kol: 0, ...glebia(f ? gl : Math.min(gl, 0.3), srodek || !f, (f ?? cel).w), wl: 0, wp: 0, wg: 0, wd: 0, chwyt: false, lupa: { ...cel } };
      /* wąsko: pary przy krawędziach odsuwają się na zewnątrz, a gdy to za mało, także w pionie, póki nie leżą na napisach,
         środkowej parze ani podpisie (widać co najmniej ćwierć przodu) */
      if (srodek) {
        const kier = s.x < W / 2 ? -1 : 1,
          wolne1 = (x: number, y: number) => ![...przeszkody, ...zajete.slice(wszystko.length)].some((p) => zachodzi(zasieg(x, y, s.w, -12), p));
        szukanie: for (let d = 0; d <= H * 0.2; d += 8)
          for (const y of d ? [s.y + d, s.y - d] : [s.y])
            for (let x = s.x; kier < 0 ? x > -s.w * 0.28 : x < W + s.w * 0.28; x += kier * 4)
              if (wolne1(x, y)) {
                s.x = x;
                s.y = y;
                break szukanie;
              }
      }
      const hF = s.w * AF,
        u = { x0: s.x - s.w * 0.56, y0: s.y - hF / 2, x1: s.x + s.w * 0.56, y1: s.y + hF / 2 };
      s.chwyt = u.x1 > 24 && u.x0 < W - 24 && u.y0 < H - 20;
      Object.assign(s, luzy(s.x, s.y, s.w));
      s.lupa = lupaDla(s.x, s.y, s.w, false);
      sloty.push(s);
      if (f || srodek) zajete.push(zasieg(s.x, s.y, s.w, f ? 12 : -8));
    }
    const bok = T3 === "nie" ? [KX, KY] : [K.KADR3, K.KADR3];
    L = { W, H, SW: W, SH: S.clientHeight, wf: best.w, cw: best.w * bok[0], ch: best.w * bok[1], sloty, waski: srodek, teksty, napisy: [...teksty.filter((q) => q.waga === 1), podR], lupa: lupaDla };
    for (const p of P) {
      p.el.style.width = `${L.cw}px`;
      p.el.style.height = `${L.ch}px`;
      p.klucz = "";
      /* nowy układ w trakcie (font, język, okno): para dopływa na poprawione miejsce, zamiast przeskoczyć */
      const s = sloty[p.s],
        V = tor(p, L);
      p.lcel = s.lupa;
      if (!p.ruch) p.a = s.kat;
      if (!mniej && wejscie && czas - wejscie > 2) {
        p.rx.x += p.V.x - V.x;
        p.ry.x += p.V.y - V.y;
        p.rw.x += p.V.w - V.w;
      }
      p.V = V;
    }
    chwyty.forEach((h, i) => {
      const s = sloty[i];
      if (!s) return;
      const hF = s.w * AF,
        sz = i ? 0.56 : 0.5,
        pad = i ? 8 : 10;
      Object.assign(h.style, {
        left: `${s.x - s.w * sz - pad}px`,
        top: `${s.y - hF / 2 - pad - (i ? 0 : 4)}px`,
        width: `${s.w * sz * 2 + 2 * pad}px`,
        height: `${hF + 2 * pad + (i ? 0 : 8)}px`,
        display: s.chwyt ? "block" : "none",
      });
    });
    pod.style.left = `${best.lx}px`;
    pod.style.top = `${best.ly}px`;
    Object.assign(cien.style, {
      left: `${s0.x - s0.w * 0.36}px`,
      top: `${s0.y + (s0.w * AF) / 2 - s0.w * 0.03}px`,
      width: `${s0.w * 0.72}px`,
      height: `${s0.w * 0.07}px`,
    });
  }
  /* podpis układu napisów i stałych przycisków (bez transformacji): gdy się zmieni, układ od nowa */
  const podpisUkladu = () =>
    [
      ...napisy().map((e) => Object.values(prostW(e)).join()),
      `${S.offsetWidth}x${S.offsetHeight}x${pod.offsetWidth}`,
      ...stale().map((e) => [e.offsetLeft, e.offsetWidth, e.offsetHeight].join()),
    ].join("|");
  let ostatniUklad = "",
    ostatniaKontrola = 0;


  /* ---- klatka ---- */
  const bylo = new WeakMap<HTMLElement, Record<string, string>>();
  const styl = (el: HTMLElement, k: "transform" | "opacity" | "filter" | "zIndex" | "display", v: string) => {
    let m = bylo.get(el);
    if (!m) bylo.set(el, (m = {}));
    if (m[k] === v) return;
    m[k] = v;
    el.style[k] = v;
  };
  function klatka(n: number) {
    const dt = t0 ? Math.min(0.05, Math.max(0, (n - t0) / 1000)) : 1 / 60;
    /* sprzęt nie nadąża (seria długich klatek): modele w mniejszej gęstości, na komputerze raz, na wspólnym płótnie do dwóch razy.
       Pierwsze 2 s się nie liczą: strona jeszcze się wczytuje i tnie z innych powodów, a ostrość spadłaby na stałe */
    if (GL && stopien < (SCENA ? 2 : 1) && P[nr].od3 > 2) {
      wolne = t0 && n - t0 > (SCENA && !stopien ? 30 : 40) && n - t0 < 250 ? wolne + 1 : Math.max(0, wolne - 0.5);
      if (wolne >= 25) {
        wolne = 0;
        stopien++;
        if (!SCENA) GL.ustawGestosc(1);
      }
    }
    t0 = n;
    czas += dt;
    if (!gotowe || !L) return;
    if (chceWejsc) zacznij();
    /* start 3D zatrzymuje obraz na moment (karta składa program): dopiero gdy hero już stoi, nigdy w czasie wejścia */
    if (T3 === "start" && wejscie && czas - wejscie > 1.3) void wczytaj3();
    /* odczyt układu nigdy w czasie ruchu: wymuszałby przeliczenie strony w jego środku */
    if (czas - ostatniaKontrola > 0.8 && !drag && !P.some((p) => p.ruch || zabawa(p))) {
      ostatniaKontrola = czas;
      if (podpisUkladu() !== ostatniUklad) uklad();
    }
    const l = L;
    if (czas - ostatniaPompa > 0.25 && T3 !== "tak" && P.some((p) => p.ruch)) {
      ostatniaPompa = czas;
      pompa();
    }
    /* po każdej pauzie i zabawie zamiana najwcześniej po PO_PAUZIE, a nie od razu */
    const pz = pauza() || P.some(zabawa);
    if (pz) bylaPauza = true;
    else if (bylaPauza) {
      bylaPauza = false;
      poPauzie();
    }
    if (!pz && !P.some((p) => p.ruch)) {
      zegar += dt;
      if (zegar >= K.CZAS && gotowaNastepna()) zamien(P[nast()], P[nr]);
    }
    /* przewinięcie i okno z pomiaru wspólnej klatki: klatka karuzeli tylko pisze */
    const ok = okno(),
      sc = clamp(przewiniecie() / ok.h, 0, 1.5),
      we = wejscie ? czas - wejscie : -1,
      vmin = Math.min(ok.w, ok.h) / 100,
      niesiona = drag?.nies ? drag.p : null,
      /* paralaksa bliskiej pary (px) i dryf; na telefonie mniej, ale wciąż widać różnicę głębi */
      AX = clamp(10 + l.W * 0.022, 24, 36),
      AY = AX * 0.6,
      DR = clamp(vmin * 0.75, 4, 8);
    if (!drag && !dotyk) {
      dojdz(kuX, wsk.x, 4, dt);
      dojdz(kuY, wsk.y, 4, dt);
    }
    let srodkowa: Para | null = null,
      lupy = 0;
    let duza: Para | null = null;
    for (const p of P)
      if (p.lup.x > lupy) {
        lupy = p.lup.x;
        duza = p;
      }
    const doRysowania: Para[] = [],
      naScene: (ParaSceny & { zi: number })[] = [];
    for (const p of P) {
      if (T3 === "tak" && p.gl < 1 && !p.ruch && GL?.ma(p.m.id)) p.gl = Math.min(1, p.gl + dt / 0.45);
      if (p.s === 0) srodkowa = p;
      const trzyma = drag?.p === p,
        byloV = p.V,
        V = tor(p, l);
      p.V = V;
      const pred = p.ruch && dt ? 1 / dt : 0;
      p.vx = (V.x - byloV.x) * pred;
      p.vy = (V.y - byloV.y) * pred;
      p.vw = (V.w - byloV.w) * pred;
      for (const s of [p.rx, p.ry, p.rw]) dojdz(s, 0, OM.RESZTA, dt);

      /* ---- życie: własny zegar pary zwalnia do zera, gdy ktoś ją trzyma ---- */
      p.wol += ((trzyma || p.tryb === "drag" ? 0 : 1) - p.wol) * (1 - Math.exp(-dt * (trzyma ? 14 : 2.5)));
      p.t += dt * p.wol;
      /* ktoś ją rusza, zanim model całkiem zastąpił zdjęcie: bez dwóch póz naraz */
      if (p.gl > 0 && p.tryb !== "spoczynek") p.gl = 1;
      if (p.gl >= 1) p.od3 += dt;
      const t = p.t * DWA,
        i = p.i,
        g = waga(V.z),
        zywa = (mniej ? 0 : 1) * mix(0.4, 1, V.z) * (1 - 0.45 * V.kol),
        sin = (okres: number, faza: number) => Math.sin(t / okres + faza);
      const kol = mniej ? 0 : ss(0, 3.5, p.od3) * RAD;
      p.bo = V.kat * RAD;
      p.bp = 0;
      if (kol) {
        /* bok: kilka stopni w swoim rytmie; środek: szerokie, wolne kołysanie i lekki skręt za kursorem */
        const boczna = mix(2.4, 5, V.z),
          sr = V.kol;
        p.bo += kol * (mix(boczna * sin(12 + i * 1.6, i * 1.7), 15 * sin(13, 0) + 4 * sin(5.1, 1) - 4 * Math.sin(1), sr) + kuX.x * 5 * sr);
        p.bp += kol * (mix(boczna * 0.45 * sin(9.4 + i, i * 0.9), 5.5 * sin(9.4, 0), sr) + kuY.x * 5 * sr);
      }
      p.b = obrotnica(p.bo, p.bp);
      obracaj(p, dt);
      p.q = razy(p.d, p.b);

      /* ---- paralaksa: daleka para rusza się mało i z opóźnieniem, bliska dużo i od razu; trzymana stoi pod ręką ---- */
      if (!mniej && !trzyma) {
        const om = mix(2.2, 8, g) * (wsk.wraca ? 0.6 : 1);
        dojdz(p.px, wsk.x, om, dt);
        dojdz(p.py, wsk.y, om, dt);
      } else p.px.v = p.py.v = 0;
      dojdz(p.ps, sc, mix(5, 18, g), dt);
      const zywo = mniej ? 0 : 1;
      p.par[0] = -p.px.x * AX * g * zywo;
      p.par[1] = (-p.py.x * AY * g + p.ps.x * l.H * mix(0.07, -0.16, g)) * zywo;
      /* osobne granice: paralaksa dociśnięta do brzegu nie zatrzymuje dryfu */
      const wolno = (d: number, mniejsze: number, wieksze: number, ile: number) => granica(d, Math.max(2.5, (d < 0 ? mniejsze : wieksze) * ile)),
        dx = wolno(p.par[0], V.wl, V.wp, 0.65) + wolno(DR * 0.75 * zywa * sin(9.5 + i * 1.3, i * 1.9), V.wl, V.wp, 0.45),
        dy = wolno(p.par[1], V.wg, V.wd, mix(0.65, 1.15, clamp(p.ps.x * 3))) + wolno(DR * zywa * sin(7.6 + i * 1.1, i * 2.3), V.wg, V.wd, 0.45);

      /* ---- para ustępuje niesionej ---- */
      let uxC = 0,
        uyC = 0;
      if (niesiona && niesiona !== p && !mniej) {
        const vx = V.x - niesiona.X,
          vy = V.y - niesiona.Y,
          od = Math.hypot(vx, vy * 1.6) || 1,
          m = Math.min(60, 0.45 * V.w) * (1 - ss(0.2, 1.05, od / ((V.w + niesiona.W) / 2)));
        uxC = (vx / od) * m;
        uyC = ((vy * 1.6) / od) * m * 0.8;
      }
      dojdz(p.ux, uxC, 7, dt);
      dojdz(p.uy, uyC, 7, dt);

      /* ---- wejście: boczne pary wyłaniają się z mgły kaskadą, środek podjeżdża z dołu ---- */
      const opz = p.s === 0 ? 0.15 : 0.25 + p.s * 0.09,
        ew = we < 0 ? 0 : mniej ? 1 : wyhamuj(clamp((we - opz) / 1.2));

      /* ---- powiększenie ---- */
      if (p.lupCel && !trzyma && czas > Math.max(p.lupDo, p.tryb === "luz" ? p.qt + K.SPOKOJ : 0)) zwin(p);
      if (mniej) {
        /* bez ruchu: para przygasa, zmienia wielkość i wraca */
        p.zan = clamp(p.zan + (p.lup.x === p.lupCel ? -dt / 0.26 : dt / 0.16));
        if (p.zan >= 1) p.lup.x = p.lupCel;
      } else if (p.lupCel) {
        const cel = p.lcel;
        dojdz(p.lup, 1, OM.LUPA, dt);
        dojdz(p.lx, cel.x, 9, dt);
        dojdz(p.ly, cel.y, 9, dt);
        dojdz(p.lw, cel.w, 9, dt);
      } else if (p.lup.x) {
        dojdzMiekko(p.lup, 0, OM.ZWIJ, dt);
        if (stoi(p.lup, 0, 0.0006)) p.lup = ruch();
      }
      const Z = p.lup.x;
      dojdz(p.un, p.unCel, p.unCel === 1 ? OM.NIES : 7, dt);
      const un = p.un.x;

      /* ---- położenie i wielkość ---- */
      let X = V.x + p.rx.x + dx + p.ux.x,
        Y = V.y + p.ry.x + dy + p.uy.x + (1 - ew) * (p.s === 0 ? 60 : 24);
      if (drag && trzyma && p.nies) {
        /* niesiona idzie za wskaźnikiem; gdy ktoś ją puści, zostaje różnica, która potem wygasa */
        dojdz(p.nx, drag.hx - drag.ox - X, OM.NIES, dt);
        dojdz(p.ny, drag.hy - drag.oy - Y, OM.NIES, dt);
      }
      X = mix(X + p.nx.x, p.lx.x + dx * 0.3, Z);
      Y = mix(Y + p.ny.x, p.ly.x + dy * 0.3, Z) - 7 * un * (1 - Z);
      /* pod kursorem i w dłoni (także pod palcem) boczna para jest ostra i odrobinę większa */
      p.hov += (((hovS === p.s || p.tryb === "drag") && p.s && !p.ruch && !mniej ? 1 : 0) - p.hov) * (1 - Math.exp(-dt * 9));
      const w0 = (V.w + p.rw.x) * (1 + 0.035 * p.hov),
        W = Math.max(8, mix(mix(w0, Math.max(w0, l.wf * 0.6) * 1.07, un), p.lw.x, Z)),
        sk = W / l.wf;
      dojdz(p.prost, p.tryb === "drag" || p.tryb === "luz" || p.tryb === "klawisz" || p.nies ? 1 : 0, p.tryb === "drag" || p.nies ? 8 : 3.5, dt);
      const tilt = (V.tilt + (mniej ? 0 : 1.5 * zywa * sin(11 + i, i))) * (1 - Z) * (1 - p.prost.x);
      p.X = X;
      p.Y = Y;
      p.W = W;
      p.tilt = tilt;
      /* model na wspólnym płótnie: element pary ze zdjęciem jest schowany, więc nie ma czego ustawiać */
      const naPlotnie = SCENA && T3 === "tak" && p.gl >= 1;
      if (!naPlotnie) styl(p.el, "transform", `translate3d(${(X - l.cw / 2).toFixed(2)}px,${(Y - l.ch / 2).toFixed(2)}px,0) scale(${sk.toFixed(5)}) rotate(${tilt.toFixed(3)}deg)`);

      /* ---- krycie, rozmycie, warstwa ---- */
      p.jest += ((w3(p) || p.m.Z.k.some(jestObraz) ? 1 : 0) - p.jest) * (mniej ? 1 : 1 - Math.exp(-dt * 6));
      const blisko = Math.max(Z, un);
      const opGlebi = mix(V.op, 1, blisko);
      let op = ew * p.jest;
      const lot = p.ruch,
        /* jak daleko od swojego miejsca (bez paralaksy i dryfu) */
        daleko = ss(40, 220, Math.hypot(X - dx - V.x, Y - dy - V.y)),
        wraca = !p.lupCel && (p.tryb === "powrot" || Z > 0.002);
      if (lot && mniej) {
        const u = clamp((czas - lot.t0) / lot.dl);
        op *= u < 0.4 ? 1 - u / 0.4 : (u - 0.4) / 0.6;
      } else {
        /* pod napisami para w drodze (lot, powrót z daleka) jest bledsza, żeby litery zostały czytelne; miękko, także gdy zawróci w pół drogi */
        const droga = lot ? ss(0, 0.5, Math.sin(Math.PI * LOT((czas - lot.t0) / lot.dl))) : wraca ? daleko : 0;
        let cel = 0;
        if (droga > 0) {
          const r = przodem(X, Y, W);
          cel = droga * ss(0, 0.45, l.teksty.reduce((s, q) => s + wspolne(r, q) * q.waga, 0) / (W * W * 0.42));
        }
        dojdz(p.nap, cel, 15, dt);
        op *= 1 - 0.45 * p.nap.x * (1 - blisko);
      }
      if (p.zan) op *= 1 - 0.85 * ss(0, 1, p.zan);
      /* gdy jedna para jest powiększona, reszta schodzi na drugi plan, a ta pod nią prawie znika */
      const pole = SCENA ? zasieg : przodem,
        pod1 = duza && duza !== p ? wspolne(pole(X, Y, W), pole(duza.X, duza.Y, duza.W)) / (W * W * 0.42) : 0;
      /* na telefonie para, która choć trochę wchodzi pod powiększoną, znika całkiem i od razu: blady kontur obok wyglądał jak powidok */
      dojdz(p.tlo, Math.max(0, (SCENA ? ss(0, 0.7, lupy) : lupy) - Z) * mix(0.55, SCENA ? 1 : 0.86, ss(0, SCENA ? 0.04 : 0.4, pod1)), mniej ? 10 : 14, dt);
      op *= 1 - p.tlo.x;
      if (!naPlotnie) styl(p.el, "opacity", (op * opGlebi).toFixed(3));
      /* rozmycie tylko samej pary, w jej skali, żeby na ekranie miało tyle pikseli, ile w tabeli */
      const bl = (V.blur * (1 - 0.65 * p.hov) * (1 - blisko) + (1 - ew) * 10) / sk,
        kon = mix(mix(V.kon, 1, p.hov), 1, blisko);
      const f = SCENA
        ? "" /* na telefonie bez filtrów: głębię daje mgła na wspólnym płótnie */
        : (bl > 0.2 ? `blur(${bl.toFixed(2)}px)` : "") +
        (kon < 0.995 ? ` contrast(${kon.toFixed(3)}) saturate(${mix(0.82, 1, (kon - 0.8) / 0.2).toFixed(3)}) brightness(${(1 + (1 - kon) * 0.22).toFixed(3)})` : "") +
        (un > 0.02 ? ` drop-shadow(0 ${((20 * un) / sk).toFixed(1)}px ${((16 * un) / sk).toFixed(1)}px rgb(40 34 28 / ${(0.34 * un).toFixed(3)}))` : "");
      styl(p.el, "filter", f.trim() || "none");
      ustawPoziom(p);
      /* komputer, jak telefon: para w dłoni, obracana, niesiona i powiększona jest w całości nad napisami i podpisem, nic jej nie
         kroi. Zmiany strony nie widać, bo wtedy pod napisami jest wymazana: odsłania się, gdy para rośnie, unosi się, obraca albo
         odchodzi ze swojego miejsca, i znów chowa, zanim stanie u siebie w swojej pozie (tylko model 3D, zdjęcia zostają pod napisami) */
      const reka = !p.ruch && w3(p) && (p.tryb === "drag" || p.tryb === "luz" || p.tryb === "klawisz" || p.tryb === "powrot"),
        nad = !SCENA && T3 === "tak" && !!GL && p.gl > 0 && !p.ruch && zabawa(p),
        gra = Math.max(reka ? ss(0.08, 0.4, katMiedzy(p.q, p.b)) : 0, ss(0.02, 0.3, Z), ss(0.02, 0.4, un), daleko);
      styl(p.el, "zIndex", String(nad ? (p.zi >= 8 ? 17 : 16) : p.zi));
      /* środek ze zdjęć: lekki przechył za kursorem, jak trzymana w dłoni */
      styl(p.cv, "transform", T3 === "nie" && p.s === 0 && !p.ruch && !mniej ? `perspective(900px) rotateX(${(kuY.x * -5).toFixed(2)}deg) rotateY(${(kuX.x * 4).toFixed(2)}deg)` : "none");
      /* w drodze i z dala od swojego miejsca para przechodzi pod napisami cała, tylko bledsza */
      dojdz(p.ods, p.ruch ? 0 : nad ? 1 - gra : Math.max(p.s === 0 && !p.nies ? 1 : 0, Z * 0.85) * (p.lupCel ? 1 : 1 - daleko), 9, dt);
      if (p.am < 1) p.am = p.ruch ? (mniej ? (p.ruch.po ? 1 : 0) : ss(0.25, 0.75, LOT((czas - p.ruch.t0) / p.ruch.dl))) : 1;

      /* ---- uchwyt jedzie z parą, więc klika się i łapie to, co widać ---- */
      const h = chwyty[p.s],
        m = l.sloty[p.s],
        hk = W / m.w;
      styl(h, "transform", Math.abs(X - m.x) + Math.abs(Y - m.y) < 4 && Math.abs(hk - 1) < 0.05 ? "none" : `translate(${(X - m.x).toFixed(1)}px,${(Y - m.y).toFixed(1)}px) scale(${hk.toFixed(3)})`);
      styl(h, "zIndex", p.zi >= 7 ? "13" : "12");

      if (SCENA) {
        /* zdjęcie stoi pod wspólnym płótnem, aż model całkiem je zastąpi; potem jego warstwa i pamięć znikają */
        styl(p.el, "display", naPlotnie ? "none" : "");
        if (naPlotnie) {
          if (p.cv.width) p.cv.width = p.cv.height = 0;
        } else {
          p.r = gestoscPary(p, l);
          rysuj(p, l);
        }
        if (T3 === "tak" && p.gl > 0) naScene.push({ id: p.m.id, q: p.q, x: X, y: Y, w: W, tilt, krycie: op * p.gl, mgla: 1 - opGlebi * kon, zi: p.zi });
        continue;
      }
      /* ---- płótno: większa gęstość od razu, mniejsza dopiero po chwili spokoju ---- */
      const r = gestoscPary(p, l);
      if (r < p.r) p.rt += dt;
      else p.rt = 0;
      if (r > p.r || p.rt > 0.5) p.r = r;
      if (w3(p) && spoczywa(p) && p.klucz === klucz3(p)) {
        if (roznica(p) >= 0.45) doRysowania.push(p);
      } else rysuj(p, l);
    }
    if (naScene.length && GL) {
      naScene.sort((a, b) => a.zi - b.zi);
      GL.scena(naScene, l.SW, l.SH, gestScena(l));
      ostScena = naScene;
      odpoczywa = false;
      /* para w dłoni i powiększona jest bliżej widza niż napisy i podpis, więc nic jej nie kroi; w locie pary idą pod napisami */
      styl(E.scena, "zIndex", !P.some((p) => p.ruch) && P.some(zabawa) ? "16" : "9");
    }
    /* boczne w spoczynku: najwyżej dwie na klatkę, najpierw ta, której ruch najbardziej widać */
    if (doRysowania.length > 1) doRysowania.sort((a, b) => roznica(b) - roznica(a));
    for (const p of doRysowania.slice(0, stopien ? 1 : 2)) rysuj(p, l);

    if (srodkowa) {
      const p = srodkowa,
        r = p.ruch,
        u = r ? clamp((czas - r.t0) / r.dl) : 1,
        e = mniej ? u : LOT(u),
        q3 = p.q,
        /* cień: gaśnie w locie, węższy, gdy para stoi bokiem; uniesiona albo przechylona odrywa się od podłoża */
        pion = ss(0.35, 0.97, 1 - 2 * (q3[0] ** 2 + q3[2] ** 2)),
        bok = Math.hypot(1 - 2 * (q3[1] ** 2 + q3[2] ** 2), 2 * (q3[0] * q3[1] + q3[2] * q3[3])),
        stoiTu = ss(0.72, 1, e) * (1 - clamp(p.un.x)) * (1 - p.lup.x) * (1 - ss(10, 120, Math.hypot(p.nx.x, p.ny.x))),
        ew = we < 0 ? 0 : mniej ? 1 : wyhamuj(clamp((we - 0.3) / 1.2));
      dojdz(cienK, stoiTu * (0.55 + 0.45 * bok) * pion, 11, dt);
      styl(cien, "opacity", (ew * p.jest * cienK.x * clamp(1 - sc) * (1 - p.tlo.x)).toFixed(3));
      styl(cien, "transform", `translate(${(p.par[0] * 0.8).toFixed(1)}px,${(-sc * 50).toFixed(1)}px) scaleX(${(0.45 + 0.55 * bok).toFixed(3)})`);
      styl(pod, "transform", `translateY(${(-sc * 50 + (1 - ew) * 20).toFixed(1)}px)`);
      /* podpis jest zawsze przy swojej parze: na czas lotu znika i wraca z nią, chyba że ktoś go właśnie używa */
      podW += ((r && !nad && !fokus ? ss(0.8, 0.985, e) : 1) - podW) * (1 - Math.exp(-dt * 11));
      /* obrócona para przechodzi nad podpisem: on schodzi na drugi plan i wraca razem z nią albo gdy ktoś na niego najedzie */
      podO += ((T3 === "tak" && !fokus && !(nad && hovS < 0) ? ss(0.2, 0.7, katMiedzy(p.q, p.b)) * (1 - p.lup.x) : 0) - podO) * (1 - Math.exp(-dt * 16));
      styl(pod, "opacity", (ew * podW * (1 - 0.72 * podO)).toFixed(3));
      if (czekaPodpis && (podW < 0.1 || !r)) wpiszPodpis();
    }
  }

  /* ---- wskaźnik: ruch obraca, nieruchome przytrzymanie unosi i niesie, kliknięcie powiększa ---- */
  type Punkt = { clientX: number; clientY: number };
  const wHero = (e: Punkt): [number, number] => {
    const b = S.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };
  function niesZacznij() {
    const d = drag,
      p = d?.p;
    if (!d || !p || d.nies || p.tryb === "drag") return;
    clearTimeout(d.przytrzymaj);
    if (p.lupCel) zwin(p);
    d.nies = p.nies = true;
    d.ox = d.hx - p.X;
    d.oy = d.hy - p.Y;
    p.nx.v = p.ny.v = 0;
    p.unCel = 1;
    p.tryb = "luz";
    if (d.typ !== "mouse") navigator.vibrate?.(12);
  }
  /* palec dotknął; dalej prowadzą go zdarzenia dotyku (niżej), a mysz i pióro zdarzenia pointer */
  function dol(e: PointerEvent, s: number) {
    const p = paraW(s),
      el = chwyty[s];
    if (!gotowe || drag || e.button > 0 || !p) return;
    const [hx, hy] = wHero(e);
    const d: Ciag = { id: e.pointerId, el, p, x: e.clientX, y: e.clientY, hx, hy, ox: 0, oy: 0, lx: e.clientX, ly: e.clientY, lt: e.timeStamp, ts: e.timeStamp, ruch: 0, typ: e.pointerType, nies: false, zlapany: false, oddany: false, tid: null };
    drag = d;
    if (p.tryb === "powrot" || p.tryb === "luz" || p.tryb === "klawisz") {
      /* złapana w rozpędzie albo w powrocie staje pod ręką; lot na miejsce trwa dalej */
      p.tryb = "luz";
      p.wo = p.wp = 0;
      p.nx.v = p.ny.v = 0;
    }
    if (d.typ !== "touch")
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* wskaźnik już puszczony */
      }
    el.classList.add("ciagnie");
    /* palcem: zwykły ruch w pionie przewija stronę, w bok albo po krótkim przytrzymaniu obraca. Przenosi dopiero długie, całkiem
       nieruchome przytrzymanie: para najpierw lekko się unosi, potem daje się nieść. Bez 3D nie ma czego obracać, więc szybciej */
    const szybciej = w3(p) ? 0 : 400;
    d.przytrzymaj = setTimeout(() => {
      if (drag !== d) return;
      d.zlapany = true;
      d.przytrzymaj = setTimeout(
        () => {
          if (drag !== d || p.tryb === "drag") return;
          p.unCel = 0.4;
          d.przytrzymaj = setTimeout(() => drag === d && niesZacznij(), K.NIES - K.UNIES - szybciej * 0.6);
        },
        K.UNIES - K.ZLAP - szybciej * 0.4,
      );
    }, K.ZLAP);
  }
  /** czas: chwila zdarzenia; mozna: przeglądarka pozwala jeszcze zatrzymać przewijanie */
  function ruchWsk(d: Ciag, e: Punkt, czasE: number, mozna = true) {
    const p = d.p,
      palec = d.typ !== "mouse",
      dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    if (d.oddany) return;
    [d.hx, d.hy] = wHero(e);
    d.ruch = Math.max(d.ruch, Math.hypot(dx, dy));
    if (d.nies) return;
    if (!w3(p)) {
      /* zdjęcie się nie obraca: mysz od razu je niesie */
      if (!palec && d.ruch > 10) niesZacznij();
      else if (d.ruch > 10) {
        /* palec ruszył, zanim dało się ją przenieść: strona się przewija */
        clearTimeout(d.przytrzymaj);
        d.zlapany = false;
        p.unCel = 0;
      }
      return;
    }
    const R = Math.max(60, p.W * 0.47);
    if (p.tryb !== "drag") {
      /* liczy się czas palca, a nie zegar zajętej strony, który mógł odliczyć przytrzymanie za wcześnie */
      if (palec && czasE - d.ts < K.ZLAP) d.zlapany = false;
      if (d.ruch < (!palec ? 4 : d.zlapany ? 8 : Math.abs(dx) > Math.abs(dy) ? K.PROG_BOK : K.PROG)) return;
      clearTimeout(d.przytrzymaj);
      p.unCel = 0;
      if (palec && !d.zlapany && (!mozna || Math.abs(dx) < Math.abs(dy) * K.UKOS)) {
        d.oddany = true;
        return;
      }
      d.zlapany = true;
      p.tryb = "drag";
      p.wo = p.wp = 0;
      /* droga sprzed złapania też się liczy, tylko oddaje się miękko: bez skoku i bez zgubionego początku */
      p.dlug = [p.dlug[0] + dx / R, p.dlug[1] + dy / R];
    } else {
      const rx = (e.clientX - d.lx) / R,
        ry = (e.clientY - d.ly) / R,
        s = Math.max(0.004, (czasE - d.lt) / 1000),
        m = 1 - Math.exp(-s / 0.045);
      p.nowy = [p.nowy[0] + rx, p.nowy[1] + ry];
      p.wo = mix(p.wo, rx / s, m);
      p.wp = mix(p.wp, ry / s, m);
    }
    d.lx = e.clientX;
    d.ly = e.clientY;
    d.lt = czasE;
  }
  let ostWsk = -1e4;
  /** puszczony: wskaźnik podniesiony przez człowieka, a nie gest przerwany przez przeglądarkę */
  const pusc = (d: Ciag, czasE: number, puszczony: boolean) => {
    const p = d.p;
    drag = null;
    clearTimeout(d.przytrzymaj);
    d.el.classList.remove("ciagnie");
    p.unCel = 0;
    p.qt = czas;
    if (d.nies) {
      /* odłożona: chwila tam, gdzie jest, potem wraca na swoje miejsce */
      p.nies = false;
      return;
    }
    const stukniecie = puszczony && !d.oddany && d.ruch < (d.typ === "mouse" ? 4 : 10);
    if (p.tryb !== "drag") {
      if (!stukniecie) return;
      if (p.lupCel) zwin(p);
      else powieksz(p);
      return;
    }
    /* krótki rozpęd z ostatniej chwili ruchu: wskaźnik zatrzymany przed puszczeniem nie rzuca parą, a gest przejęty przez
       przeglądarkę (przewijanie strony) tym bardziej */
    const h = puszczony ? Math.exp(-Math.max(0, czasE - d.lt - 40) / 70) : 0;
    p.wo *= h;
    p.wp *= h;
    p.tar = Math.max(K.TARCIE, Math.hypot(p.wo, p.wp) / K.ROZPED);
    p.tryb = "luz";
    /* szybkie stuknięcie, w którym palec lekko drgnął, dalej powiększa */
    if (stukniecie && czasE - d.ts < 300 && !p.lupCel) powieksz(p);
  };
  const poPauzie = () => {
    zegar = Math.min(zegar, K.CZAS - K.PO_PAUZIE);
  };
  const opc = { signal: sygnal },
    bierny = { passive: true, signal: sygnal };
  addEventListener(
    "pointermove",
    (e) => {
      wsk.ost = performance.now();
      if (e.pointerType === "mouse") {
        wsk.x = (e.clientX / innerWidth) * 2 - 1;
        wsk.y = (e.clientY / innerHeight) * 2 - 1;
        wsk.wraca = false;
      } else if (dotyk?.id === e.pointerId) {
        /* palec: liczy się droga od dotknięcia, więc pierwsze dotknięcie niczego nie przesuwa */
        wsk.x = clamp((e.clientX - dotyk.x) / (innerWidth * 0.5), -1, 1);
        wsk.y = clamp((e.clientY - dotyk.y) / (innerHeight * 0.35), -1, 1);
        wsk.wraca = false;
      }
    },
    bierny,
  );
  const doZera = () => {
    wsk.x = wsk.y = 0;
    wsk.wraca = true;
  };
  addEventListener("pointerdown", (e) => e.pointerType !== "mouse" && !dotyk && (dotyk = { id: e.pointerId, x: e.clientX, y: e.clientY }), bierny);
  for (const t of ["pointerup", "pointercancel"] as const)
    addEventListener(
      t,
      (e) => {
        if (dotyk?.id !== e.pointerId) return;
        dotyk = null;
        doZera();
      },
      bierny,
    );
  document.documentElement.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && doZera(), bierny);
  chwyty.forEach((h, s) => {
    h.addEventListener("pointerdown", (e) => dol(e, s), opc);
    h.addEventListener("pointermove", (e) => drag?.id === e.pointerId && drag.tid === null && ruchWsk(drag, e, e.timeStamp), opc);
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"] as const)
      h.addEventListener(
        t,
        (e) => {
          ostWsk = performance.now();
          if (drag?.id === e.pointerId && drag.tid === null) pusc(drag, e.timeStamp, t === "pointerup");
        },
        opc,
      );
    /* palec: od touchstart prowadzą go zdarzenia dotyku. pointercancel (przeglądarka zaczęła przewijać) niczego już nie zrywa,
       a o tym, czy strona się przewinie, decyduje preventDefault od pierwszego ruchu, który należy do pary */
    const moj = (e: TouchEvent) => Array.from(e.changedTouches).find((t) => drag?.el === h && t.identifier === drag.tid);
    const przejmij = (e: TouchEvent) => {
      const d = drag;
      if (!d || d.el !== h || d.tid !== null || d.typ === "mouse") return;
      const z = (t: Touch) => Math.hypot(t.clientX - d.x, t.clientY - d.y);
      d.tid = Array.from(e.changedTouches).sort((a, b) => z(a) - z(b))[0]?.identifier ?? null;
    };
    h.addEventListener("touchstart", przejmij, bierny);
    h.addEventListener(
      "touchmove",
      (e) => {
        przejmij(e); /* touchstart przed pointerdown też nie gubi palca */
        const t = moj(e);
        if (t && drag) ruchWsk(drag, t, e.timeStamp, e.cancelable);
        if (drag?.el === h && drag.zlapany && e.cancelable) e.preventDefault();
      },
      { passive: false, signal: sygnal },
    );
    for (const n of ["touchend", "touchcancel"] as const)
      h.addEventListener(
        n,
        (e) => {
          if (!moj(e) || !drag) return;
          ostWsk = performance.now();
          pusc(drag, e.timeStamp, n === "touchend");
        },
        bierny,
      );
    h.addEventListener(
      "pointerenter",
      (e) => {
        if (e.pointerType !== "mouse") return;
        nad = true;
        hovS = s;
      },
      opc,
    );
    h.addEventListener(
      "pointerleave",
      (e) => {
        if (e.pointerType !== "mouse") return;
        nad = false;
        if (hovS === s) hovS = -1;
        poPauzie();
      },
      opc,
    );
    h.addEventListener("contextmenu", (e) => drag && drag.typ !== "mouse" && e.preventDefault(), opc);
  });
  /* czytnik ekranu i sterowanie głosem klikają bez wskaźnika: wtedy powiększa samo "click" (po prawdziwym stuknięciu zrobił to już pusc) */
  uch.addEventListener(
    "click",
    () => {
      const p = P[nr];
      if (!p || !gotowe || performance.now() - ostWsk < 700) return;
      if (p.lupCel) zwin(p);
      else powieksz(p);
    },
    opc,
  );
  /* klawiatura: na parze strzałki obracają, Enter i spacja powiększają (Zobacz jest zaraz obok); w podpisie strzałki zmieniają parę */
  uch.addEventListener(
    "keydown",
    (e) => {
      const p = P[nr];
      if (!p || !gotowe) return;
      fokus = true; /* fokus z myszy nie zatrzymuje karuzeli, ale od pierwszego klawisza ktoś steruje z klawiatury */
      const kier = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key];
      if (kier && w3(p)) {
        e.preventDefault();
        const od = p.tryb === "klawisz" ? p.cel : p.d;
        celuj(p, razy(obroc(razy(od, p.b), kier[1] * 15 * RAD, kier[0] * 15 * RAD), odwroc(p.b)));
        p.tryb = "klawisz";
        p.qt = czas;
        p.lupDo = Math.max(p.lupDo, czas + K.SPOKOJ);
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        idzO(e.key === "ArrowRight" ? 1 : -1);
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        ostWsk = performance.now(); /* Firefox mimo to wysyła "click" po spacji */
        if (e.repeat) return;
        if (p.lupCel) zwin(p);
        else powieksz(p);
      } else if (e.key === "Escape") {
        zwin(p);
        if (p.tryb === "klawisz") wroc(p);
      }
    },
    opc,
  );
  pod.addEventListener(
    "keydown",
    (e) => {
      fokus = true;
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      idzO(e.key === "ArrowRight" ? 1 : -1);
    },
    opc,
  );
  pod.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && (nad = true), opc);
  pod.addEventListener(
    "pointerleave",
    (e) => {
      if (e.pointerType !== "mouse") return;
      nad = false;
      poPauzie();
    },
    opc,
  );
  for (const el of [uch, pod]) {
    el.addEventListener("focusin", (e) => (fokus = e.target instanceof Element && e.target.matches(":focus-visible")), opc);
    el.addEventListener(
      "focusout",
      () => {
        if (fokus) poPauzie();
        fokus = false;
      },
      opc,
    );
  }
  E.wstecz.addEventListener("click", () => idzO(-1), opc);
  E.dalej.addEventListener("click", () => idzO(1), opc);
  E.zobacz.addEventListener("click", otworz, opc);
  mq.addEventListener(
    "change",
    () => {
      mniej = mq.matches;
      uklad();
      pompa();
    },
    opc,
  );
  /* układ od nowa po zmianie okna i gdy napisy albo podpis zmienią rozmiar (font, język) */
  let rt: ReturnType<typeof setTimeout>;
  const ponownie = () => {
    clearTimeout(rt);
    rt = setTimeout(uklad, 140);
  };
  addEventListener("resize", ponownie, opc);
  const ro = new ResizeObserver(ponownie);
  ro.observe(pod);
  napisy().forEach((e) => ro.observe(e));
  void document.fonts?.ready.then(ponownie);
  let porzadki: ReturnType<typeof setInterval> | undefined;
  const daleko = () => Math.abs(S.getBoundingClientRect().top) > S.clientHeight + 200;
  /* powrót na hero, też skokiem: pary są na płótnie już w tej samej klatce, zanim ruszy pętla */
  if (SCENA)
    addEventListener(
      "scroll",
      () => {
        if (!odpoczywa || !GL || !L || daleko()) return;
        odpoczywa = false;
        GL.scena(ostScena, L.SW, L.SH, gestScena(L));
      },
      bierny,
    );

  /* ---- start ---- */
  async function wczytaj() {
    if (N || sygnal.aborted) return;
    /* schemat (zod) przychodzi razem z danymi, nie w pierwszej paczce strony */
    const [r, { KaruzelaS }] = await Promise.all([fetch(`${KATALOG}karuzela.json`, { signal: sygnal }), import("./schematy")]);
    if (!r.ok) throw new Error("Brak karuzela.json");
    const J = KaruzelaS.parse(await r.json()).modele.slice(0, E.pary.length);
    if (sygnal.aborted || N) return;
    const fw = (e: (typeof J)[number]) => e.przod[2] - e.przod[0];
    KX = Math.max(...J.map((e) => e.pelny.kadr[0] / fw(e)));
    KY = Math.max(...J.map((e) => e.pelny.kadr[1] / fw(e)));
    AF = Math.max(...J.map((e) => (e.przod[3] - e.przod[1]) / fw(e))) * 1.04;
    N = J.length;
    uklad();
    const wf = (L as Uklad | null)?.wf ?? 400;
    M = J.map((e, i) => {
      const q = e.lekki.kadr[0] / e.pelny.kadr[0],
        /* jeden zestaw na całą wizytę: pełny tylko wtedy, gdy lekki byłby na środku wyraźnie powiększany */
        pelny = !TEL && !oszczednie && wf * gest() > fw(e) * q * 1.3,
        src = pelny ? e.pelny : e.lekki,
        co = TEL ? 2 : 1,
        kl = src.klatki.filter((_, k) => k % co === 0);
      return {
        i,
        id: e.id,
        nazwa: e.nazwa,
        cena: e.cena,
        fw: fw(e),
        os: e.os,
        Z: { krok: src.krok * co, q: pelny ? 1 : q, n: kl.length, kl, k: kl.map((f): Stan => (f ? undefined : 0)), b: kl.map(() => null), pr: kl.map(() => 0) },
      };
    });
    const l = L as Uklad | null;
    if (!l) throw new Error("Brak układu karuzeli");
    P = M.map((m, i) => {
      const el = E.pary[i],
        cv = el.querySelector("canvas"),
        c = cv?.getContext("2d");
      if (!cv || !c) throw new Error("Brak płótna");
      const s = l.sloty[i];
      return {
        i,
        m,
        el,
        cv,
        c,
        s: i,
        V: { ...s },
        vx: 0,
        vy: 0,
        vw: 0,
        rx: ruch(),
        ry: ruch(),
        rw: ruch(),
        ruch: null,
        tryb: "spoczynek",
        d: PROSTO,
        om: [0, 0, 0],
        zw: [ruch(), ruch(), ruch()],
        cel: PROSTO,
        wo: 0,
        wp: 0,
        tar: K.TARCIE,
        nowy: [0, 0],
        dlug: [0, 0],
        strona: 0,
        nx: ruch(),
        ny: ruch(),
        ux: ruch(),
        uy: ruch(),
        qt: 0,
        t: 0,
        wol: 1,
        od3: 0,
        lup: ruch(),
        lupCel: 0,
        lupDo: 0,
        lx: ruch(),
        ly: ruch(),
        lw: ruch(),
        lcel: s.lupa,
        nap: ruch(),
        zan: 0,
        tlo: ruch(),
        un: ruch(),
        unCel: 0,
        nies: false,
        px: ruch(),
        py: ruch(),
        ps: ruch(),
        par: [0, 0],
        bo: 0,
        bp: 0,
        b: PROSTO,
        q: PROSTO,
        qn: PROSTO,
        prost: ruch(),
        ods: ruch(i ? 0 : 1),
        a: s.kat,
        a0: s.kat,
        am: 1,
        gl: 0,
        klucz: "",
        X: s.x,
        Y: s.y,
        W: s.w,
        tilt: s.tilt,
        r: 0,
        rt: 0,
        zi: i ? 3 : 6,
        hov: 0,
        jest: 0,
      };
    });
    nr = 0;
    uklad();
    podpis(false);
    pompa();
    /* gotowe, gdy jest przód środkowej pary; bez limitu czasu: na wolnej sieci karuzela pojawi się później */
    const Z = M[0].Z;
    while (!jestObraz(Z.k[0]) && !(Z.k[0] === 0 && Z.k.some(jestObraz))) {
      if (sygnal.aborted) return;
      await czekaj(60);
    }
    gotowe = true;
    porzadki = setInterval(() => {
      sprzataj();
      pompa();
      /* hero daleko poza ekranem: wspólne płótno oddaje pamięć, wróci z pierwszą klatką */
      if (SCENA && GL && !odpoczywa && performance.now() - t0 > 1500 && daleko()) {
        GL.odpocznij();
        odpoczywa = true;
      }
    }, 2500);
    if (sygnal.aborted) clearInterval(porzadki);
  }
  /* ---- 3D: renderer i modele, środkowa pierwsza; każda para przechodzi ze zdjęcia na model osobno ---- */
  function naZdjecia() {
    T3 = "nie";
    GL?.zniszcz();
    GL = null;
    plotno?.remove();
    plotno = null;
    for (const p of P) {
      p.gl = 0;
      p.klucz = "";
      p.tryb = "spoczynek";
      p.ruch = null;
      p.d = PROSTO;
      p.od3 = 0;
      p.a = p.a0 = katSpoczynku(p);
      p.am = 1;
    }
    uklad();
    podpis(false);
    pompa();
  }
  let powrot3: ReturnType<typeof setTimeout> | undefined;
  const zNowu3 = () => {
    if (sygnal.aborted) return;
    T3 = "start";
    uklad();
    podpis(false);
  };
  async function wczytaj3() {
    T3 = "czeka";
    try {
      const { stworzOkularyGL } = await import("./okulary-gl");
      if (sygnal.aborted) return;
      if (SCENA) {
        plotno?.remove();
        plotno = E.scena.appendChild(document.createElement("canvas"));
      }
      const g = stworzOkularyGL(
        () => {
          if (sygnal.aborted) return;
          naZdjecia();
          /* telefon zabrał kartę graficzną (pamięć, uśpienie): chwila ze zdjęciami i najwyżej dwa powroty do 3D */
          if (utraty++ < 2) powrot3 = setTimeout(zNowu3, 3000);
        },
        sygnal,
        plotno ?? undefined,
      );
      if (!g) throw new Error("brak WebGL");
      GL = g;
      g.ustawGestosc(zapas());
      await g.wczytaj(P[nr].m.id);
      if (GL === g) T3 = "tak";
      /* reszta po kolei, od największych miejsc (sloty idą od najważniejszego): każda widoczna para szybciej dostaje model,
         a na słabej sieci pięć modeli nie dzieli łącza naraz i nie wgrywa się w jednym długim zadaniu */
      for (const p of P.filter((p) => !g.ma(p.m.id)).sort((a, b) => a.s - b.s)) {
        if (sygnal.aborted || GL !== g) return;
        await g.wczytaj(p.m.id);
      }
    } catch (e) {
      if (sygnal.aborted) return;
      console.warn("Hero ze zdjęciami:", e instanceof Error ? e.message : e);
      naZdjecia();
    }
  }
  /* wejście: środek podjeżdża, boczne pary wyłaniają się kaskadą */
  function zacznij() {
    chceWejsc = false;
    if (wejscie) return;
    wejscie = czas || 1e-6;
    zegar = 0;
    pompa();
  }

  /** dokąd patrzy przód pary: w bok i w dół (°), bez przechyłu na bok (podgląd do testów) */
  const wychyl = (p: Para) => {
    const { v } = rozloz(p.q);
    return [v[1] / RAD, v[0] / RAD];
  };

  return {
    wczytaj,
    klatka,
    /** pokaż karuzelę (po preloaderze albo od razu); gdy klatki jeszcze jadą, wejdzie, gdy przyjdą */
    wejdz() {
      chceWejsc = true;
    },
    /** zmiana języka: opisy i podpis */
    tlumacz: () => podpis(false),
    /** podgląd do testów */
    stan: () => ({
      nr,
      id: M[nr]?.id,
      tel: TEL,
      pauza: pauza(),
      zegar,
      tryb: P[nr]?.tryb,
      poza: P[nr]?.q,
      pary: P.map((p) => ({ s: p.s, tryb: p.tryb, obrot: wychyl(p)[0], pochyl: wychyl(p)[1], tilt: p.tilt, x: p.X, y: p.Y, w: p.W, lupa: p.lup.x, niesie: p.un.x, z: p.zi, r: p.r })),
      paralaksa: P.map((p) => p.par),
      t3: T3,
      modele: P.map((p) => p.gl),
      gl: GL,
      miejsca: P.map((p) => p.s),
      ruch: P.some((p) => p.ruch),
      loty: P.map((p) => p.ruch && [p.ruch.dl, p.ruch.gx, p.ruch.gy]),
      sloty: L?.sloty,
      pelny: M[0]?.Z.q === 1,
      klatki: M.map((m) => [m.Z.k.filter(jestObraz).length, m.Z.b.filter(Boolean).length]),
    }),
    zniszcz() {
      koniec.abort();
      GL?.zniszcz();
      plotno?.remove();
      clearTimeout(powrot3);
      clearInterval(porzadki);
      clearTimeout(rt);
      clearTimeout(drag?.przytrzymaj);
      ro.disconnect();
      for (const m of M)
        m.Z.k.forEach((b, k) => {
          if (jestObraz(b)) b.close();
          m.Z.k[k] = undefined;
        });
    },
  };
}
