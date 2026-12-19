import { bezKlatki, okno, przewiniecie, wKlatce, type Zadanie } from "@/lib/klatka";
import { obrazWTle } from "@/lib/obraz-w-tle";
import { wznowPrzewijanie, zatrzymajPrzewijanie } from "@/lib/przewijanie";
import { clamp, czyDotyk, czyMniejRuchu, EXPO, mix } from "@/lib/ruch";
import { squircle } from "@/lib/squircle";
import { stanStrony } from "@/lib/szyna";
import { KROK, noweSily, Tkanina } from "./tkanina";
import { stworzTkanineGL, type KlatkaTkaniny, type TkaninaGL, type Wgrywanie } from "./tkanina-gl";

/*
 * Zdjęcie jako tkanina (sterownik). Spoczynek: zwykły <img> w squircle, zero pracy. Ruch (przewijanie, kursor, palec,
 * otwieranie): płótno WebGL nad zdjęciem pokazuje tkaninę, a <img> chowa się dopiero, gdy płótno narysowało klatkę.
 * Gdy tkanina znowu leży płasko i stoi, wraca <img>, pętla zasypia, a po chwili płótno oddaje pamięć.
 * Płótno i kontekst powstają przy zbliżeniu do sekcji (IntersectionObserver z zapasem ekranu) i znikają po oddaleniu.
 * Pętla jedzie we wspólnej klatce: w "czytaj" tylko pomiary (prostokąt zdjęcia, przewinięcie, przesunięcie paralaksy),
 * w "pisz" krok fizyki, rysunek i zapisy do DOM.
 *
 * Gesty: mysz nad zdjęciem wciska materiał (dołek i światło), a cała tkanina lekko się unosi i oddycha (oddech gaśnie
 * kilka sekund po ostatnim ruchu myszy, wtedy pętla zasypia); wciśnięcie łapie najbliższy punkt, a ciągnięcie
 * ciągnie tkaninę (do granicy, dalej jak guma). Palec: o geście decyduje pierwsze 7 px w nieuśpionym touchmove (Safari
 * odwołuje wskaźnik po ok. 10 px); prosto w pionie przewija się strona, w bok i na ukos (do 62 stopni) albo po krótkim
 * przytrzymaniu ciągnie się tkanina. Kliknięcie albo stuknięcie (krócej niż 8 px) zrywa tkaninę z miejsca i w locie
 * przenosi ją na środek ekranu (duży widok); tam dalej się ją ciągnie, stuknięcie puszcza falę, a ruch w dół, Escape,
 * krzyżyk albo klik w tło odsyłają ją na miejsce. Bez WebGL, po utracie kontekstu i przy mniejszym ruchu zostaje zwykłe
 * zdjęcie, a duży widok otwiera się zwykłym przejściem (mniej ruchu: samo przenikanie).
 *
 * Bez długich klatek w locie: ciężkie rzeczy dzieją się, gdy tkanina stoi. Otwarcie: w samym kliknięciu płótno przechodzi
 * do nakładki, dostaje rozmiar ekranu i rysuje pierwszą klatkę (lot liczy się od następnej). Zamknięcie: strona wraca
 * (przewijanie, pasek, fokus) w kliknięciu zamykającym, a tkanina leci do zdjęcia tam, gdzie akurat jest. Zdjęcia idą do
 * tekstur paskami w wolnych chwilach (Wgrywanie), ostrzejsze do dużego widoku tylko tam, gdzie zwykłe jest za małe
 * (telefon @3, duże ekrany), rozpakowywane w wątku już przy dotknięciu albo najechaniu.
 */

export type ElementyFoto = {
  miejsce: HTMLElement;
  przycisk: HTMLButtonElement;
  ramka: HTMLElement;
  obraz: HTMLImageElement;
  nakladka: HTMLElement;
  tlo: HTMLElement;
  duzy: HTMLImageElement;
  x: HTMLButtonElement;
};

type Prost = { x: number; y: number; w: number; h: number };
type Kadr = [number, number, number, number];
type Tryb = "miejsce" | "otwiera" | "duzy" | "zamyka";
type Chwyt = { duzy: boolean; id: number; sx: number; sy: number; ox: number; oy: number; dalej: number; t0: number };

/** zapas płótna wokół zdjęcia, z każdej strony (ułamek rozmiaru): tyle miejsca mają zawijane brzegi i cień */
const M = 0.3;
const PROG = 7;
const KLIK = 8;
const SKOS = Math.tan((62 * Math.PI) / 180);
const TRZYMA = 220;
const DRGA = 3;
const STUK = 700;
const PO_STRONIE = 150;
const OTWIERA = 740;
const ZAMYKA = 660;
const PRZENIKA = 450;
/** px/s przewijania, przy których wiatr dochodzi do ok. 60% */
const WIATR = 1100;
/** oddech pod kursorem: okres (s) i jak długo po ostatnim ruchu myszy trwa (ms) */
const ODDECH = 3.6;
const ODDECH_PO = 4000;
/** nieużyte ostrzejsze zdjęcie (rozpakowane przy dotknięciu albo najechaniu) zwalnia się po tylu ms */
const DUZE_CZEKA = 10000;

/** wolna chwila strony: requestIdleCallback, a bez niego (Safari) co klatkę */
const pozniej = (f: (d?: IdleDeadline) => void) => ("requestIdleCallback" in window ? requestIdleCallback(f, { timeout: 120 }) : setTimeout(f, 16));

/** szerokości plików z srcset (opis "w"), rosnąco */
function plikiZ(srcset: string) {
  return srcset
    .split(",")
    .map((k) => {
      const [u, w] = k.trim().split(/\s+/);
      return { u, w: w?.endsWith("w") ? parseInt(w, 10) : 0 };
    })
    .filter((p) => p.u && p.w > 0)
    .sort((a, b) => a.w - b.w);
}

/** cubic-bezier jako funkcja (bisekcja: krzywe strony są strome na początku) */
function krzywa(x1: number, y1: number, x2: number, y2: number) {
  const b = (t: number, a: number, c: number) => 3 * a * t * (1 - t) * (1 - t) + 3 * c * t * t * (1 - t) + t * t * t;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0,
      hi = 1,
      t = x;
    for (let i = 0; i < 22; i++) {
      t = (lo + hi) / 2;
      if (b(t, x1, x2) < x) lo = t;
      else hi = t;
    }
    return b(t, y1, y2);
  };
}
/** rampa strony (RAMPA_CSS): rusza powoli (tkanina się odrywa), leci, miękko ląduje */
const LOT = krzywa(0.8, 0, 0.14, 1);

/** najmniejszy krok w px CSS, który jest też całym pikselem ekranu (gęstość 1,5 daje 2, gęstość 2 daje 1) */
function krokPiksela(d: number) {
  for (let n = 1; n <= 8; n++) if (Math.abs(n * d - Math.round(n * d)) < 1e-3) return n;
  return 1;
}

/**
 * Szerokość wybranego pliku w pikselach. naturalWidth przy srcset z opisem "w" jest podzielone przez gęstość
 * (zdjęcie 1920 px daje 849), więc porównanie z nim nigdy nie zmniejszało tekstury: szła cała, prawie 2x za duża.
 */
function szerokoscPliku(im: HTMLImageElement) {
  const u = im.currentSrc;
  for (const k of im.srcset.split(",")) {
    const [s, w] = k.trim().split(/\s+/);
    if (s && w?.endsWith("w") && u.endsWith(s)) return parseInt(w, 10) || im.naturalWidth;
  }
  return im.naturalWidth;
}

