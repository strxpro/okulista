import { okno, przewiniecie } from "@/lib/klatka";
import { clamp, czyDotyk, mix, ss } from "@/lib/ruch";
import { Banka, type WarstwyBanki } from "./banka";
import { budzetPamieci, gestosc, okladka, plotno, rysujKlatke, uzyjSekwencji, type Sekwencja } from "./silnik";

/*
 * SCENA Z TABLICĄ: film gra sam, we własnym czasie; przewijanie tylko go włącza, wyłącza i lekko zmienia mu tempo.
 * Klatki z Blendera (tablica2): okulary wlatują, obracają się i siadają przed tablicą, potem kamera wjeżdża w soczewkę
 * i cała tablica łapie ostrość.
 *   1. Blok zajmuje ponad pół ekranu (PROGI): film rusza od początku i dochodzi do ostrej tablicy, także gdy strona stanie.
 *   2. Tablica znika z ekranu, w dół albo w górę: film cofa się, kilka razy szybciej. Zawrócenie w trakcie zmienia tylko
 *      prędkość głowicy, więc klatka nigdy nie przeskakuje. Postój w pół drogi, z tablicą dalej na ekranie: film wraca do końca.
 *   3. Cały blok poza ekranem: głowica wraca na początek, następne wejście gra od nowa.
 * Tempo: rampa prędkości (RAMPA) razy 0,85 (spokojnie albo postój) do 1,5 (szybki przelot), z wygładzonej zmiany scrollY,
 * więc tak samo z Lenis i z palcem. Głowica czeka na klatki w dwóch miejscach: przed wlotem i z okularami przed tablicą.
 *
 * Hasło pod tablicą żyje własnym czasem: pięć zdań, zmiana co 4 s, dopóki sekcja jest na ekranie. Zdania przetapiają się
 * jedno w drugie (rozmyte warstwy pod progiem alfa, filtr SVG; w spoczynku bez filtra), a szklana bańka (banka.ts) rozciąga
 * się do nowej szerokości. Kursor albo fokus na bańce zatrzymuje zmianę.
 *
 * Na dotyku scena dalej niż półtora ekranu śpi (data-spi): oddaje zdekodowane klatki (60 do 85 MB) i nie trzyma warstw.
 */
const N = 80,
  WIDAC = 58,
  OSTR: [number, number] = [52.5, 57.2],
  /** okulary siedzą przed tablicą w klatkach 25..44; tu film czeka na klatki wjazdu w soczewkę, jeśli jeszcze ich nie ma */
  POSTOJ = 41,
  WJAZD = 44,
  /** rampa prędkości [s, klatek na sekundę]: szybki wlot, wolniejszy obrót, chwila przed tablicą, szybko w soczewkę, lądowanie */
  RAMPA: [number, number][] = [
    [0, 32],
    [0.12, 40],
    [0.42, 24],
    [0.8, 23],
    [1.05, 28],
    [1.6, 24],
    [1.8, 24],
    [2.1, 31],
    [2.45, 30],
    [2.9, 21],
  ],
  CZAS = RAMPA[RAMPA.length - 1][0],
  /**
   * Fazy filmu: [jaką część tablicy widać, jaką część ekranu zajmuje blok], od ilu film idzie do przodu; poniżej cofa się.
   * Film obejrzany do końca cofa się, gdy tylko tablica zaczyna wyraźnie uciekać z ekranu (UCIEKA), żeby wyjście było widać,
   * i wraca z całą tablicą. Ten, który jeszcze gra, dostaje chwilę dłużej.
   */
  PROGI = {
    czeka: [0.6, 0.52],
    gra: [0.55, 0.45],
    obejrzany: [0.84, 0.45],
    wychodzi: [0.9, 0.45],
  },
  /** wysokości ekranu na s: od tylu wyjście jest wyraźne; poniżej CISZA_OD przez CISZA_S sekund strona stoi */
  UCIEKA = 0.35,
  CISZA_OD = 0.12,
  CISZA_S = 0.25,
  /** mnożnik tempa dla prędkości przewijania [wysokości ekranu na sekundę, tempo] */
  TEMPO: [[number, number], [number, number]] = [
    [0.3, 0.85],
    [1.6, 1.5],
  ],
  /** film wstecz: ile razy szybciej (razy tempo), a na samej planszy, bez okularów w kadrze, zawsze tyle samo */
  WSTECZ = 2.6,
  WSTECZ_PLANSZA = 6,
  /** plansza [skala, x, y] na początku i na końcu filmu; bez manifestu klatek (mniej ruchu, awaria) wystarczą te dwa stany */
  START: [number, number, number] = [1, 0, 0],
  KONIEC: [number, number, number] = [1.258, 0, 0.0927],
  /** część budżetu pamięci na zdekodowane klatki */
  UDZIAL = 0.5,
  /** s: ile hasło stoi i ile trwa przemiana (razem 4 s) */
  STOI = 2.85,
  PRZEMIANA = 1.15;

