import { okno } from "@/lib/klatka";
import { clamp, czyDotyk, mix, ss } from "@/lib/ruch";
import { Banka, type WarstwyBanki } from "./banka";
import { budzetPamieci, gestosc, okladka, plotno, rysujKlatke, uzyjSekwencji, type Sekwencja } from "./silnik";

/*
 * Położenie ramki wyznacza klatkę okularów w obu kierunkach przewijania.
 * Hasło pod tablicą żyje własnym czasem: pięć zdań, zmiana co 4 s, dopóki sekcja jest na ekranie. Zdania przetapiają się
 * jedno w drugie (rozmyte warstwy pod progiem alfa, filtr SVG; w spoczynku bez filtra), a szklana bańka (banka.ts) rozciąga
 * się do nowej szerokości. Kursor albo fokus na bańce zatrzymuje zmianę.
 *
 * Na dotyku scena dalej niż półtora ekranu śpi (data-spi): oddaje zdekodowane klatki (60 do 85 MB) i nie trzyma warstw.
 */
const N = 80,
  WIDAC = 58,
  OSTR: [number, number] = [52.5, 57.2],
  WJAZD = 44,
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
  private poz = 0;
  private wstecz = false;
  private fazaSpoczynku = 0;
  private poprzedniPostep = 0;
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
  private zm: { postep: number; w: number } | null = null;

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
    this.sprzatanie.push(() => blisko.disconnect());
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

  private wczytaj() {
    const { tlo, mgla, ostre, blok } = this.e;
    for (const i of [tlo, mgla, ostre]) if (!i.src && i.dataset.src) i.src = i.dataset.src;
    Promise.all([tlo, this.reduced() ? ostre : mgla].map((i) => i.decode())).then(
      () => !this.zniszczona && blok.setAttribute("data-plansza", ""),
      () => {},
    );
    /* bez ruchu film nie gra: wystarczy ostra plansza (i ona sama łapie ostrość, gdyby ktoś potem włączył ruch) */
    if (this.reduced()) return;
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

  /* Pozycja zamiast zegara: dwukrotnie szybszy gest przesuwa film dwukrotnie szybciej.
     Na postoju okulary delikatnie kołyszą się, bez zapętlania całego najazdu. */
  private graj(dt: number) {
    if (!this.zm) return;
    const { postep } = this.zm;
    const ruch = Math.abs(postep - this.poprzedniPostep);
    this.poprzedniPostep = postep;
    const spokoj = 1 - ss(0, 0.04, ruch / Math.max(dt, 0.001));
    this.fazaSpoczynku += dt * spokoj * 1.15;
    const oddech = 5 * Math.sin(this.fazaSpoczynku) * Math.sin(Math.PI * postep);
    const poz = clamp(postep * (N - 1) + oddech, 0, N - 1);
    if (poz !== this.poz) this.wstecz = poz < this.poz;
    this.poz = poz;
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
      wstecz = poz >= WIDAC || this.wstecz;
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
    const { ramka } = this.e;
    const r = ramka.getBoundingClientRect();
    const h = okno().h;
    // Od wejścia górnej krawędzi do wyjścia dolnej, bez dodatkowej wysokości sekcji.
    const postep = clamp((h - r.top) / Math.max(1, h + r.height));
    this.zm = { postep, w: ramka.clientWidth };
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
    this.graj(dt);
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