export function sterujFoto(el: ElementyFoto) {
  const dotyk = czyDotyk();
  const mq = matchMedia("(prefers-reduced-motion: reduce)");
  let mniej = czyMniejRuchu();
  const linia = typeof CSS !== "undefined" && CSS.supports("animation-timeline: view()");
  const precyzyjny = matchMedia("(pointer: fine)");
  const paralaksa = () => !mniej && linia && precyzyjny.matches;

  let cv: HTMLCanvasElement | null = null;
  let gl: TkaninaGL | null = null;
  let tk: Tkanina | null = null;
  let dane: Float32Array | null = null;
  let gotowa = false,
    laduje = false,
    bezGL = false,
    blisko = false,
    zyje = true;
  let iw = 1280,
    ih = 1280;
  let W = 0,
    H = 0,
    rCss = 56;
  /** zapas w poziomie: na wąskim ekranie zdjęcie zajmuje prawie całą szerokość, a dalej i tak nic nie widać */
  let MX = M;
  let tryb: Tryb = "miejsce";
  /** duży widok bez WebGL (zwykłe zdjęcie) */
  let zapas = false;
  let spi = true,
    widac = false,
    cisza = 0,
    tPop = -1,
    syPop = NaN,
    vGlad = 0,
    acc = 0;
  const sily = noweSily();

  /* pomiary z fazy czytaj */
  let rect = { left: 0, top: 0, width: 0, height: 0 };
  let sy = 0,
    vw = 0,
    vh = 0,
    ty = 0;

  /* wskaźnik */
  let nad = false,
    wx = 0,
    wy = 0,
    ks = 0;
  let nacisk = false;
  let chwyt: Chwyt | null = null;
  let polknij = false;
  let ostStrona = -1e9;

  /* lot i duży widok */
  let start: "otworz" | "zamknij" | null = null;
  let pierwszaLotu = false;
  let zx = NaN,
    zy = NaN;
  let m0 = 0,
    z0: Prost = { x: 0, y: 0, w: 1, h: 1 },
    z1: Prost = z0,
    r0 = 0,
    r1 = 0,
    k0: Kadr = [0, 0, 1, 1],
    k1: Kadr = k0,
    tlo0 = 0,
    mix0 = 0;
  let P: Prost = z0;
  let rTeraz = 0,
    kTeraz: Kadr = [0, 0, 1, 1],
    tloTeraz = 0;
  let duzyP: Prost = z0;
  let odsX = 0,
    odsY = 0,
    odsG = 0;
  let mixT = 0,
    mixOd = -1;
  /** ostrzejsze zdjęcie do dużego widoku: rozpakowane i czeka na wgranie; pobierane właśnie teraz */
  let duzeBm: ImageBitmap | HTMLImageElement | null = null;
  let duzeLaduje = false,
    zegarDuze = 0,
    /** najechanie albo palec, który może stuknąć: rozpakowane zdjęcie poczeka chwilę na otwarcie */
    duzeChce = false;
  /** szerokość tekstury zwykłego zdjęcia (px) */
  let szer0 = 0;
  /** najechanie: uniesienie (0..1), siła oddechu (0..1), czas ostatniego ruchu myszy */
  let un = 0,
    oddech = 0,
    tRuchu = -1e9;
  /** strona zatrzymana przez otwarcie (przewijanie, podgląd, fokus w oknie) */
  let zablokowana = false;
  let nowyRozmiar = false;
  let powrot: HTMLElement | null = null;
  let tloDol: { x: number; y: number } | null = null;
  let odpoczynek = 0,
    zegarZw = 0;

  const K: KlatkaTkaniny = {
    W: 1,
    H: 1,
    gestosc: 1,
    prz: [0, 0],
    rozm: [1, 1],
    rog: 1,
    kadr: [0, 0, 1, 1],
    mix: 0,
    C: [0, 0],
    F: 1,
    kursor: [0, 0, 0],
    cien: { sila: 0, baza: 0, r: 1, o: [0.1, 0.34], pod: [0, 0] },
    krycie: 1,
  };

  const stan = (s: string) => {
    if (el.miejsce.dataset.tk !== s) el.miejsce.dataset.tk = s;
  };
  /** wolna chwila w trakcie przygotowania; false, gdy już nie warto (odjechano od sekcji, mniej ruchu, koniec) */
  const wolnaChwila = () => new Promise<boolean>((ok) => pozniej(() => ok(zyje && blisko && !mniej)));
  /* animacje nakładki (X, zapas): na końcu anulowane z tej listy, bo getAnimations() liczy przed odpowiedzią style
     całej strony (na słabym telefonie kilkanaście ms w klatce lądowania) */
  const animacje: Animation[] = [];
  const animuj = (e: Element, k: Keyframe[], o: KeyframeAnimationOptions) => {
    const a = e.animate(k, o);
    animacje.push(a);
    return a;
  };
  /*
   * Płótno ma gęstość ekranu (do 3): tylko wtedy stoi na całych pikselach ekranu bez skalowania w kompozytorze, więc
   * podmiana <img> na płótno jest niewidoczna. Rzadsze płótno (1,5 na retinie, 2 na telefonie @3) było w ruchu wyraźnie
   * miększe i przesuwało obraz o piksel ekranu.
   */
  const gestoscMiejsca = () => Math.min(devicePixelRatio || 1, 3);
  /** ostatnie położenie płótna na miejscu zapisane w stylu (ustawPlotno) */
  let polozenie = "";
  /** płótno na miejscu (nie w nakładce): zapas w poziomie jako styl, bo zależy od szerokości ekranu */
  function zapasBokow() {
    if (cv) {
      cv.style.left = `${-MX * 100}%`;
      cv.style.width = `${(1 + 2 * MX) * 100}%`;
      cv.style.top = cv.style.height = "";
    }
    polozenie = "";
  }
  /*
   * Gdy płótno ma gęstość ekranu, w ruchu stoi na całym pikselu ekranu i ma rozmiar CSS równy pikselom / gęstość. Inaczej kompozytor
   * przesuwa je o ułamek piksela i skaluje o 1,0003, czyli rozmywa jeszcze raz: przy samym najechaniu myszą zdjęcie było
   * o połowę mniej ostre niż <img>. Zapis tylko przy zmianie (przy przewijaniu o całe piksele ułamek się nie zmienia).
   */
  function ustawPlotno(l: number, t: number, w: number, h: number) {
    const k = `${l.toFixed(3)} ${t.toFixed(3)} ${w.toFixed(3)} ${h.toFixed(3)}`;
    if (!cv || k === polozenie) return;
    polozenie = k;
    cv.style.left = `${l}px`;
    cv.style.top = `${t}px`;
    cv.style.width = `${w}px`;
    cv.style.height = `${h}px`;
  }
  const gestoscDuza = () => Math.min(devicePixelRatio || 1, 3);
  /** płótno na miejscu w px urządzenia, tak samo jak liczy je klatka (zapas, całe piksele) */
  function pikseleMiejsca(): [number, number] {
    const g = gestoscMiejsca(),
      d = devicePixelRatio || 1;
    let w = W * (1 + 2 * MX),
      h = H * (1 + 2 * M);
    if (Math.abs(g - d) < 0.01) {
      const n = krokPiksela(d);
      w = Math.max(n, Math.round(w / n) * n);
      h = Math.max(n, Math.round(h / n) * n);
    }
    return [w * g, h * g];
  }

  function kadrDla(w: number, h: number, przes: number, gora: number, wys: number): Kadr {
    const bh = h * wys,
      s = Math.max(w / iw, bh / ih),
      dw = iw * s,
      dh = ih * s,
      ox = (w - dw) * 0.5,
      oy = (bh - dh) * 0.3;
    return [-ox / dw, (-(gora * h + przes) - oy) / dh, w / dw, h / dh];
  }
  const kadrMiejsca = () => kadrDla(W, H, ty, -0.05, 1.1);

  function duzyProst(w: number, h: number): Prost {
    const waski = w < 700;
    const maxW = w - 2 * (waski ? 14 : 48),
      maxH = waski ? h - 128 : h * 0.88;
    const A = clamp(maxW / maxH, Math.min(0.74, iw / ih), iw / ih);
    let bw = maxW,
      bh = bw / A;
    if (bh > maxH) {
      bh = maxH;
      bw = bh * A;
    }
    return { x: w / 2, y: h / 2, w: bw, h: bh };
  }
  const rogDuzy = (p: Prost) => clamp(0.055 * Math.min(p.w, p.h), 28, 56);

  /** kotwice na zdjęciu w jego miejscu (płótno sekcji) */
  function ulozMiejsce(odNowa: boolean) {
    if (!tk || !W) return;
    tk.uloz(W * (0.5 + MX), H * (0.5 + M), W, H, odNowa);
  }

  /* ---------- płótno widać albo nie (zamiast <img>) ---------- */
  function pokaz(on: boolean) {
    if (widac === on) return;
    widac = on;
    if (cv) cv.style.visibility = on ? "visible" : "";
    el.ramka.style.visibility = on ? "hidden" : "";
  }

  /* ---------- pętla ---------- */
  function obudz() {
    if (!spi || !gotowa || bezGL || !zyje) return;
    spi = false;
    cisza = 0;
    tPop = -1;
    syPop = NaN;
    acc = 0;
    window.clearTimeout(odpoczynek);
    wKlatce(zadanie);
  }

  const zadanie: Zadanie = {
    czytaj() {
      const o = okno();
      vw = o.w;
      vh = o.h;
      sy = przewiniecie();
      const r = el.przycisk.getBoundingClientRect();
      rect = { left: r.left, top: r.top, width: r.width, height: r.height };
      /* przesunięcie paralaksy z CSS (oś widoku): tkanina pokazuje ten sam kadr co <img> */
      if (tryb === "miejsce" || tryb === "zamyka" || start) {
        const t = paralaksa() ? getComputedStyle(el.obraz).transform : "none";
        ty = t && t !== "none" ? new DOMMatrixReadOnly(t).m42 : 0;
      }
    },
    pisz(t) {
      klatka(t);
      if (!spi) wKlatce(zadanie);
    },
  };

  function klatka(t: number) {
    if (!gotowa || !tk || !gl || !cv || !dane || !gl.dziala()) {
      spi = true;
      return;
    }
    const dt = tPop < 0 ? 1 / 60 : clamp((t - tPop) / 1000, 0, 0.05);
    tPop = t;

    /* początek lotu: płótno przechodzi do nakładki (cały ekran), tkanina zostaje w tym samym miejscu ekranu */
    if (start === "otworz") {
      start = null;
      const ox = rect.left - MX * W,
        oy = rect.top - M * H;
      tk.przesun(ox, oy);
      el.nakladka.insertBefore(cv, el.x);
      cv.classList.add("duzy");
      cv.style.left = cv.style.width = cv.style.top = cv.style.height = "";
      polozenie = "";
      z0 = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, w: W, h: H };
      duzyP = z1 = duzyProst(vw, vh);
      r0 = rCss;
      r1 = rogDuzy(z1);
      k0 = kadrMiejsca();
      k1 = kadrDla(z1.w, z1.h, 0, 0, 1);
      tlo0 = 0;
      mix0 = 0;
      m0 = t;
      pierwszaLotu = true;
      sily.zryw = 0.001;
      sily.zt = 0;
      sily.zx = Number.isNaN(zx) ? z0.x : zx;
      sily.zy = Number.isNaN(zy) ? z0.y : zy;
      if (chwyt) puscChwyt();
    } else if (start === "zamknij") {
      start = null;
      if (chwyt) puscChwyt();
      z0 = { x: P.x + odsX, y: P.y + odsY, w: P.w, h: P.h };
      odsX = odsY = 0;
      z1 = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, w: W, h: H };
      r0 = rTeraz;
      r1 = rCss;
      k0 = kTeraz;
      k1 = kadrMiejsca();
      tlo0 = tloTeraz;
      mix0 = mixT;
      m0 = t;
      pierwszaLotu = true;
      sily.zryw = 0.001;
      sily.zt = 0;
      sily.zx = z0.x;
      sily.zy = z0.y - z0.h * 0.5;
    }

    /* wiatr od przewijania (tylko na miejscu: w dużym widoku strona stoi) */
    if (tryb === "miejsce") {
      if (Number.isNaN(syPop)) syPop = sy;
      const v = (sy - syPop) / dt;
      syPop = sy;
      vGlad += (v - vGlad) * (1 - Math.exp(-dt / 0.06));
      if (Math.abs(vGlad) < 3) vGlad = 0;
    } else vGlad = 0;
    sily.wiatr = Math.sign(vGlad) * (1 - Math.exp(-Math.abs(vGlad) / WIATR));

    /* układ: na miejscu, w locie albo duży widok */
    let p = 1;
    if (tryb === "miejsce") {
      if (tk.szer !== W || tk.wys !== H) ulozMiejsce(false);
      /* strona odjechała spod stojącej myszy (przeglądarka nie zawsze zgłasza wtedy wyjście) */
      if (nad && !chwyt && (wx < rect.left || wx > rect.left + rect.width || wy < rect.top || wy > rect.top + rect.height)) nad = false;
      P = { x: W * (0.5 + MX), y: H * (0.5 + M), w: W, h: H };
      rTeraz = rCss;
      kTeraz = kadrMiejsca();
      sily.sztywnosc = 1;
      sily.lot = 0;
    } else if (tryb === "otwiera" || tryb === "zamyka") {
      /* pierwsza klatka po starcie niesie wspólną pracę strony (blokada albo powrót przewijania, pasek, przemalowanie):
         gdy trwa długo, lot rusza od zwykłego kroku zamiast przeskoczyć ten czas (tkanina jeszcze stoi, widać tylko
         chwilę zwłoki, nie szarpnięcie) */
      if (pierwszaLotu && t > m0) {
        pierwszaLotu = false;
        if (t - m0 > 34) m0 = t - 1000 / 60;
      }
      const u = clamp((t - m0) / (tryb === "otwiera" ? OTWIERA : ZAMYKA));
      p = LOT(u);
      if (nowyRozmiar && tryb === "otwiera") z1 = duzyP = duzyProst(vw, vh);
      nowyRozmiar = false;
      /* w drodze powrotnej strona już działa (można ją przewinąć): cel to zdjęcie tam, gdzie jest w tej klatce */
      if (tryb === "zamyka") {
        z1 = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, w: W, h: H };
        k1 = kadrMiejsca();
      }
      const luk = Math.sin(Math.PI * p);
      P = { x: mix(z0.x, z1.x, p), y: mix(z0.y, z1.y, p) - luk * 0.035 * vh, w: mix(z0.w, z1.w, p), h: mix(z0.h, z1.h, p) };
      rTeraz = mix(r0, r1, p) + luk * 0.09 * Math.min(P.w, P.h);
      kTeraz = [mix(k0[0], k1[0], p), mix(k0[1], k1[1], p), mix(k0[2], k1[2], p), mix(k0[3], k1[3], p)];
      tloTeraz = tryb === "otwiera" ? mix(tlo0, 1, p) : tlo0 * (1 - p);
      el.tlo.style.opacity = tloTeraz.toFixed(3);
      if (tryb === "zamyka") mixT = mix0 * (1 - p);
      sily.sztywnosc = 2.4;
      sily.lot = luk * (tryb === "otwiera" ? 0.05 : 0.035);
      tk.uloz(P.x, P.y, P.w, P.h);
      if (u >= 1) {
        if (tryb === "otwiera") tryb = "duzy";
        else {
          koniecZamykania();
          P = { x: W * (0.5 + MX), y: H * (0.5 + M), w: W, h: H };
        }
      }
    } else {
      if (nowyRozmiar) duzyP = duzyProst(vw, vh);
      nowyRozmiar = false;
      P = duzyP;
      rTeraz = rogDuzy(P);
      kTeraz = kadrDla(P.w, P.h, 0, 0, 1);
      sily.sztywnosc = 1;
      sily.lot = 0;
      /* przeciąganie w dużym widoku: cała tkanina idzie za palcem (w dół prawie 1:1, bo w dół się zamyka), sam chwyt tylko lekko ciągnie materiał */
      let cx = 0,
        cy = 0;
      if (chwyt?.duzy) {
        const dx = wx - chwyt.sx,
          dy = wy - chwyt.sy;
        cx = dx * 0.4;
        cy = dy > 0 ? dy * 0.82 : dy * 0.18;
      }
      odsX = cx;
      odsY = cy;
      odsG += (odsY - odsG) * (1 - Math.exp(-dt / 0.06));
      tk.uloz(P.x + odsX, P.y + odsY, P.w, P.h);
      tloTeraz = 1 - clamp(odsG / (0.55 * vh)) * 0.6;
      el.tlo.style.opacity = tloTeraz.toFixed(3);
    }
    if (!tk || !cv) return;
    /* ostrzejsze zdjęcie (wgrywane paskami w wolnych chwilach): przenikanie, gdy tylko jest gotowe, także w locie */
    if (tryb === "otwiera" || tryb === "duzy") {
      if (mixOd < 0 && gl.maZdjecie(1)) mixOd = t;
      mixT = mixOd >= 0 ? clamp((t - mixOd) / PRZENIKA) : 0;
    }

    /* płótno: na miejscu zapas wokół zdjęcia, w nakładce cały ekran */
    const naMiejscu = tryb === "miejsce";
    const ox = naMiejscu ? rect.left - MX * W : 0,
      oy = naMiejscu ? rect.top - M * H : 0;
    K.gestosc = naMiejscu ? gestoscMiejsca() : gestoscDuza();
    const g = K.gestosc,
      d = devicePixelRatio || 1;
    if (naMiejscu && Math.abs(g - d) < 0.01) {
      /* położenie i rozmiar w całych pikselach CSS i ekranu naraz: przy 781,5 px CSS (tablet @2) warstwa i tak dostawała
         782, czyli skalę 1,0006 i rozmycie o 40% */
      const n = krokPiksela(d),
        xs = Math.round(ox / n) * n,
        ys = Math.round(oy / n) * n;
      K.W = Math.max(n, Math.round((W * (1 + 2 * MX)) / n) * n);
      K.H = Math.max(n, Math.round((H * (1 + 2 * M)) / n) * n);
      K.prz[0] = ox - xs;
      K.prz[1] = oy - ys;
      ustawPlotno(xs - rect.left, ys - rect.top, K.W, K.H);
    } else if (naMiejscu) {
      /* płótno rzadsze niż ekran (telefon @3, retina): kompozytor i tak je powiększa, więc dociąganie do piksela nic nie
         daje, a przy skali 1,5 przesuwało obraz o piksel względem <img>; zostaje zapas w procentach z CSS */
      if (polozenie) zapasBokow();
      K.W = W * (1 + 2 * MX);
      K.H = H * (1 + 2 * M);
      K.prz[0] = K.prz[1] = 0;
    } else {
      K.W = vw;
      K.H = vh;
      K.prz[0] = K.prz[1] = 0;
    }
    K.C[0] = P.x + (naMiejscu ? 0 : odsX);
    K.C[1] = P.y + (naMiejscu ? 0 : odsY);
    K.F = 2.6 * P.h;

    /* wgniecenie pod myszą albo palcem */
    const ksCel = chwyt ? 0 : nacisk ? 0.85 : nad ? 1 : 0;
    ks += (ksCel - ks) * (1 - Math.exp(-dt / 0.09));
    if (Math.abs(ks - ksCel) < 0.002) ks = ksCel;
    sily.ks = ks;
    sily.kx = wx - ox;
    sily.ky = wy - oy;
    /* mysz nad zdjęciem: cała tkanina łagodnie się unosi (wolniej niż dołek, jak wdech) i oddycha; oddech gaśnie po ODDECH_PO bez ruchu */
    const unCel = nad && !chwyt && !nacisk && (tryb === "miejsce" || tryb === "duzy") ? 1 : 0;
    un += (unCel - un) * (1 - Math.exp(-dt / 0.3));
    if (Math.abs(un - unCel) < 0.002) un = unCel;
    const odCel = unCel && t - tRuchu < ODDECH_PO ? 1 : 0;
    oddech += (odCel - oddech) * (1 - Math.exp(-dt / (odCel ? 0.7 : 1)));
    if (Math.abs(oddech - odCel) < 0.004) oddech = odCel;
    sily.unies = un * (1 + 0.32 * oddech * Math.sin((2 * Math.PI * sily.t) / ODDECH));
    K.kursor[0] = sily.kx - K.C[0];
    K.kursor[1] = sily.ky - K.C[1];
    K.kursor[2] = ks;

    /* chwyt: najbliższy punkt jedzie za wskaźnikiem (z perspektywą), do granicy, dalej jak guma */
    if (chwyt) {
      const sx = wx - ox,
        sy2 = wy - oy;
      if (Number.isNaN(chwyt.ox)) {
        const k = tk.najblizszy(sx, sy2, K.C[0], K.C[1], K.F);
        const s = K.F / Math.max(K.F - tk.z[k], K.F * 0.2);
        chwyt.ox = K.C[0] + (tk.x[k] - K.C[0]) * s - sx;
        chwyt.oy = K.C[1] + (tk.y[k] - K.C[1]) * s - sy2;
        tk.zlap(k);
      }
      const k = tk.trzymany;
      if (k >= 0) {
        const lift = (chwyt.duzy ? 0.05 : 0.07) * P.h,
          f = (K.F - lift) / K.F;
        let tx = K.C[0] + (sx + chwyt.ox - K.C[0]) * f - tk.ax[k],
          ty2 = K.C[1] + (sy2 + chwyt.oy - K.C[1]) * f - tk.ay[k];
        const d = Math.hypot(tx, ty2),
          L = (chwyt.duzy ? 0.16 : 0.2) * P.h;
        if (d > 1e-3) {
          const g = (L * Math.tanh(d / L)) / d;
          tx *= g;
          ty2 *= g;
        }
        tk.tx = tk.ax[k] + tx;
        tk.ty = tk.ay[k] + ty2;
        tk.tz = lift;
      }
    }

    /* fala oderwania (lot) */
    if (sily.zryw > 0) {
      const dl = tryb === "zamyka" ? 0.7 : 0.85;
      sily.zryw = sily.zt < dl ? Math.max(0.001, Math.sin((Math.PI * sily.zt) / dl)) * (tryb === "zamyka" ? 0.6 : 1) : 0;
    }

    /* fizyka: stały krok 1/120 s; gdy klatki się wloką, tkanina zwalnia zamiast liczyć coraz więcej (telefon 2, komputer 3 kroki) */
    acc += dt;
    let n = 0;
    const maxKrokow = dotyk ? 2 : 3;
    while (acc >= KROK && n < maxKrokow) {
      tk.krok(sily);
      sily.t += KROK;
      if (sily.zryw > 0) sily.zt += KROK;
      acc -= KROK;
      n++;
    }
    if (n === maxKrokow) acc = 0;

    /* rysunek */
    tk.doTekstury(dane);
    gl.pozycje(dane);
    K.rozm[0] = P.w;
    K.rozm[1] = P.h;
    K.rog = 1.6 * rTeraz;
    K.kadr[0] = kTeraz[0];
    K.kadr[1] = kTeraz[1];
    K.kadr[2] = kTeraz[2];
    K.kadr[3] = kTeraz[3];
    K.mix = mixT;
    const w = naMiejscu ? 0 : tryb === "duzy" ? 1 : tryb === "otwiera" ? p : 1 - p;
    K.cien.sila = mix(0.36, 0.3, w);
    K.cien.baza = 0.6 * w;
    K.cien.r = mix(0.02, 0.045, w) * P.h + 0.45 * tk.srZ;
    K.cien.pod[0] = 0;
    K.cien.pod[1] = 0.03 * P.h * w;
    K.krycie = 1;
    if (gl.rysuj(K)) pokaz(true);

    /* sen: nic nie jedzie, nikt nie trzyma, przewijanie stoi */
    const jedzie =
      tryb === "otwiera" ||
      tryb === "zamyka" ||
      !!chwyt ||
      nacisk ||
      sily.wiatr !== 0 ||
      ks !== ksCel ||
      un !== unCel ||
      oddech > 0 ||
      sily.zryw > 0 ||
      (tryb === "duzy" && mixOd >= 0 && mixT < 1);
    cisza = !jedzie && tk.maxV2 < 4e-4 ? cisza + 1 : 0;
    /* na miejscu bez kursora czeka, aż tkanina naprawdę leży (pół piksela), najwyżej ok. 1,5 s ciszy; wtedy wraca <img> */
    const doZdjecia = tryb === "miejsce" && ks === 0 && un === 0;
    if (cisza > 10 && (!doZdjecia || tk.maxD2 < 0.25 || cisza > 90)) {
      spi = true;
      if (doZdjecia) {
        tk.zeruj();
        pokaz(false);
        stan("gotowa");
        odpoczynek = window.setTimeout(() => {
          if (spi && !widac) gl?.odpocznij();
        }, 2000);
      }
    } else if (tryb === "miejsce") stan("ruch");
  }

  /* ---------- otwieranie i zamykanie ---------- */
  /** ostatnia czynność w oknie z klawiatury: tylko wtedy po zamknięciu widać obwódkę fokusu na zdjęciu */
  let zKlawiatury = false;
  const wskaznikWOknie = () => {
    zKlawiatury = false;
  };
  function klawisz(e: KeyboardEvent) {
    zKlawiatury = true;
    if (e.key === "Escape") {
      e.preventDefault();
      zamknij();
    } else if (e.key === "Tab") {
      e.preventDefault();
      el.x.focus();
    }
  }
  function rozmiar() {
    nowyRozmiar = true;
    if (zapas) ustawZapas(duzyProst(innerWidth, innerHeight));
    else obudz();
  }

  /**
   * Fokus po najbliższej klatce: focus() sprawdza, czy element da się zaznaczyć, więc liczy style (tuż po html.stop
   * i nakładce: całej strony) w samym kliknięciu; po klatce style są już policzone i fokus nic nie kosztuje.
   */
  function fokusPoKlatce(f: () => void) {
    wKlatce({ pisz: () => window.setTimeout(() => zyje && f(), 0) });
  }

  function otworz(px = NaN, py = NaN, klaw = false) {
    if (tryb !== "miejsce" || zapas || el.nakladka.hasAttribute("data-on")) return;
    const lot = gotowa && !bezGL && !mniej && !!tk && !!cv && !!gl?.dziala();
    /* najpierw pomiary, póki układ jest czysty (prostokąt zdjęcia, a w zatrzymaniu Lenis czyta przewinięcie), potem
       zapisy: odwrotnie każdy pomiar liczył w samym kliknięciu style i układ całej strony po html.stop i nakładce */
    const t = performance.now();
    if (lot) zadanie.czytaj?.(t);
    const r = lot ? null : el.przycisk.getBoundingClientRect();
    zatrzymajPrzewijanie();
    powrot = el.przycisk;
    zKlawiatury = klaw;
    zablokowana = true;
    if (lot) {
      /* klatkę przed lotem, jeszcze w kliknięciu: płótno przechodzi do nakładki, dostaje rozmiar ekranu i rysuje tkaninę
         tam, gdzie leżała; klatki lotu nie przenoszą już niczego w DOM ani nie zmieniają płótna */
      tryb = "otwiera";
      zx = px;
      zy = py;
      stan("duzy");
      nacisk = false;
      obudz();
      start = "otworz";
      klatka(t);
      if (duzeBm) wgrajDuze();
      else void wczytajDuze();
    } else if (r) otworzZapas(r);
    el.nakladka.setAttribute("data-on", "");
    addEventListener("pointerdown", wskaznikWOknie, true);
    addEventListener("keydown", klawisz);
    addEventListener("resize", rozmiar);
    stanStrony.ustaw({ podglad: true });
    const cel = matchMedia("(hover: none)").matches ? el.nakladka : el.x;
    fokusPoKlatce(() => {
      if (zablokowana && el.nakladka.hasAttribute("data-on")) cel.focus({ preventScroll: true });
    });
    if (!mniej) animuj(el.x, [{ opacity: 0, transform: "scale(.5) rotate(-90deg)" }, { opacity: 1, transform: "none" }], { duration: 560, delay: 260, easing: EXPO, fill: "backwards" });
  }

  function zamknij() {
    if (!el.nakladka.hasAttribute("data-on")) return;
    if (zapas) return zamknijZapas();
    if (tryb === "otwiera" || tryb === "duzy") {
      tryb = "zamyka";
      start = "zamknij";
      if (!mniej) animuj(el.x, [{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: "forwards" });
      /* strona wraca dopiero klatkę po wylądowaniu (zakoncz): odblokowana w trakcie lotu budziła swoje pętle (pasek
         wjeżdża, czat co klatkę mierzy go od nowa) i każda klatka powrotu liczyła układ całej strony; nakładka już teraz
         przepuszcza wskaźnik i znika po wylądowaniu */
      el.nakladka.setAttribute("data-zamyka", "");
      spi = true;
      obudz();
    }
  }

  function koniecZamykania() {
    if (tk && cv) {
      const ox = rect.left - MX * W,
        oy = rect.top - M * H;
      tk.przesun(-ox, -oy);
      cv.classList.remove("duzy");
      zapasBokow();
      el.miejsce.appendChild(cv);
      ulozMiejsce(false);
    }
    tryb = "miejsce";
    syPop = NaN;
    gl?.zwolnijZdjecie(1);
    mixT = 0;
    mixOd = -1;
    porzucDuze();
    zakoncz(true);
  }

  /** strona wraca: przewijanie, pasek i reszta (podgląd), fokus na zdjęcie */
  function odblokuj() {
    if (!zablokowana) return;
    zablokowana = false;
    removeEventListener("keydown", klawisz);
    removeEventListener("resize", rozmiar);
    removeEventListener("pointerdown", wskaznikWOknie, true);
    wznowPrzewijanie();
    stanStrony.ustaw({ podglad: false });
    const p = powrot,
      klaw = zKlawiatury;
    powrot = null;
    if (p)
      fokusPoKlatce(() => {
        const a = document.activeElement;
        if (zablokowana || !p.isConnected || (a && a !== document.body && !el.nakladka.contains(a))) return;
        if (!klaw) {
          p.setAttribute("data-cicho", "");
          p.addEventListener("blur", () => p.removeAttribute("data-cicho"), { once: true });
        }
        p.focus({ preventScroll: true });
      });
  }

  /**
   * Nakładka znika, strona wraca. odrocz: powrót strony (przemalowanie całej strony, pasek, podgląd) w osobnym zadaniu
   * po klatce lądowania, żeby lądowanie i powrót nie składały się w jedną długą klatkę.
   */
  function zakoncz(odrocz = false) {
    if (!odrocz) odblokuj();
    for (const a of animacje.splice(0)) a.cancel();
    el.nakladka.removeAttribute("data-on");
    el.nakladka.removeAttribute("data-zamyka");
    el.tlo.style.opacity = "";
    stan(gotowa ? "ruch" : "img");
    /* nowe otwarcie w międzyczasie zostawia blokadę w spokoju */
    if (odrocz)
      window.setTimeout(() => {
        if (zyje && tryb === "miejsce" && !el.nakladka.hasAttribute("data-on")) odblokuj();
      }, 0);
  }

  /** wgrywanie paskami w wolnych chwilach strony; true, gdy tekstura gotowa */
  function wgrajWTle(w: Wgrywanie) {
    return new Promise<boolean>((ok) => {
      const krok = (d?: IdleDeadline) => {
        if (!zyje) return ok(false);
        const r = w.dalej(d ? clamp(d.timeRemaining() - 1, 2, 10) : 4);
        if (r) ok(r > 0);
        else pozniej(krok);
      };
      pozniej(krok);
    });
  }

  /**
   * Ostrzejsze zdjęcie do dużego widoku: największy plik w pełnej rozdzielczości, gdy zwykła tekstura jest mniejsza.
   * Bez przeskalowania w wątku: plik pomniejszony pod rozmiar ekranu (albo mniejszy plik) i potem jeszcze raz próbkowany
   * w shaderze wychodził w dużym widoku miękciej niż na 3101 (laplasjan -10..-20% przy DPR 1 i 2). Nie wgrywa się nic
   * tylko wtedy, gdy zwykła tekstura już jest całym największym plikiem.
   */
  function potrzebaDuzego() {
    const pl = plikiZ(el.obraz.srcset);
    if (!pl.length) return null;
    const plik = pl[pl.length - 1];
    return plik.w > szer0 ? { url: plik.u, plik: plik.w, szer: plik.w } : null;
  }

  /** pobranie i rozpakowanie w wątku (przy dotknięciu, najechaniu albo otwarciu); wgrywa się dopiero przy otwarciu */
  async function wczytajDuze() {
    if (duzeLaduje || duzeBm || !gl || gl.maLubWgrywa(1)) return;
    const q = potrzebaDuzego();
    if (!q) return;
    duzeLaduje = true;
    try {
      const b = await (await fetch(q.url)).blob();
      let bm: ImageBitmap | HTMLImageElement | null = await obrazWTle(
        b,
        q.szer < q.plik ? { resizeWidth: q.szer, resizeHeight: Math.round((q.szer * ih) / iw), resizeQuality: "high" } : undefined,
        true,
      );
      if (!bm) {
        const im = new Image();
        im.src = URL.createObjectURL(b);
        await im.decode();
        URL.revokeObjectURL(im.src);
        bm = im;
      }
      if (!zyje || !gl) {
        if ("close" in bm) bm.close();
        return;
      }
      if (tryb !== "otwiera" && tryb !== "duzy" && !duzeChce) {
        if ("close" in bm) bm.close();
        return;
      }
      duzeBm = bm;
      if (tryb === "otwiera" || tryb === "duzy") wgrajDuze();
      else {
        window.clearTimeout(zegarDuze);
        zegarDuze = window.setTimeout(porzucDuze, DUZE_CZEKA);
      }
    } catch {
      /* zostaje zwykłe zdjęcie */
    } finally {
      duzeLaduje = false;
    }
  }
  function wgrajDuze() {
    window.clearTimeout(zegarDuze);
    const bm = duzeBm;
    duzeBm = null;
    if (!bm || !gl) {
      if (bm && "close" in bm) bm.close();
      return;
    }
    const w = gl.wgraj(bm, 1);
    if (w)
      void wgrajWTle(w).then((ok) => {
        if (ok && (tryb === "otwiera" || tryb === "duzy")) obudz();
      });
  }
  function porzucDuze() {
    window.clearTimeout(zegarDuze);
    if (duzeBm && "close" in duzeBm) duzeBm.close();
    duzeBm = null;
  }

  /* ---------- duży widok bez WebGL: zwykłe zdjęcie, przejście scale + opacity ---------- */
  function ustawZapas(b: Prost) {
    const d = el.duzy;
    d.style.left = `${b.x - b.w / 2}px`;
    d.style.top = `${b.y - b.h / 2}px`;
    d.style.width = `${b.w}px`;
    d.style.height = `${b.h}px`;
    d.style.clipPath = `path("${squircle(b.w, b.h, rogDuzy(b))}")`;
    /* object-fit: cover: zdjęcie na ekranie ma szerokość większego z boków (na telefonie wysokość ramki), nie ramki */
    d.sizes = `${Math.round(Math.max(b.w, (b.h * iw) / ih))}px`;
  }
  /** r: prostokąt zdjęcia zmierzony przed zapisami (inaczej pomiar liczy układ w samym kliknięciu) */
  function otworzZapas(r: DOMRect) {
    const b = duzyProst(innerWidth, innerHeight),
      d = el.duzy;
    zapas = true;
    stan("duzy");
    if (!d.getAttribute("src")) {
      d.srcset = "/newsletter/zdjecie-1280.webp 1280w, /newsletter/zdjecie-1920.webp 1920w";
      d.src = "/newsletter/zdjecie-1280.webp";
    }
    ustawZapas(b);
    d.style.visibility = "visible";
    el.tlo.style.opacity = "1";
    if (mniej) {
      animuj(d, [{ opacity: 0, transform: "scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 280, easing: EXPO });
      animuj(el.tlo, [{ opacity: 0 }, { opacity: 1 }], { duration: 280 });
      return;
    }
    const s = r.width / b.w;
    pokaz(false);
    el.ramka.style.visibility = "hidden";
    /* mgła tą samą krzywą i w tym samym czasie co zdjęcie: osobno (500 ms liniowo przy zdjęciu w 125 ms prawie
       na miejscu) przez chwilę prześwitywał spod niej tekst strony */
    const przejscie = { duration: 620, easing: EXPO };
    animuj(
      d,
      [
        { transform: `translate(${r.left + r.width / 2 - b.x}px, ${r.top + r.height / 2 - b.y}px) scale(${s})`, opacity: 0.4 },
        { opacity: 1, offset: 0.3 },
        { transform: "none", opacity: 1 },
      ],
      przejscie,
    );
    animuj(el.tlo, [{ opacity: 0 }, { opacity: 1 }], przejscie);
  }
  function zamknijZapas() {
    const d = el.duzy;
    if (d.dataset.zamyka) return;
    const r = el.przycisk.getBoundingClientRect(),
      b = duzyProst(innerWidth, innerHeight),
      s = r.width / b.w;
    d.dataset.zamyka = "1";
    const koniec = () => {
      delete d.dataset.zamyka;
      d.style.visibility = "";
      el.ramka.style.visibility = "";
      zapas = false;
      zakoncz();
    };
    const przejscie: KeyframeAnimationOptions = mniej ? { duration: 220, fill: "forwards" } : { duration: 520, easing: "cubic-bezier(.6,0,.2,1)", fill: "forwards" };
    const a = mniej
      ? animuj(d, [{ opacity: 1 }, { opacity: 0 }], przejscie)
      : animuj(
          d,
          [
            { transform: "none", opacity: 1 },
            { opacity: 1, offset: 0.7 },
            { transform: `translate(${r.left + r.width / 2 - b.x}px, ${r.top + r.height / 2 - b.y}px) scale(${s})`, opacity: 0 },
          ],
          przejscie,
        );
    animuj(el.tlo, [{ opacity: 1 }, { opacity: 0 }], przejscie);
    animuj(el.x, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" });
    a.finished.then(koniec, koniec);
  }

  /* ---------- przygotowanie i zwolnienie WebGL ---------- */
  function utrata() {
    bezGL = true;
    const bylOtwarty = tryb !== "miejsce";
    bezKlatki(zadanie);
    spi = true;
    gotowa = false;
    chwyt = null;
    gl?.zniszcz();
    gl = null;
    cv?.remove();
    cv = null;
    tk = null;
    widac = false;
    el.ramka.style.visibility = "";
    stan("img");
    if (bylOtwarty) {
      tryb = "miejsce";
      if (start === "zamknij" || el.tlo.style.opacity === "0") {
        zakoncz();
        return;
      }
      zapas = true;
      /* utrata w drodze powrotnej: zostaje otwarty zwykły widok, więc nakładka znów łapie wskaźnik (krzyżyk, tło) */
      el.nakladka.removeAttribute("data-zamyka");
      const b = duzyProst(innerWidth, innerHeight);
      if (!el.duzy.getAttribute("src")) {
        el.duzy.srcset = "/newsletter/zdjecie-1280.webp 1280w, /newsletter/zdjecie-1920.webp 1920w";
        el.duzy.src = "/newsletter/zdjecie-1280.webp";
      }
      ustawZapas(b);
      el.duzy.style.visibility = "visible";
      el.tlo.style.opacity = "1";
      el.ramka.style.visibility = "hidden";
    }
  }

  async function przygotuj() {
    if (gl || bezGL || mniej || laduje || !zyje) return;
    laduje = true;
    try {
      const im = el.obraz;
      if (!im.complete || !im.naturalWidth) await im.decode().catch(() => undefined);
      if (!im.naturalWidth || !blisko || mniej || !zyje) return;
      iw = im.naturalWidth;
      ih = im.naturalHeight;
      const b = await (await fetch(im.currentSrc || im.src)).blob();
      const potrzeba = Math.round(Math.max(W, H * 1.1 * (iw / ih)) * gestoscMiejsca() * 1.3);
      const bm = await obrazWTle(b, potrzeba < szerokoscPliku(im) ? { resizeWidth: potrzeba, resizeHeight: Math.round((potrzeba * ih) / iw), resizeQuality: "high" } : undefined);
      await new Promise<void>((ok) => ("requestIdleCallback" in window ? requestIdleCallback(() => ok(), { timeout: 400 }) : setTimeout(ok, 30)));
      if (!blisko || mniej || !zyje || gl) {
        bm?.close();
        return;
      }
      const c = document.createElement("canvas");
      c.className = "nl-tk";
      c.setAttribute("aria-hidden", "true");
      c.width = c.height = 1;
      const asp = W && H ? W / H : 1.06,
        ny = dotyk ? 12 : 17,
        nx = clamp(Math.round(ny * asp), 6, 28);
      const g = await stworzTkanineGL(c, nx, ny, dotyk ? 3 : 4, utrata, wolnaChwila);
      if (!g || g === "przerwane") {
        /* przerwane (odjechano od sekcji): następnym razem od nowa; null: naprawdę bez WebGL2 */
        if (!g) bezGL = true;
        bm?.close();
        return;
      }
      /* tekstura paskami w wolnych chwilach (płótno powstaje ekran przed sekcją, zwykle w trakcie przewijania) */
      const wg = g.wgraj(bm ?? im, 0);
      if (!wg || !(await wgrajWTle(wg)) || !blisko || mniej || !zyje) {
        g.zniszcz();
        return;
      }
      szer0 = wg.szer;
      cv = c;
      gl = g;
      tk = new Tkanina(nx, ny, dotyk ? 4 : 6);
      dane = new Float32Array((nx + 2) * (ny + 2) * 4);
      ulozMiejsce(true);
      zapasBokow();
      el.miejsce.appendChild(c);
      /* rozgrzewka w wolnej chwili: sterownik kończy program przy pierwszym rysunku, nie w pierwszej klatce ruchu. Płótno
         zostaje 1x1 px (bez zmiany rozmiaru, która czekałaby na procesor graficzny, czyli też na tę kompilację); rozmiar
         na miejsce dostaje w następnej wolnej chwili, gdy procesor graficzny już skończył */
      tk.doTekstury(dane);
      g.pozycje(dane);
      K.W = K.H = 1;
      K.gestosc = 1;
      K.cien.sila = 0.3;
      g.rysuj(K);
      await wolnaChwila();
      if (!zyje || gl !== g) return;
      if (W && tryb === "miejsce") g.rozmiar(...pikseleMiejsca());
      gotowa = true;
      stan("gotowa");
      if (nad) obudz();
      else {
        /* nieruszona przez chwilę oddaje pamięć jak po każdym uśpieniu (obudz() kasuje ten zegar) */
        window.clearTimeout(odpoczynek);
        odpoczynek = window.setTimeout(() => {
          if (spi && !widac) gl?.odpocznij();
        }, 6000);
      }
    } catch {
      /* bez tkaniny: zostaje zwykłe zdjęcie */
    } finally {
      laduje = false;
    }
  }

  function zwolnij() {
    if (tryb !== "miejsce" || zapas || !gl) return;
    bezKlatki(zadanie);
    spi = true;
    window.clearTimeout(odpoczynek);
    porzucDuze();
    chwyt = null;
    gl.zniszcz();
    gl = null;
    cv?.remove();
    cv = null;
    tk = null;
    dane = null;
    gotowa = false;
    widac = false;
    el.ramka.style.visibility = "";
    stan("img");
  }

  /* ---------- gesty na miejscu ---------- */
  function puscChwyt() {
    chwyt = null;
    tk?.pusc();
  }
  const naRuchMyszy = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    wx = e.clientX;
    wy = e.clientY;
    tRuchu = performance.now();
    if (chwyt && !chwyt.duzy) chwyt.dalej = Math.max(chwyt.dalej, Math.hypot(wx - chwyt.sx, wy - chwyt.sy));
    /* najechanie zapowiada kliknięcie: ostrzejsze zdjęcie (jeśli w ogóle potrzebne) rozpakowuje się zawczasu */
    if (!nad && gotowa && tryb === "miejsce") {
      duzeChce = true;
      void wczytajDuze();
    }
    nad = true;
    obudz();
  };
  const naWyjscie = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || chwyt) return;
    nad = false;
    obudz();
  };
  const naWcisniecie = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || tryb !== "miejsce" || !gotowa) return;
    wx = e.clientX;
    wy = e.clientY;
    chwyt = { duzy: false, id: e.pointerId, sx: wx, sy: wy, ox: NaN, oy: NaN, dalej: 0, t0: performance.now() };
    el.przycisk.setPointerCapture(e.pointerId);
    obudz();
  };
  const naPuszczenie = (e: PointerEvent) => {
    if (!chwyt || chwyt.duzy || e.pointerId !== chwyt.id) return;
    if (chwyt.dalej >= KLIK) polknij = true;
    puscChwyt();
    nad = e.type === "pointerup" && el.przycisk.matches(":hover");
    obudz();
  };
  const naKlik = (e: MouseEvent) => {
    if (polknij) {
      polknij = false;
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    otworz(e.detail ? e.clientX : NaN, e.detail ? e.clientY : NaN, !e.detail);
  };

  /* palec: decyduje touchmove (nieuśpiony) */
  let kto: "nikt" | "czeka" | "tkanina" | "strona" = "nikt",
    pid = 0,
    x0 = 0,
    y0 = 0,
    xs = 0,
    ys = 0,
    t0 = 0,
    dalej = 0,
    stukOk = false,
    zegar = 0;
  /** palec nie stuknął (przewija albo ciągnie): rozpakowane na zapas ostrzejsze zdjęcie nie jest potrzebne */
  const niePotrzebaDuzego = () => {
    duzeChce = false;
    porzucDuze();
  };
  const zlapPalcem = (x: number, y: number) => {
    niePotrzebaDuzego();
    kto = "tkanina";
    nacisk = false;
    chwyt = { duzy: false, id: -1, sx: x, sy: y, ox: NaN, oy: NaN, dalej: 0, t0 };
    obudz();
  };
  const przytrzymany = (od: number, ms: number) => {
    zegar = window.setTimeout(() => {
      if (kto !== "czeka") return;
      const teraz = performance.now();
      if (teraz - od > ms + 40) return przytrzymany(teraz, 60);
      wx = xs;
      wy = ys;
      zlapPalcem(xs, ys);
    }, ms);
  };
  const oddaj = () => {
    window.clearTimeout(zegar);
    niePotrzebaDuzego();
    if (kto === "tkanina") puscChwyt();
    kto = "strona";
    nacisk = false;
    obudz();
  };
  const moj = (e: TouchEvent) => Array.from(e.changedTouches).find((q) => q.identifier === pid);
  const dol = (e: TouchEvent) => {
    if (tryb !== "miejsce") return;
    if (e.touches.length > 1) return oddaj();
    const q = e.changedTouches[0],
      n = performance.now();
    window.clearTimeout(zegar);
    pid = q.identifier;
    x0 = xs = wx = q.clientX;
    y0 = ys = wy = q.clientY;
    t0 = n;
    dalej = 0;
    stukOk = n - ostStrona > PO_STRONIE;
    kto = "czeka";
    if (gotowa) {
      nacisk = true;
      obudz();
    }
    if (stukOk && gotowa) {
      przytrzymany(n, TRZYMA);
      /* może to stuknięcie: ostrzejsze zdjęcie do dużego widoku rozpakowuje się w wątku już teraz (porzucone,
         gdy palec jednak przewija albo ciągnie) */
      duzeChce = true;
      void wczytajDuze();
    }
  };
  const ruch = (e: TouchEvent) => {
    if (kto !== "czeka" && kto !== "tkanina") return;
    const q = moj(e);
    if (!q) return;
    const x = q.clientX,
      y = q.clientY,
      dx = x - x0,
      dy = y - y0,
      l = Math.hypot(dx, dy);
    dalej = Math.max(dalej, l);
    if (kto === "czeka" && l < PROG) {
      if (zegar && Math.hypot(x - xs, y - ys) > DRGA) {
        xs = x;
        ys = y;
        window.clearTimeout(zegar);
        przytrzymany(performance.now(), TRZYMA);
      }
      return;
    }
    if (!e.cancelable || (kto === "czeka" && (!gotowa || Math.abs(dy) > SKOS * Math.abs(dx)))) return oddaj();
    e.preventDefault();
    if (kto === "czeka") {
      window.clearTimeout(zegar);
      wx = x0 + (dx * PROG) / l;
      wy = y0 + (dy * PROG) / l;
      zlapPalcem(wx, wy);
    }
    wx = x;
    wy = y;
    obudz();
  };
  const gora = (e: TouchEvent) => {
    const q = moj(e);
    if (q && (kto === "czeka" || kto === "tkanina")) {
      window.clearTimeout(zegar);
      const byla = kto === "tkanina",
        klik = e.type === "touchend" && kto === "czeka" && stukOk && dalej < PROG && performance.now() - t0 < STUK;
      if (byla) puscChwyt();
      nacisk = false;
      kto = "nikt";
      obudz();
      if ((klik || byla) && e.cancelable) e.preventDefault();
      if (klik) otworz(q.clientX, q.clientY);
      else niePotrzebaDuzego();
    }
    if (!e.touches.length && kto !== "nikt") kto = "nikt";
  };
  const menu = (e: Event) => {
    if (kto === "czeka" || kto === "tkanina") e.preventDefault();
  };
  const naPrzewijanie = () => {
    ostStrona = performance.now();
    obudz();
  };

  /* ---------- gesty w dużym widoku (strona stoi, więc zwykłe zdarzenia wskaźnika) ---------- */
  const wNakladce = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && !chwyt) {
      wx = e.clientX;
      wy = e.clientY;
      tRuchu = performance.now();
      const p = duzyP;
      nad = !zapas && Math.abs(wx - p.x) < p.w / 2 && Math.abs(wy - p.y) < p.h / 2;
    }
    if (chwyt?.duzy && e.pointerId === chwyt.id) {
      wx = e.clientX;
      wy = e.clientY;
      chwyt.dalej = Math.max(chwyt.dalej, Math.hypot(wx - chwyt.sx, wy - chwyt.sy));
    }
    obudz();
  };
  const wcisnijNakladke = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target instanceof Node && el.x.contains(e.target))) return;
    if (zapas) {
      tloDol = { x: e.clientX, y: e.clientY };
      return;
    }
    if (tryb !== "duzy" || chwyt) return;
    const p = duzyP,
      wSrodku = Math.abs(e.clientX - p.x) < p.w / 2 + 8 && Math.abs(e.clientY - p.y) < p.h / 2 + 8;
    wx = e.clientX;
    wy = e.clientY;
    if (wSrodku) {
      chwyt = { duzy: true, id: e.pointerId, sx: wx, sy: wy, ox: NaN, oy: NaN, dalej: 0, t0: performance.now() };
      el.nakladka.setPointerCapture(e.pointerId);
      obudz();
    } else tloDol = { x: e.clientX, y: e.clientY };
  };
  const puscNakladke = (e: PointerEvent) => {
    if (chwyt?.duzy && e.pointerId === chwyt.id) {
      const c = chwyt,
        dx = e.clientX - c.sx,
        dy = e.clientY - c.sy,
        ms = Math.max(1, performance.now() - c.t0);
      if (e.type === "pointerup" && dy > 40 && dy > 1.2 * Math.abs(dx) && (dy > 0.12 * vh || dy / ms > 0.5)) {
        zamknij();
        return;
      }
      if (e.type === "pointerup" && c.dalej < KLIK && tk) tk.pchnij(e.clientX, e.clientY, 0.007);
      puscChwyt();
      obudz();
      return;
    }
    if (tloDol && e.type === "pointerup") {
      const dx = e.clientX - tloDol.x,
        dy = e.clientY - tloDol.y;
      tloDol = null;
      if (Math.hypot(dx, dy) < 10 || (dy > 70 && dy > 1.2 * Math.abs(dx))) zamknij();
    }
    tloDol = null;
  };
  const wyjdzZNakladki = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && !chwyt) {
      nad = false;
      obudz();
    }
  };

  /* ---------- podłączenie ---------- */
  const p = el.przycisk;
  p.addEventListener("pointerenter", naRuchMyszy);
  p.addEventListener("pointermove", naRuchMyszy);
  p.addEventListener("pointerleave", naWyjscie);
  p.addEventListener("pointerdown", naWcisniecie);
  p.addEventListener("pointerup", naPuszczenie);
  p.addEventListener("pointercancel", naPuszczenie);
  p.addEventListener("click", naKlik, true);
  p.addEventListener("touchstart", dol, { passive: true });
  p.addEventListener("touchmove", ruch, { passive: false });
  p.addEventListener("touchend", gora, { passive: false });
  p.addEventListener("touchcancel", gora);
  p.addEventListener("contextmenu", menu);
  const n = el.nakladka;
  n.addEventListener("pointermove", wNakladce);
  n.addEventListener("pointerdown", wcisnijNakladke);
  n.addEventListener("pointerup", puscNakladke);
  n.addEventListener("pointercancel", puscNakladke);
  n.addEventListener("pointerleave", wyjdzZNakladki);

  const ro = new ResizeObserver((es) => {
    const e = es[es.length - 1],
      b = e.borderBoxSize?.[0];
    W = b ? b.inlineSize : e.contentRect.width;
    H = b ? b.blockSize : e.contentRect.height;
    rCss = parseFloat(getComputedStyle(el.przycisk).getPropertyValue("--r")) || 56;
    const sz = document.documentElement.clientWidth;
    MX = W ? clamp((sz - W) / (2 * W) + 0.01, 0.04, M) : M;
    if (tryb === "miejsce") zapasBokow();
    if (tk && tryb === "miejsce") {
      ulozMiejsce(true);
      obudz();
    }
  });
  ro.observe(el.przycisk);

  const io = new IntersectionObserver(
    (es) => {
      blisko = es[es.length - 1].isIntersecting;
      window.clearTimeout(zegarZw);
      if (blisko) {
        addEventListener("scroll", naPrzewijanie, { passive: true });
        void przygotuj();
      } else {
        removeEventListener("scroll", naPrzewijanie);
        zegarZw = window.setTimeout(zwolnij, 2500);
      }
    },
    { rootMargin: "100% 0px" },
  );
  io.observe(el.miejsce);

  const zmianaRuchu = () => {
    mniej = mq.matches;
    if (mniej) zwolnij();
    else if (blisko) void przygotuj();
  };
  mq.addEventListener("change", zmianaRuchu);

  return {
    zamknij,
    zniszcz() {
      zyje = false;
      /* także tuż po wylądowaniu, zanim odroczony powrót strony zdążył się wykonać */
      if (el.nakladka.hasAttribute("data-on")) zakoncz();
      else odblokuj();
      bezKlatki(zadanie);
      window.clearTimeout(zegar);
      window.clearTimeout(zegarZw);
      window.clearTimeout(odpoczynek);
      porzucDuze();
      io.disconnect();
      ro.disconnect();
      mq.removeEventListener("change", zmianaRuchu);
      removeEventListener("scroll", naPrzewijanie);
      p.removeEventListener("pointerenter", naRuchMyszy);
      p.removeEventListener("pointermove", naRuchMyszy);
      p.removeEventListener("pointerleave", naWyjscie);
      p.removeEventListener("pointerdown", naWcisniecie);
      p.removeEventListener("pointerup", naPuszczenie);
      p.removeEventListener("pointercancel", naPuszczenie);
      p.removeEventListener("click", naKlik, true);
      p.removeEventListener("touchstart", dol);
      p.removeEventListener("touchmove", ruch);
      p.removeEventListener("touchend", gora);
      p.removeEventListener("touchcancel", gora);
      p.removeEventListener("contextmenu", menu);
      n.removeEventListener("pointermove", wNakladce);
      n.removeEventListener("pointerdown", wcisnijNakladke);
      n.removeEventListener("pointerup", puscNakladke);
      n.removeEventListener("pointercancel", puscNakladke);
      n.removeEventListener("pointerleave", wyjdzZNakladki);
      gl?.zniszcz();
      gl = null;
      cv?.remove();
      cv = null;
      tk = null;
      el.ramka.style.visibility = "";
    },
  };
}