/** przesunięcie w trakcie przemiany: na dotyku bez 3D, które robi z każdego słowa osobną warstwę */
const wBok = (x: number) => (czyDotyk() ? `translate(${x.toFixed(2)}px)` : `translate3d(${x.toFixed(2)}px,0,0)`);

/** klatka filmu w chwili t (s): całka z rampy, doprowadzona dokładnie do ostatniej klatki */
const klatkaFilmu = (() => {
  const n = 300,
    c = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) {
    const t = ((i - 0.5) / n) * CZAS,
      k = Math.max(
        1,
        RAMPA.findIndex(([x]) => x >= t),
      ),
      [a, va] = RAMPA[k - 1],
      [b, vb] = RAMPA[k];
    c[i] = c[i - 1] + mix(va, vb, ss(a, b, t));
  }
  return (t: number) => {
    const x = clamp(t / CZAS) * n,
      i = Math.min(n - 1, x | 0);
    return (mix(c[i], c[i + 1], x - i) / c[n]) * (N - 1);
  };
})();
/** chwila (s) pod koniec postoju okularów przed tablicą */
const T_POSTOJ = (() => {
  let t = 0;
  while (klatkaFilmu(t) < POSTOJ) t += 0.005;
  return t;
})();

/**
 * Co którą klatkę pobrać i zdekodować. Co drugą tylko tam, gdzie pamięci jest naprawdę mało (do 2 GB): film gra w czasie,
 * więc połowa klatek to widoczne podwójne okulary. iPhone nie podaje pamięci, a wszystkie klatki mieści.
 */
const coKtora = () => (((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 2 ? 2 : 1);

export type ElementyTablicy = {
  blok: HTMLElement;
  ramka: HTMLElement;
  pl: HTMLElement;
  tlo: HTMLImageElement;
  mgla: HTMLImageElement;
  ostre: HTMLImageElement;
  cv: HTMLCanvasElement;
  hasla: HTMLElement;
  warstwy: HTMLElement[];
  prog: SVGFEColorMatrixElement;
  /** całe pole bańki: kursor i fokus zatrzymują zmianę haseł */
  pole: HTMLElement;
  banka: WarstwyBanki;
};

export class Tablica {
  private e: ElementyTablicy;
  private reduced: () => boolean;
  private m: Sekwencja | null = null;
  private plansza: [number, number, number][] | null = null;
  private oddaj: (() => void) | null = null;
  /** głowica filmu (s), jej prędkość (s filmu na s, ujemna wstecz), klatka i faza */
  private t = 0;
  private v = 0;
  private poz = 0;
  private faza: keyof typeof PROGI = "czeka";
  /** klatek nie udało się pobrać: gra sama plansza */
  private bezKlatek = false;
  /** wygładzona prędkość przewijania (wysokości ekranu na s) i ostatnie scrollY */
  private pred = 0;
  private y = 0;
  /** prędkość w tej chwili, od ilu s strona stoi i ile tablicy było widać klatkę temu */
  private teraz = 0;
  private stoi = 0;
  private widac = 0;
  private krok = 1;
  /** ile klatek naraz mieści się w pamięci */
  private okno = 32;
  private t0 = 0;
  private klucz = "";
  private morf = "";
  /** hasło na ekranie, czas od ostatniej zmiany (s), czy ktoś patrzy z bliska */
  private nr = 0;
  private czas = 0;
  private pauza = false;
  private banka: Banka;
  private fs = 60;
  /** położenie i szerokość obu części każdego hasła (przed transformacją) */
  private pola: { el: HTMLElement; x: number; w: number }[][] = [];
  private sprzatanie: (() => void)[] = [];
  private spi = false;
  private zniszczona = false;
  /** pomiary z fazy czytania wspólnej klatki (lib/klatka.ts): scrollY, wysokość okna, ramka, blok, szerokość ramki */
  private zm: { y: number; ih: number; r: DOMRect; b: DOMRect; w: number } | null = null;

  constructor(e: ElementyTablicy, reduced: () => boolean) {
    this.e = e;
    this.reduced = reduced;
    this.banka = new Banka(e.banka);

    let rt: ReturnType<typeof setTimeout> | undefined;
    const pomiar = () => {
      this.fs = parseFloat(getComputedStyle(e.hasla).fontSize) || 60;
      this.pola = e.warstwy.map((w) =>
        Array.from(w.querySelectorAll<HTMLElement>("span"), (el) => ({ el, x: el.offsetLeft + el.offsetWidth / 2, w: el.offsetWidth })),
      );
      const sz = e.banka.szklo;
      this.banka.rozmiar(sz.offsetWidth, sz.offsetHeight, e.pole.offsetHeight);
      this.banka.szerokosc(this.szer(this.nr), true);
      this.skala();
      this.klucz = "";
      this.morf = "";
    };
    const ro = new ResizeObserver(() => {
      clearTimeout(rt);
      rt = setTimeout(pomiar, 90);
    });
    ro.observe(e.ramka);
    ro.observe(e.pole);
    e.warstwy.forEach((w) => ro.observe(w));
    pomiar();
    this.sprzatanie.push(() => {
      clearTimeout(rt);
      ro.disconnect();
    });

    const stop = () => (this.pauza = true),
      dalej = () => (this.pauza = e.pole.matches(":focus-within") || (matchMedia("(hover: hover)").matches && e.pole.matches(":hover")));
    const nasluch = [
      ["pointerenter", (q: Event) => (q as PointerEvent).pointerType !== "touch" && stop()],
      ["pointerleave", dalej],
      ["focusin", stop],
      ["focusout", () => queueMicrotask(dalej)],
    ] as const;
    nasluch.forEach(([n, f]) => e.pole.addEventListener(n, f));
    this.sprzatanie.push(() => nasluch.forEach(([n, f]) => e.pole.removeEventListener(n, f)));

    /* blisko ekranu: plansza i klatki zaczynają się wczytywać */
    const blisko = new IntersectionObserver(
      (es, o) => {
        if (!es.some((q) => q.isIntersecting)) return;
        o.disconnect();
        this.wczytaj();
      },
      { rootMargin: "110% 0px" },
    );
    blisko.observe(e.blok);
    /* cały blok poza ekranem: film wraca na początek i następnym razem gra od nowa */
    const poza = new IntersectionObserver((es) => !es[es.length - 1].isIntersecting && this.odNowa());
    poza.observe(e.blok);
    this.sprzatanie.push(() => {
      blisko.disconnect();
      poza.disconnect();
    });
    if (czyDotyk()) {
      const daleko = new IntersectionObserver((es) => this.sen(!es[es.length - 1].isIntersecting), { rootMargin: "150% 0px" });
      daleko.observe(e.blok);
      this.sprzatanie.push(() => daleko.disconnect());
    }
  }

  private sen(spi: boolean) {
    this.spi = spi;
    this.e.blok.toggleAttribute("data-spi", spi);
    if (spi) {
      this.czas = 0;
      this.hasla(this.nr, 0);
      this.banka.szerokosc(this.szer(this.nr), true);
      this.m?.uspij();
      return;
    }
    this.m?.obudz();
    this.klucz = "";
    this.rysuj();
  }

  private odNowa() {
    if (this.reduced()) return;
    this.t = this.v = this.poz = this.pred = 0;
    this.faza = "czeka";
    this.rysuj();
  }

  private wczytaj() {
    const { tlo, mgla, ostre, blok } = this.e;
    for (const i of [tlo, mgla, ostre]) if (!i.src && i.dataset.src) i.src = i.dataset.src;
    Promise.all([tlo, this.reduced() ? ostre : mgla].map((i) => i.decode())).then(
      () => !this.zniszczona && blok.setAttribute("data-plansza", ""),
      () => {},
    );
    /* bez ruchu film nie gra: wystarczy ostra plansza (i ona sama łapie ostrość, gdyby ktoś potem włączył ruch) */
    if (this.reduced()) return void (this.bezKlatek = true);
    let proby = 0;
    const film = () => {
      if (this.zniszczona) return;
      const u = uzyjSekwencji("tablica2", coKtora());
      this.oddaj = u.oddaj;
      /* schemat (zod) wczytał już silnik razem z manifestem, więc import() jest tu natychmiastowy */
      Promise.all([u.sekwencja, import("./schematy")]).then(
        ([m, { InfoTablicy }]) => {
          if (this.zniszczona) return;
          this.plansza = InfoTablicy.safeParse(m.info).data?.plansza ?? null;
          this.m = m;
          if (this.spi) m.uspij();
          this.skala();
          this.klucz = "";
          this.rysuj();
        },
        (e: unknown) => {
          u.oddaj();
          this.oddaj = null;
          if (this.zniszczona) return;
          /* bez klatek: sama plansza łapie ostrość, hasła działają dalej; klatki mogą jeszcze dojść */
          this.bezKlatek = true;
          if (proby++ < 4) return void setTimeout(film, 3000 * proby);
          console.warn(e instanceof Error ? e.message : e);
        },
      );
    };
    film();
  }

  /** rozdzielczość dekodowania z rozmiaru ramki */
  private skala() {
    const m = this.m,
      w = this.e.ramka.clientWidth;
    if (!m || !w) return;
    this.krok = coKtora();
    /* film gra sam, więc najlepiej, gdy wszystkie klatki czekają już zdekodowane: na gęstych ekranach schodzimy z gęstością
       do tylu, ile mieści się w budżecie, ale nie niżej niż 1,35 (ostra plansza na końcu to osobne zdjęcie w pełnej jakości) */
    const [kw, kh] = m.kadr,
      s = okladka(kw, kh, w, w).s,
      budzet = budzetPamieci() * UDZIAL,
      pelna = Math.min(1, s * gestosc()),
      calosc = Math.sqrt((budzet * 0.97) / ((WIDAC / this.krok + 1) * kw * kh * 4)),
      skala = Math.min(pelna, Math.max(calosc, s * 1.35));
    /* gdy i tak się nie mieszczą: okno z zapasem w budżecie, inaczej silnik na zmianę zwalniałby i dekodował te same klatki */
    this.okno = clamp(Math.floor((budzet * 0.85) / (kw * kh * skala * skala * 4)), 8, WIDAC) * this.krok;
    m.ustaw({ skala, udzial: UDZIAL, krok: this.krok });
  }

  /* ---------- hasła ---------- */
  /** szerokość bańki dla hasła: najszerszy wiersz i oddech po bokach */
  private szer(i: number) {
    const p = this.pola[i];
    if (!p?.length) return 0;
    const l = Math.min(...p.map((q) => q.x - q.w / 2)),
      r = Math.max(...p.map((q) => q.x + q.w / 2));
    return r - l + this.fs * 1.5;
  }

  nastepne() {
    this.czas = STOI + 0.001;
    this.banka.porusz();
  }

  /** zegar haseł: dt w s, tylko gdy sekcja jest na ekranie; rozpoczęta przemiana zawsze dochodzi do końca */
  private zmiana(dt: number) {
    if (this.czas > STOI || !this.pauza) {
      const przed = this.czas;
      this.czas += dt;
      if (przed <= STOI && this.czas > STOI) this.banka.porusz();
      if (this.czas >= STOI + PRZEMIANA) {
        this.czas = 0;
        this.nr = (this.nr + 1) % this.e.warstwy.length;
      }
    }
    const u = clamp((this.czas - STOI) / PRZEMIANA);
    this.hasla(this.nr, ss(0, 1, u));
    /* dłuższe hasło: bańka rośnie przed literami; krótsze: kurczy się za nimi, więc litery nigdy nie wystają */
    const a = this.szer(this.nr),
      b = this.szer((this.nr + 1) % this.e.warstwy.length);
    this.banka.szerokosc(mix(a, b, b > a ? ss(0, 0.4, u) : ss(0.42, 0.95, u)));
    this.banka.klatka(dt);
  }

  /** hasło i przetapia się w następne; f: 0 spoczynek, 1 koniec przemiany */
  private hasla(i: number, f: number) {
    const klucz = `${i} ${f.toFixed(4)}`;
    if (klucz === this.morf) return;
    this.morf = klucz;
    const { hasla, warstwy, prog } = this.e,
      nast = (i + 1) % warstwy.length,
      ruch = f > 0.002 && f < 0.998,
      /* ile "płynu": 0 w spoczynku, 1 w środku przemiany; próg narasta płynnie, więc filtr włącza się bez skoku */
      plyn = ss(0, 0.22, f) * (1 - ss(0.78, 1, f));
    warstwy.forEach((w, j) => {
      const o = j === i ? 1 - f : j === nast ? f : 0,
        s = w.style;
      w.inert = j !== (f < 0.5 ? i : nast);
      if (o <= 0.002) {
        s.opacity = "0";
        s.visibility = "hidden";
        s.filter = "";
        return;
      }
      s.visibility = "visible";
      if (!ruch) {
        s.opacity = "1";
        s.filter = "";
        this.pola[j]?.forEach((q) => (q.el.style.transform = ""));
        return;
      }
      s.opacity = clamp(o * 1.5).toFixed(3);
      s.filter = `blur(${(this.fs * 0.25 * (1 - o) ** 2).toFixed(2)}px)`;
      /* stare litery jadą i rozciągają się do miejsca nowych, nowe ruszają z miejsca starych */
      const t = ss(0, 1, 1 - o),
        cel = this.pola[j === i ? nast : i];
      this.pola[j]?.forEach((q, k) => {
        const c = cel?.[k];
        if (c && q.w) q.el.style.transform = `${wBok((c.x - q.x) * t)} scaleX(${mix(1, c.w / q.w, t).toFixed(4)})`;
      });
    });
    const a = mix(1, 10, plyn),
      b = mix(0, -3.3, plyn);
    prog.setAttribute("values", `1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 ${a.toFixed(2)} ${b.toFixed(2)}`);
    hasla.style.filter = ruch ? "url(#kn-sc2-morf)" : "";
  }

  /* ---------- film ---------- */
  /** tempo z prędkości przewijania: rośnie od razu, opada powoli, więc szybki wjazd czuć w całym filmie, bez skoków */
  private tempo(dt: number, przerwa: number) {
    const y = this.zm ? this.zm.y : window.scrollY,
      dy = Math.abs(y - this.y) / (this.zm ? this.zm.ih : innerHeight);
    this.y = y;
    /* skok z menu albo powrót do karty to nie przewijanie */
    const teraz = przerwa > 0.2 || dy > 0.6 ? 0 : dy / Math.max(0.004, przerwa);
    this.pred += (teraz - this.pred) * (1 - Math.exp(-dt * (teraz > this.pred ? 7 : 1.3)));
    this.teraz += (teraz - this.teraz) * (1 - Math.exp(-dt * 14));
    this.stoi = this.teraz < CISZA_OD ? this.stoi + dt : 0;
    const [[p0, a], [p1, b]] = TEMPO;
    return mix(a, b, clamp((this.pred - p0) / (p1 - p0)));
  }

  /** czy film ma iść do przodu; progi kolejnych faz są rozsunięte, więc na granicy nic nie drga */
  private naEkranie() {
    const zm = this.zm,
      ih = zm ? zm.ih : innerHeight,
      r = zm ? zm.r : this.e.ramka.getBoundingClientRect(),
      b = zm ? zm.b : this.e.blok.getBoundingClientRect(),
      tablica = (Math.min(ih, r.bottom) - Math.max(0, r.top)) / (r.height || 1),
      blok = (Math.min(ih, b.bottom) - Math.max(0, b.top)) / ih,
      ucieka = tablica < this.widac && this.teraz > UCIEKA;
    this.widac = tablica;
    /* kto tylko kawałek zjechał albo zatrzymał się w drodze do wyjścia, patrzy na ostrą tablicę, a nie na rozmytą */
    const spokoj = this.faza === "obejrzany" ? !ucieka : this.faza === "wychodzi" && this.stoi > CISZA_S,
      [pt, pb] = PROGI[spokoj ? "gra" : this.faza];
    if (tablica < pt || blok < pb) {
      if (this.faza === "gra") this.faza = "czeka";
      if (this.faza === "obejrzany") this.faza = "wychodzi";
      return false;
    }
    /* po skoku z menu stronę zasłania jeszcze soczewka teleportu: film czeka, aż się otworzy */
    if (!this.t && this.faza !== "gra" && document.querySelector<HTMLElement>(".tele")?.style.display === "grid") return false;
    if (this.faza !== "obejrzany") this.faza = this.t === CZAS && tablica >= PROGI.wychodzi[0] ? "obejrzany" : "gra";
    return true;
  }

  /** klatki od..do zdekodowane (najwyżej tyle, ile mieści się w pamięci) */
  private saKlatki(od: number, ile: number) {
    const m = this.m;
    if (!m) return this.bezKlatek;
    for (let i = od; i < od + ile; i += this.krok) if (!m.jest(i)) return false;
    return true;
  }

  /** przesuwa głowicę o dt */
  private graj(dt: number, tempo: number) {
    const gra = this.naEkranie();
    let cel = gra ? tempo : this.poz > WIDAC ? -WSTECZ_PLANSZA : -WSTECZ * tempo,
      koniec = CZAS;
    if (gra && this.t <= T_POSTOJ) {
      if (!this.t) {
        if (!this.saKlatki(0, Math.min(24, this.okno * 0.7))) return;
        /* okulary są jeszcze poza kadrem: wlot od razu z pełną prędkością */
        this.v = tempo;
      }
      /* bez klatek wjazdu w soczewkę głowica miękko staje, dopóki nie dojdą */
      if (!this.saKlatki(WJAZD, Math.min(WIDAC + 1 - WJAZD, this.okno * 0.7))) {
        koniec = T_POSTOJ;
        cel = Math.min(cel, (T_POSTOJ - this.t) * 2);
      }
    }
    /* na końcu filmu plansza i tak rusza miękko (najazd kamery wyhamowuje), więc wyjście bierze prędkość od razu */
    if (!gra && this.t === CZAS) this.v = cel;
    this.v += (cel - this.v) * (1 - Math.exp(-dt * 8));
    this.t = clamp(this.t + this.v * dt, 0, koniec);
    if ((this.t === 0 && this.v < 0) || (this.t === CZAS && this.v > 0)) this.v = 0;
    this.poz = klatkaFilmu(this.t);
  }

  private rysuj(w = this.e.ramka.clientWidth) {
    const { cv, pl, mgla, ostre } = this.e,
      m = this.m,
      poz = this.poz;
    if (!w) return;
    const i = Math.floor(Math.min(WIDAC, poz) / this.krok) * this.krok,
      j = Math.min(WIDAC, i + this.krok),
      /* sąsiednie klatki przenikają się: film ma ok. 30 klatek na sekundę, ekran 60 i więcej */
      fr = j > i ? ss(0.15, 0.85, (Math.min(WIDAC, poz) - i) / this.krok) : 0,
      /* na ostrej tablicy i w drodze powrotnej zapas leży za głowicą */
      wstecz = poz >= WIDAC || this.v < 0;
    const klucz = `${poz.toFixed(3)} ${w} ${wstecz} ${m ? `${m.jest(i)}${m.jest(j)}` : ""}`;
    if (klucz === this.klucz) return;
    this.klucz = klucz;
    if (m) {
      const duzo = Math.floor(this.okno * 0.82),
        malo = Math.floor(this.okno * 0.16);
      m.przygotuj(i, wstecz ? malo : duzo, wstecz ? duzo : malo);
      const c = poz < WIDAC + 1 ? plotno(cv, w, w) : null;
      if (c) {
        const o = okladka(m.kadr[0], m.kadr[1], w, w);
        c.globalAlpha = 1 - fr;
        if (fr < 1) rysujKlatke(c, m, i, o);
        if (fr > 0) {
          c.globalCompositeOperation = "lighter";
          c.globalAlpha = fr;
          rysujKlatke(c, m, j, o);
          c.globalCompositeOperation = "source-over";
        }
        c.globalAlpha = 1;
      }
    }
    const Pl = this.plansza;
    let a = START,
      b = KONIEC,
      t = ss(WJAZD, N - 1, poz);
    if (Pl?.length) {
      const g = Math.min(Pl.length - 1, Math.floor(poz));
      a = Pl[g];
      b = Pl[Math.min(Pl.length - 1, g + 1)];
      t = poz - Math.floor(poz);
    }
    pl.style.transform = `translate3d(${(mix(a[1], b[1], t) * w).toFixed(2)}px,${(mix(a[2], b[2], t) * w).toFixed(2)}px,0) scale(${mix(a[0], b[0], t).toFixed(5)})`;
    const o = ss(OSTR[0], OSTR[1], poz);
    mgla.style.opacity = (1 - o).toFixed(3);
    ostre.style.opacity = o.toFixed(3);
    /* ostatnia klatka ze szkłem przenika w ostrą planszę; w 58 (i nie wcześniej) obie się pokrywają */
    cv.style.opacity = (1 - ss(WIDAC, WIDAC + 1, poz)).toFixed(3);
  }

  /** faza czytania wspólnej klatki: wszystkie pomiary naraz, zanim ktokolwiek coś zapisze */
  czytaj() {
    const { ramka, blok } = this.e;
    this.zm = { y: przewiniecie(), ih: okno().h, r: ramka.getBoundingClientRect(), b: blok.getBoundingClientRect(), w: ramka.clientWidth };
  }

  /** klatka pętli (tylko gdy blok jest na ekranie); same zapisy, pomiary są z czytaj() */
  klatka(n: number) {
    const w = this.zm?.w;
    if (this.reduced()) {
      this.poz = N - 1;
      this.rysuj(w);
      this.zm = null;
      return;
    }
    /* karta w tle albo długie zacięcie: czas filmu i hasła nie nadrabia przerwy */
    const przerwa = Math.max(0, (n - this.t0) / 1000),
      dt = przerwa > 0.25 ? 1 / 60 : Math.min(przerwa, 0.1);
    this.t0 = n;
    this.graj(dt, this.tempo(dt, przerwa));
    this.zmiana(Math.min(dt, 0.05));
    this.rysuj(w);
    this.zm = null;
  }

  zniszcz() {
    this.zniszczona = true;
    this.sprzatanie.forEach((f) => f());
    this.oddaj?.();
    this.oddaj = null;
    this.m = null;
  }
}
