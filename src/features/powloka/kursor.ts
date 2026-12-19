import { squircle } from "@/lib/squircle";
import { bezKlatki, wKlatce, type Zadanie } from "@/lib/klatka";
import { pobierzLenis } from "@/lib/przewijanie";
import { czyMniejRuchu, EXPO } from "@/lib/ruch";

/*
 * Kursor z płynnego szkła (kursor.js z rozpiski). Mysz: kropla idzie za wskaźnikiem z bezwładnością, na przyciskach
 * przyciąga się i oblewa ich kształt (przycisk lekko idzie za wskaźnikiem), nad tekstem staje się cienką kreską,
 * nad zdjęciem rośnie w małą soczewkę, pola formularzy obrysowuje szklaną krawędzią. Kart, kafli i zdjęć nie
 * obrysowuje nigdy, nawet gdy cały kafel jest przyciskiem albo linkiem: obrys dostaje wyłącznie prawdziwa kontrolka.
 * W polach tekstowych zwykła karetka systemu. Palec: dotknięta kontrolka dostaje falę obrysu. Mniej ruchu: zwykły kursor.
 * Warstwa ma pointer-events: none, więc nigdy nie zasłania kliknięć.
 *
 * Kropla trzyma się tylko tego, co stoi pod wskaźnikiem (pilnuj()). Gdy cel zniknie, zmieni rozmiar, odjedzie w animacji
 * albo przy przewijaniu, kropla od razu wraca do zwykłego kształtu dokładnie tam, gdzie jest mysz, a ramka gaśnie w miejscu.
 * Oblewa go znowu dopiero, gdy chwilę postoi. Przeglądarka nie zawsze zgłasza pointerover, gdy strona rusza się pod
 * nieruchomą myszą, więc co 160 ms sprawdzamy to sami. Kursor systemu znika dopiero przy pierwszym śladzie myszy.
 *
 * Elementy same mogą powiedzieć, jak kursor ma się zachować:
 *   data-wlasny-kursor   element rysuje własny kursor (kropla się chowa, systemowy też)
 *   data-kursor-samo     element sam odpowiada na wskaźnik (zwykła kropla, bez oblewania)
 *   data-kursor-obraz    zdjęcie: soczewka; data-kursor-bez-obrazu wyłącza soczewkę w środku
 *   data-kursor-ciagnij  przeciąganie (strzałki w kropli); wartość "kula": obrót w każdą stronę, cztery strzałki
 *   .cz-okno             okno czatu: sama kropla, bez obrysów; .pw-pole (lupa) tak samo nie ma ramki wokół pola
 *   data-bez-magnesu     przyciski w środku nie idą za wskaźnikiem
 *
 * Duch (pokazuje, gdzie kliknąć; asystent "pokaż mi jak", pokazy): rejestr.kursor.duch, opis w ARCH.md.
 */
const NS = "http://www.w3.org/2000/svg";
const INTER =
  'a[href],button,input[type=checkbox],input[type=radio],input[type=button],input[type=submit],select,[role=button],[role=tab],[role=switch],[role=checkbox],[role=radio],label:has(input[type=checkbox],input[type=radio])';
/* klikalne, ale bez obrysu: sama większa kropla */
const KLIK = "summary,label[for],[role=option],[data-do]";
const POLE = 'input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]),textarea,[contenteditable=""],[contenteditable=true]';
/* karty i kafle, które technicznie są przyciskiem albo linkiem: obrysu nie dostają */
const KAFEL = "[data-pudlo],.karta,.salon,figure,.op-kafel,.kn-nowa,.pw-wynik";
/** Prawdziwa kontrolka (przycisk, link, zakładka), a nie duża karta albo zdjęcie w przycisku. */
function kontrolka(el: Element): boolean {
  if (el.matches(KAFEL)) return false;
  const r = el.getBoundingClientRect();
  if (!r.width || r.height > 96 || r.width > 560) return false;
  return !el.querySelector("img,picture,canvas,video") || r.width * r.height <= 16000;
}
const SAMO = "[data-kursor-samo],.cz-kropla";
const OBRAZ = "[data-kursor-obraz],.foto,.kn-foto-n,.op-foto,figure img,.sq > img,.sq > picture,video";
const BEZ_OBRAZU = "[data-kursor-bez-obrazu],.tlo,.mur,.pw-znak,.pw-sciany";
const CIAGNIJ = "[data-kursor-ciagnij],.op-galeria canvas,.kn-tor-n,input[type=range]";
const TEKST = "p,h1,h2,h3,h4,h5,h6,li,dd,dt,td,th,blockquote,figcaption,small,legend,label,code,span,b,strong,em,i,time,output,a";
/* .otworz: szkło lupy stoi, więc sama ikona nie może się przesuwać */
const BEZ_MAGNESU = "[data-bez-magnesu],.tabs,.pw-menu,.pw-jezyk,[role=switch],[role=tab],.wz-siatka,.cz-kropla,.pw-lupa .otworz";
/* pole jest całym nagłówkiem swojego okna: ramka wystawałaby poza szkło */
const BEZ_RAMKI = ".cz-okno,.pw-pole";
/** ile ms cel musi stać, żeby kropla oblała go znowu */
const SPOKOJ = 130;
/** ten napis jest rysunkiem, nie tekstem do czytania: nad nim zostaje kropla, bo kreska ginie w czarnych literach */
const TEKST_MAX = 48;

type Ksz = { r: number; sm: number; w: number; h: number };
const KSZ = new WeakMap<Element, Ksz>();
/** Promień i gładkość narożników. Zapamiętane, dopóki element ma ten sam rozmiar (lupa i newsletter zmieniają kształt). */
function ksztalt(el: Element): Ksz {
  let k = KSZ.get(el);
  const sw = (el as HTMLElement).offsetWidth || 0,
    sh = (el as HTMLElement).offsetHeight || 0;
  if (k && k.w === sw && k.h === sh) return k;
  const cs = getComputedStyle(el),
    wl = el.classList,
    wlasne = wl.contains("sq") || wl.contains("glass");
  const sq =
    wl.contains("sq") ||
    (wl.contains("glass") && !el.matches(".tabs")) ||
    /squircle/.test(cs.getPropertyValue("corner-top-left-shape") || cs.getPropertyValue("corner-shape") || "");
  let r = wlasne ? parseFloat(cs.getPropertyValue("--r")) : NaN;
  if (!(r >= 0)) {
    const b = cs.borderTopLeftRadius;
    r = b.includes("%") ? (Math.min(sw, sh) * parseFloat(b)) / 100 : parseFloat(b) || 0;
  }
  k = { r, sm: sq ? 0.6 : 0, w: sw, h: sh };
  KSZ.set(el, k);
  return k;
}

type Prost = { x: number; y: number; w: number; h: number; r: number; o: number; rr?: number };
function Rama(g: SVGGElement, red: () => boolean) {
  const p = Array.from(g.querySelectorAll("path"));
  const c: Prost = { x: 0, y: 0, w: 0, h: 0, r: 0, o: 0 },
    t: Prost = { ...c, rr: 0 };
  let sm = 0,
    klucz = "",
    wid = false,
    el: Element | null = null,
    stoi = false,
    pad = 5;
  return {
    c,
    t,
    get el() {
      return el;
    },
    /** gaśnie w miejscu (zgas()), więc nie idzie za kroplą */
    get stoi() {
      return stoi;
    },
    /** cel zniknął albo odjechał: ramka gaśnie tam, gdzie była, niczego nie goni */
    zgas() {
      if (stoi) return;
      el = null;
      stoi = true;
      Object.assign(t, { ...c, o: 0 });
    },
    cel(e: Element | null, o: { pad?: number } = {}) {
      stoi = false;
      el = e;
      pad = o.pad ?? 5;
      if (e) {
        const k = ksztalt(e);
        sm = k.sm;
        t.rr = k.r;
        t.o = 1;
      } else t.o = 0;
    },
    zKropli(x: number, y: number, s: number) {
      Object.assign(c, { x: x - s / 2, y: y - s / 2, w: s, h: s, r: s / 2 });
    },
    mierz() {
      if (!el) return;
      if (!el.isConnected) {
        this.cel(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (!r.width) t.o = 0;
      t.x = r.left - pad;
      t.y = r.top - pad;
      t.w = r.width + 2 * pad;
      t.h = r.height + 2 * pad;
      t.r = Math.min((t.rr ?? 0) + pad, Math.min(t.w, t.h) / 2);
    },
    krok(dt: number, kx = 13) {
      const R = red();
      const a = R ? 1 : 1 - Math.exp(-dt * kx),
        b = R ? 1 : 1 - Math.exp(-dt * (stoi ? 18 : t.o > c.o ? 9 : 7));
      c.x += (t.x - c.x) * a;
      c.y += (t.y - c.y) * a;
      c.w += (t.w - c.w) * a;
      c.h += (t.h - c.h) * a;
      c.r += (t.r - c.r) * a;
      c.o += (t.o - c.o) * b;
      /* zgaszona i nie wraca: nic nie piszemy, a display:none zdejmuje ją z rysowania (powloka.css, bez data-widac) */
      const widac = c.o >= 0.01 || t.o > 0;
      if (widac !== wid) {
        wid = widac;
        g.toggleAttribute("data-widac", widac);
        if (!widac) g.style.opacity = "0";
      }
      if (!widac) return false;
      const w = Math.max(1, c.w),
        h = Math.max(1, c.h),
        kl = `${w.toFixed(1)},${h.toFixed(1)},${c.r.toFixed(1)}`;
      if (kl !== klucz) {
        klucz = kl;
        const d = squircle(w, h, Math.max(0.5, Math.min(c.r, w / 2, h / 2)), sm);
        p.forEach((q) => q.setAttribute("d", d));
      }
      g.setAttribute("transform", `translate(${c.x.toFixed(2)} ${c.y.toFixed(2)})`);
      g.style.opacity = c.o < 0.01 ? "0" : c.o.toFixed(3);
      return Math.abs(t.o - c.o) > 0.005 || Math.abs(t.x - c.x) + Math.abs(t.y - c.y) + Math.abs(t.w - c.w) + Math.abs(t.h - c.h) > 0.3;
    },
  };
}

export type OpcjeDucha = { kliknij?: boolean; podpis?: string };
export type Duch = ((cel: Element | string, o?: OpcjeDucha) => Promise<void>) & {
  /** przelatuje łukiem do elementu (przewija do niego, gdy trzeba), obrysowuje go i pokazuje podpis */
  idzDo(el: Element, o?: { podpis?: string; od?: Element | null; czas?: number }): Promise<boolean>;
  /** "kliknięcie" (puls i fala); naprawde: true klika element naprawdę */
  klik(el: Element, o?: { naprawde?: boolean }): Promise<boolean>;
  /** chowa ducha */
  ukryj(): void;
};
export type ApiKursora = { duch: Duch; obrysuj(el: Element, o?: { mocna?: boolean }): void };

/** Uruchamia kursor; zwraca API (duch, obrysuj) i sprzątanie. Jeden na stronę. */
export function uruchomKursor(): { api: ApiKursora; zniszcz: () => void } {
  const stop = new AbortController(),
    sig = { signal: stop.signal };
  const red = () => czyMniejRuchu();
  const MYSZ = matchMedia("(hover: hover) and (pointer: fine)");
  const MNIEJ = matchMedia("(prefers-reduced-motion: reduce)");
  const wolno = () => MYSZ.matches && !MNIEJ.matches;
  const html = document.documentElement;

  const root = document.createElement("div");
  root.className = "pw-kursor";
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = `<svg class="pw-k-warstwa"><defs><linearGradient id="pw-k-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".12" stop-color="#fff"/><stop offset=".15" stop-color="#ff9a3d"/><stop offset=".17" stop-color="#3f8cff"/><stop offset=".21" stop-color="#fff" stop-opacity=".75"/><stop offset=".79" stop-color="#fff" stop-opacity=".75"/><stop offset=".83" stop-color="#3f8cff"/><stop offset=".85" stop-color="#ff9a3d"/><stop offset=".88" stop-color="#fff"/><stop offset="1" stop-color="#fff"/></linearGradient></defs>
<g class="pw-k-rama"><path class="pw-k-cien"/><path class="pw-k-linia"/></g><g class="pw-k-rama pw-k-rama-d"><path class="pw-k-cien"/><path class="pw-k-linia"/></g><g class="pw-k-fale"></g></svg>
<div class="pw-k-lupa"></div><div class="pw-k-kropla"><i></i></div><div class="pw-k-punkt"></div>
<div class="pw-k-duch"><svg class="pw-k-strzalka" viewBox="0 0 30 30"><path d="M6 3.6l16.4 9.9-7 1.7 4.2 7.8-3.3 1.8-4.2-7.9-5.2 4.9z"/></svg><span class="pw-k-podpis"></span></div>`;
  document.body.append(root);
  const $ = <T extends Element>(s: string) => root.querySelector(s) as T;
  const kropla = $<HTMLElement>(".pw-k-kropla"),
    punkt = $<HTMLElement>(".pw-k-punkt"),
    lupa = $<HTMLElement>(".pw-k-lupa"),
    duchEl = $<HTMLElement>(".pw-k-duch"),
    podpis = $<HTMLElement>(".pw-k-podpis"),
    fale = $<SVGGElement>(".pw-k-fale");
  const rama = Rama($<SVGGElement>(".pw-k-rama:not(.pw-k-rama-d)"), red),
    ramaD = Rama($<SVGGElement>(".pw-k-rama-d"), red);
  const sprzatanie: (() => void)[] = [];

  /* ---- fala obrysu: dotyk palcem, kliknięcie ducha ---- */
  function fala(el: Element | null, o: { mocna?: boolean; czas?: number } = {}) {
    if (!el || !el.getBoundingClientRect) return;
    const r = el.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > innerHeight) return;
    const k = ksztalt(el),
      p = 2,
      w = r.width + 2 * p,
      h = r.height + 2 * p,
      s = document.createElementNS(NS, "path");
    s.setAttribute("d", squircle(w, h, Math.min(k.r + p, w / 2, h / 2), k.sm));
    s.setAttribute("class", "pw-k-fala" + (o.mocna ? " mocna" : ""));
    const g = document.createElementNS(NS, "g");
    g.setAttribute("transform", `translate(${r.left - p} ${r.top - p})`);
    g.append(s);
    fale.append(g);
    root.classList.add("pw-k-fala-jest");
    const sx = 1 + 18 / w,
      sy = 1 + 18 / h;
    const a = red()
      ? s.animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: 600, easing: "linear" })
      : s.animate(
          [
            { transform: "scale(1)", opacity: 0.95, strokeWidth: o.mocna ? 2.4 : 1.8 },
            { transform: `scale(${sx},${sy})`, opacity: 0, strokeWidth: 0.6 },
          ],
          { duration: o.czas || 720, easing: EXPO },
        );
    a.onfinish = a.oncancel = () => {
      g.remove();
      if (!fale.childElementCount) root.classList.remove("pw-k-fala-jest");
    };
  }

  /* ==== mysz ==== */
  let mysz = false;
  function wlaczMysz() {
    if (mysz || !wolno()) return;
    mysz = true;
    const D = { x: -200, y: -200, w: 20, h: 20, r: 10, o: 0, s: 1 },
      T = { ...D },
      L = { x: -200, y: -200, s: 0 };
    let mx = -200,
      my = -200,
      ostatnio = 0,
      raf = 0,
      last = 0,
      tryb = "kropla",
      cel: Element | null = null,
      magnes: HTMLElement | null = null,
      wcisniety = false,
      jest = false,
      karetka = 18;
    const M = { x: 0, y: 0 },
      MT = { x: 0, y: 0 };
    /* wspólna klatka (lib/klatka.ts): cel, ramkę i przycisk mierzymy razem z innymi pomiarami strony, kroplę piszemy po nich */
    const zadanie: Zadanie = { czytaj: () => czytaj(), pisz: (n) => klatka(n) };
    const budz = () => {
      if (raf) return;
      raf = 1;
      wKlatce(zadanie);
    };
    const podMysza = () => document.elementFromPoint(mx, my);

    const POWROT = new WeakMap<HTMLElement, Animation>();
    const puscMagnes = () => {
      const el = magnes,
        s = { ...M };
      magnes = null;
      M.x = M.y = 0;
      if (!el) return;
      el.style.translate = "";
      if (Math.abs(s.x) + Math.abs(s.y) < 0.2) return;
      POWROT.set(el, el.animate([{ translate: `${s.x}px ${s.y}px` }, { translate: "0px 0px" }], { duration: 560, easing: EXPO }));
    };
    const zlapMagnes = (el: HTMLElement) => {
      /* przycisk wraca jeszcze po poprzednim razie: ruszamy z miejsca, w którym jest, bez skoku */
      const pw = POWROT.get(el);
      if (pw?.playState === "running") {
        const [x, y] = getComputedStyle(el).translate.split(" ").map(parseFloat);
        M.x = x || 0;
        M.y = y || 0;
        el.style.translate = `${M.x}px ${M.y}px`;
        pw.cancel();
      }
      POWROT.delete(el);
      magnes = el;
    };
    /** Przycisk może iść za wskaźnikiem tylko, gdy nikt inny nie rusza jego translate. */
    const wolnyMagnes = (el: HTMLElement) => {
      if (el.closest(BEZ_MAGNESU)) return false;
      if (POWROT.get(el)?.playState === "running") return true;
      const cs = getComputedStyle(el);
      return cs.translate === "none" && !/\b(all|translate)\b/.test(cs.transitionDuration === "0s" ? "" : cs.transitionProperty);
    };

    const CI = new WeakMap<Element, boolean>();
    const ciemne = (t: Element) => {
      const z = CI.get(t);
      if (z !== undefined) return z;
      let e: Element | null = t,
        w = false;
      for (let i = 0; e && i < 9; i++, e = e.parentElement) {
        if (e.matches(".glass.dark,.dark,.pw-odp")) {
          w = true;
          break;
        }
        const b = getComputedStyle(e).backgroundColor,
          m = b.match(/[\d.]+/g);
        if (m && (m.length < 4 || +m[3] > 0.5)) {
          w = (+m[0] + +m[1] + +m[2]) / 3 < 110;
          break;
        }
      }
      CI.set(t, w);
      return w;
    };
    const obraz = (t: Element) => {
      const o = t.closest(OBRAZ);
      return !!o && !o.closest(BEZ_OBRAZU);
    };

    /* ---- cel: kontrolka albo pole pod wskaźnikiem; kropla trzyma się go, tylko gdy stoi ---- */
    let nad: Element | null = null,
      kand: Element | null = null,
      trzyma = true,
      stoiOd = 0,
      sprawdzone = 0,
      przewiniete = -1e4;
    /* środek i rozmiar celu bez naszego magnesu, zapamiętane, gdy ostatnio stał */
    const K = { x: 0, y: 0, w: 0, h: 0 };
    const prostCelu = (el: Element) => {
      const r = el.getBoundingClientRect(),
        m = el === magnes ? M : null;
      return { x: r.left + r.width / 2 - (m?.x ?? 0), y: r.top + r.height / 2 - (m?.y ?? 0), w: r.width, h: r.height };
    };
    const wCelu = () => Math.abs(mx - K.x) <= K.w / 2 + 1 && Math.abs(my - K.y) <= K.h / 2 + 1;

    /* znak w soczewce: data-kursor-obraz="plus" albo "minus" mówi, co zrobi kliknięcie w zdjęcie */
    const znak = (t: Element | null) => {
      const z = t?.closest("[data-kursor-obraz]")?.getAttribute("data-kursor-obraz");
      if (z) lupa.dataset.znak = z;
      else if (t?.closest(OBRAZ)) delete lupa.dataset.znak;
    };

    const rozpoznaj = (el: Element | null) => {
      const n = performance.now(),
        t = el && el.nodeType === 1 ? el : null;
      sprawdzone = n;
      nad = el;
      znak(t);
      let nowy = "kropla",
        c: Element | null = null,
        box: Element | null = null,
        k: Element | null = null;
      if (t) {
        const inter = t.closest(INTER) as HTMLButtonElement | null,
          pole = t.closest(POLE),
          /* okno czatu jest gęste: sama kropla, żadnych obrysów pól i przycisków */
          czat = !!t.closest(".cz-okno");
        if (t.closest("[data-wlasny-kursor]") || t.localName === "iframe") nowy = "ukryj";
        else if (t.closest(SAMO)) nowy = "kropla";
        else if (pole) {
          nowy = "pole";
          if (!pole.closest(BEZ_RAMKI)) k = box = pole;
        } else if (t.closest(CIAGNIJ)) {
          nowy = "ciagnij";
          k = box = t.closest("input[type=range]");
        } else if (inter && !inter.disabled && inter.getAttribute("aria-disabled") !== "true") {
          if (czat) nowy = "duza";
          else {
            k = inter;
            if (kontrolka(inter)) {
              nowy = "przycisk";
              c = inter;
            } else nowy = obraz(t) ? "obraz" : "duza";
          }
        } else if (obraz(t)) nowy = "obraz";
        else if (t.closest(KLIK)) nowy = "duza";
        else if (!czat && t.matches(TEKST) && Array.from(t.childNodes).some((x) => x.nodeType === 3 && (x as Text).data.trim())) {
          const wys = parseFloat(getComputedStyle(t).fontSize);
          if (wys <= TEKST_MAX) {
            nowy = "tekst";
            karetka = Math.max(14, wys * 1.12);
          }
        }
      }
      /* mysz została w miejscu, a cel spod niej zniknął (zamknięte okno, animacja): ramka nie goni kropli, tylko gaśnie */
      const nowyCel = k !== kand,
        znikl = !!kand && (!trzyma || (nowyCel && wCelu()));
      if (nowyCel) {
        kand = k;
        trzyma = n - przewiniete > SPOKOJ;
        stoiOd = n;
      }
      if (!trzyma) {
        if (nowy === "przycisk") nowy = "kropla";
        c = box = null;
      }
      const mag = c && wolnyMagnes(c as HTMLElement) ? (c as HTMLElement) : null;
      if (c !== magnes && (magnes || mag)) {
        puscMagnes();
        if (mag) zlapMagnes(mag);
      }
      if (nowyCel && k) Object.assign(K, prostCelu(k));
      tryb = nowy;
      cel = c;
      kropla.toggleAttribute("data-kula", tryb === "ciagnij" && !!t?.closest('[data-kursor-ciagnij="kula"]'));
      root.classList.toggle("pw-k-nad-ciemnym", !!t && ciemne(t));
      if (box !== rama.el) {
        if (box) {
          if (!rama.el) rama.zKropli(D.x, D.y, D.w);
          rama.cel(box, { pad: 5 });
        } else if (znikl) rama.zgas();
        else {
          rama.cel(null);
          Object.assign(rama.t, { x: D.x - 10, y: D.y - 10, w: 20, h: 20, r: 10 });
        }
      }
      budz();
    };

    /**
     * Czy cel dalej stoi pod wskaźnikiem. Prostokąt celu sprawdzamy w każdej klatce (tanio), a to, co jest pod myszą,
     * gdy cel się ruszył i poza tym co 160 ms: okno mogło się zamknąć albo coś mogło nadjechać bez ruchu myszy.
     */
    const pilnuj = () => {
      if (!jest || (wcisniety && tryb === "ciagnij")) return;
      const n = performance.now();
      let zmiana = false;
      if (kand) {
        const p = prostCelu(kand),
          droga = Math.abs(p.x - K.x) + Math.abs(p.y - K.y),
          rozmiar = Math.abs(p.w - K.w) + Math.abs(p.h - K.h);
        /* stojący cel może lekko drgnąć (podskok po najechaniu, wciśnięcie, trochę dłuższy napis) */
        if (trzyma ? droga > 5 || rozmiar > 16 : droga > 0.6 || rozmiar > 0.6) {
          Object.assign(K, p);
          stoiOd = n;
          zmiana = trzyma;
          trzyma = false;
        } else if (!trzyma && n - stoiOd > SPOKOJ && n - przewiniete > SPOKOJ) zmiana = trzyma = true;
      }
      if (!zmiana && n - sprawdzone < 150) return;
      sprawdzone = n;
      const t = podMysza();
      if (zmiana || t !== nad) rozpoznaj(t);
      else znak(t);
    };

    /* faza czytania: co jest pod myszą, gdzie stoi ramka i przycisk */
    let cr: DOMRect | null = null,
      ck: Ksz | null = null;
    function czytaj() {
      pilnuj();
      rama.mierz();
      const c = tryb === "przycisk" && cel && cel.isConnected ? cel : null;
      cr = c ? c.getBoundingClientRect() : null;
      ck = c ? ksztalt(c) : null;
    }
    function klatka(n: number) {
      raf = 0;
      /* do 0,12 s na klatkę: na wolnym komputerze kropla dogania mysz w jednej klatce zamiast w kilku */
      const dt = last ? Math.min(0.12, (n - last) / 1000) : 0.016;
      last = n;
      let ruch = false;
      let px = mx,
        py = my;
      if (tryb === "przycisk" && cel && cel.isConnected && cr && ck) {
        const r = cr,
          k = ck,
          cx = r.left + r.width / 2,
          cy = r.top + r.height / 2;
        if (magnes) {
          MT.x = Math.max(-7, Math.min(7, (mx - cx + M.x) * 0.16));
          MT.y = Math.max(-5, Math.min(5, (my - cy + M.y) * 0.2));
        }
        const pad = 4;
        T.w = r.width + 2 * pad;
        T.h = r.height + 2 * pad;
        T.r = Math.min(k.r + pad, T.w / 2, T.h / 2);
        /* ledwie widoczne pochylenie w stronę wskaźnika; więcej niż 1,5 px zrównałoby obwódkę z brzegiem przycisku */
        px = cx + Math.max(-1.5, Math.min(1.5, (mx - cx) * 0.06));
        py = cy + Math.max(-1.5, Math.min(1.5, (my - cy) * 0.08));
        T.o = 1;
      } else {
        MT.x = MT.y = 0;
        const S: Record<string, [number, number, number]> = {
          kropla: [20, 20, 10],
          duza: [38, 38, 19],
          tekst: [3, karetka, 1.5],
          obraz: [6, 6, 3],
          ciagnij: [44, 44, 22],
          pole: [6, 6, 3],
          ukryj: [6, 6, 3],
        };
        [T.w, T.h, T.r] = S[tryb] || S.kropla;
        T.o = jest && tryb !== "ukryj" && tryb !== "pole" ? 1 : 0;
      }
      if (!jest) T.o = 0;
      T.s = wcisniety ? (tryb === "ciagnij" ? 0.86 : 0.8) : 1;
      const kp = tryb === "przycisk" ? 22 : 30,
        kr = tryb === "przycisk" ? 18 : 16;
      const a = 1 - Math.exp(-dt * kp),
        b = 1 - Math.exp(-dt * kr),
        /* gaśnie szybciej, niż się pojawia: nad polem rysuje już kursor systemu, a dwóch nie może być */
        cc = 1 - Math.exp(-dt * (T.o ? 12 : 26));
      D.x += (px - D.x) * a;
      D.y += (py - D.y) * a;
      D.w += (T.w - D.w) * b;
      D.h += (T.h - D.h) * b;
      D.r += (T.r - D.r) * b;
      D.o += (T.o - D.o) * cc;
      D.s += (T.s - D.s) * (1 - Math.exp(-dt * 20));
      /* materiał idzie za rozmiarem: duża obwódka jest pusta w środku, dopóki nie zmaleje do kropli (inaczej mignąłby biały placek) */
      const wyglad = tryb === "przycisk" || tryb === "ciagnij" ? tryb : D.w > 46 ? "przycisk" : tryb === "tekst" && D.w > 9 ? "kropla" : tryb;
      if (kropla.dataset.tryb !== wyglad) kropla.dataset.tryb = wyglad;
      /* rozciągnięcie w ruchu: szybka kropla robi się podłużna jak prawdziwa kropla */
      const vx = px - D.x,
        vy = py - D.y,
        v = Math.min(1, Math.hypot(vx, vy) / 90),
        kat = (Math.atan2(vy, vx) * 180) / Math.PI,
        roz = tryb === "kropla" || tryb === "duza" ? v * 0.35 : 0;
      kropla.style.width = D.w.toFixed(2) + "px";
      kropla.style.height = D.h.toFixed(2) + "px";
      kropla.style.borderRadius = D.r.toFixed(2) + "px";
      kropla.style.transform = `translate3d(${(D.x - D.w / 2).toFixed(2)}px,${(D.y - D.h / 2).toFixed(2)}px,0) rotate(${kat.toFixed(1)}deg) scale(${(D.s * (1 + roz)).toFixed(3)},${(D.s * (1 - roz * 0.55)).toFixed(3)}) rotate(${(-kat).toFixed(1)}deg)`;
      kropla.style.opacity = D.o.toFixed(3);
      punkt.style.transform = `translate3d(${mx - 2.5}px,${my - 2.5}px,0)`;
      punkt.style.opacity = jest && (tryb === "kropla" || tryb === "duza" || tryb === "przycisk" || tryb === "ciagnij") ? "1" : "0";
      /* soczewka nad zdjęciem */
      const ls = jest && tryb === "obraz" ? 1 : 0;
      L.x += (mx - L.x) * (1 - Math.exp(-dt * 24));
      L.y += (my - L.y) * (1 - Math.exp(-dt * 24));
      L.s += (ls - L.s) * (1 - Math.exp(-dt * (ls ? 10 : 14)));
      lupa.style.transform = `translate3d(${(L.x - 48).toFixed(2)}px,${(L.y - 48).toFixed(2)}px,0) scale(${Math.max(0.001, 0.25 + 0.75 * L.s).toFixed(3)})`;
      lupa.style.opacity = L.s < 0.02 ? "0" : Math.min(1, L.s * 1.4).toFixed(3);
      /* magnes: przycisk idzie lekko za wskaźnikiem */
      if (magnes) {
        const m = 1 - Math.exp(-dt * 16);
        M.x += (MT.x - M.x) * m;
        M.y += (MT.y - M.y) * m;
        magnes.style.translate = `${M.x.toFixed(2)}px ${M.y.toFixed(2)}px`;
        ruch = ruch || Math.abs(MT.x - M.x) + Math.abs(MT.y - M.y) > 0.05;
      }
      if (!rama.el && !rama.stoi) Object.assign(rama.t, { x: D.x - D.w / 2, y: D.y - D.h / 2, w: D.w, h: D.h, r: D.r });
      ruch = rama.krok(dt) || ruch;
      ruch =
        ruch ||
        Math.abs(px - D.x) + Math.abs(py - D.y) > 0.1 ||
        Math.abs(T.w - D.w) + Math.abs(T.h - D.h) > 0.1 ||
        Math.abs(T.o - D.o) > 0.005 ||
        Math.abs(T.s - D.s) > 0.002 ||
        Math.abs(ls - L.s) > 0.003 ||
        (!!ls && Math.abs(mx - L.x) + Math.abs(my - L.y) > 0.1);
      if (ruch || (jest && (rama.el || (tryb === "przycisk" && cel)))) budz();
      else last = 0;
    }

    /** Mysz jest nad stroną w tym miejscu. Pierwszy ślad chowa kursor systemu, więc nigdy nie ma dwóch ani żadnego. */
    const jestem = (x: number, y: number) => {
      const n = performance.now(),
        /* mysz wróciła skądś (inne okno, przycięta strona): kropla pojawia się przy niej, nie leci przez cały ekran */
        skok = jest && n - ostatnio > 120 && Math.hypot(x - mx, y - my) > 120;
      mx = x;
      my = y;
      ostatnio = n;
      if (!jest || skok) {
        html.classList.add("pw-k-wl");
        Object.assign(D, { x, y, w: 20, h: 20, r: 10, o: 0 });
        L.x = x;
        L.y = y;
      }
      if (!jest) {
        jest = true;
        root.classList.add("pw-k-jest");
        rozpoznaj(podMysza());
      }
      budz();
    };
    /** Mysz zeszła ze strony (inne okno, palec, przeciąganie pliku): kropla i ramka gasną, przycisk wraca na miejsce. */
    const zejdz = () => {
      wcisniety = false;
      if (!jest) return;
      jest = false;
      root.classList.remove("pw-k-jest");
      puscMagnes();
      cel = kand = nad = null;
      tryb = "kropla";
      if (rama.el) rama.zgas();
      budz();
    };

    const palec = (e: PointerEvent) => e.pointerType === "touch" || !wolno();
    addEventListener(
      "pointermove",
      (e) => {
        if (palec(e)) return;
        if (!e.buttons) wcisniety = false;
        jestem(e.clientX, e.clientY);
      },
      { passive: true, ...sig },
    );
    document.addEventListener(
      "pointerover",
      (e) => {
        /* po dotknięciu palcem przeglądarka zgłasza mysz w starym miejscu, gdy strona zmieni się pod nią: kropla czeka na prawdziwy ruch */
        if (palec(e) || (!jest && e.clientX === mx && e.clientY === my)) return;
        jestem(e.clientX, e.clientY);
        rozpoznaj(e.target as Element);
      },
      { passive: true, ...sig },
    );
    html.addEventListener("pointerleave", (e) => !palec(e) && zejdz(), sig);
    addEventListener("blur", () => (wcisniety = false), sig);
    addEventListener(
      "pointerdown",
      (e) => {
        if (palec(e)) return zejdz();
        wcisniety = true;
        budz();
      },
      { passive: true, ...sig },
    );
    addEventListener(
      "pointerup",
      () => {
        wcisniety = false;
        budz();
      },
      { passive: true, ...sig },
    );
    /* przeciąganie linku albo zdjęcia prowadzi system i rysuje przy nim własny kursor */
    addEventListener("pointercancel", (e) => !palec(e) && zejdz(), { passive: true, ...sig });
    addEventListener("dragstart", (e) => !e.defaultPrevented && zejdz(), sig);
    /* przewijanie przesuwa treść pod nieruchomym wskaźnikiem: kropla nie oblewa przejeżdżających przycisków */
    const sprawdz: Zadanie = { czytaj: () => jest && rozpoznaj(podMysza()) };
    document.addEventListener(
      "scroll",
      (e) => {
        const gdzie = e.target as Node | null;
        if (!jest || !gdzie || gdzie === kand || !(gdzie.nodeType === 9 || (nad && gdzie.contains(nad)))) return;
        const n = performance.now(),
          pusc = !!kand && trzyma;
        przewiniete = stoiOd = n;
        if (kand) trzyma = false;
        budz();
        if (pusc || n - sprawdzone > 110) {
          sprawdzone = n;
          wKlatce(sprawdz);
        }
      },
      { passive: true, capture: true, ...sig },
    );
    addEventListener("resize", budz, { passive: true, ...sig });
    const straz = window.setInterval(() => !document.hidden && pilnuj(), 160);
    const zmianaTrybu = () => {
      if (wolno()) return;
      zejdz();
      html.classList.remove("pw-k-wl");
    };
    MYSZ.addEventListener("change", zmianaTrybu, sig);
    MNIEJ.addEventListener("change", zmianaTrybu, sig);
    budowaLupy();
    sprzatanie.push(() => {
      clearInterval(straz);
      bezKlatki(zadanie);
      bezKlatki(sprawdz);
      raf = 0;
      if (magnes) magnes.style.translate = "";
      html.classList.remove("pw-k-wl");
    });
  }

  /* soczewka: mapa przesunięć, która powiększa środek 1,6 raza i mocniej wygina brzeg; w Chrome naprawdę łamie obraz */
  function budowaLupy() {
    if (!(CSS.supports("backdrop-filter", "url(#a)") && /Chrome\//.test(navigator.userAgent))) return;
    const W = 96,
      R = 48,
      MAG = 1.6,
      k = 2,
      c = document.createElement("canvas");
    c.width = c.height = W * k;
    /* płótno w zwykłej pamięci: toDataURL z płótna w karcie graficznej czekał, aż karta skończy całą kolejkę (do 0,6 s postoju) */
    const x = c.getContext("2d", { willReadFrequently: true });
    if (!x) return;
    const im = x.createImageData(W * k, W * k),
      d = im.data;
    for (let j = 0; j < W * k; j++)
      for (let i = 0; i < W * k; i++) {
        const dx = ((i + 0.5) / k - R) / R,
          dy = ((j + 0.5) / k - R) / R,
          q = Math.hypot(dx, dy),
          o = (j * W * k + i) * 4;
        const b = q < 1 ? 1 + 0.55 * Math.max(0, (q - 0.72) / 0.28) ** 2 : 0,
          ux = q < 1 ? 0.5 - ((dx / 2) * b) / 1.55 : 0.5,
          uy = q < 1 ? 0.5 - ((dy / 2) * b) / 1.55 : 0.5;
        d[o] = Math.round(Math.max(0, Math.min(1, ux)) * 255);
        d[o + 1] = Math.round(Math.max(0, Math.min(1, uy)) * 255);
        d[o + 2] = 128;
        d[o + 3] = 255;
      }
    x.putImageData(im, 0, 0);
    const S = 2 * R * (1 - 1 / MAG) * 1.55,
      row = (i: number) => [0, 1, 2].map((j) => [0, 1, 2, 3, 4].map((q) => (j === i && q === i ? 1 : 0)).join(" ")).join(" ") + " 0 0 0 1 0";
    const f = document.createElementNS(NS, "filter");
    f.id = "pw-k-lupa-f";
    for (const [a, v] of Object.entries({
      x: 0,
      y: 0,
      width: W,
      height: W,
      filterUnits: "userSpaceOnUse",
      primitiveUnits: "userSpaceOnUse",
      "color-interpolation-filters": "sRGB",
    }))
      f.setAttribute(a, String(v));
    f.innerHTML =
      `<feImage href="${c.toDataURL()}" x="0" y="0" width="${W}" height="${W}" preserveAspectRatio="none" result="m"/>` +
      [0.96, 1, 1.04]
        .map(
          (s, i) =>
            `<feDisplacementMap in="SourceGraphic" in2="m" scale="${(S * s).toFixed(2)}" xChannelSelector="R" yChannelSelector="G" result="d${i}"/><feColorMatrix in="d${i}" values="${row(i)}" result="c${i}"/>`,
        )
        .join("") +
      '<feBlend in="c0" in2="c1" mode="screen" result="c01"/><feBlend in="c01" in2="c2" mode="screen"/>';
    root.querySelector("defs")?.append(f);
    lupa.classList.add("lamie");
  }

  /* ==== palec: fala obrysu wokół dotkniętej rzeczy ==== */
  addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType === "mouse" || !e.isPrimary) return;
      const t = e.target as Element | null;
      if (!t || t.nodeType !== 1 || t.closest(".pw-kursor")) return;
      const inter = t.closest(INTER);
      const el = inter ? (kontrolka(inter) ? inter : null) : t.closest(POLE);
      if (el && !el.closest(".cz-okno")) fala(el);
    },
    { passive: true, ...sig },
  );

  /* ==== duch: pokazuje, gdzie kliknąć ==== */
  const duch = (() => {
    const P = { x: innerWidth - 60, y: innerHeight - 60 };
    let widac = false,
      raf = 0,
      last = 0,
      tok = 0,
      przyp: Element | null = null,
      chowaj = 0;
    const rys = () => {
      duchEl.style.transform = `translate3d(${P.x.toFixed(2)}px,${P.y.toFixed(2)}px,0)`;
      podpis.classList.toggle("lewo", P.x > innerWidth - 300);
    };
    const punktNa = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + Math.min(r.width / 2, 34), y: r.top + Math.min(r.height / 2, 26) };
    };
    /* wspólna klatka (lib/klatka.ts): ramkę i punkt mierzymy w "czytaj", piszemy w "pisz" */
    let q: { x: number; y: number } | null = null;
    const petla: Zadanie = {
      czytaj: () => {
        ramaD.mierz();
        q = przyp && przyp.isConnected ? punktNa(przyp) : null;
      },
      pisz: (n) => {
        raf = 0;
        const dt = last ? Math.min(0.05, (n - last) / 1000) : 0.016;
        last = n;
        const r = ramaD.krok(dt, 11);
        if (q) {
          P.x = q.x;
          P.y = q.y;
          rys();
        }
        if (r || widac) budz();
        else last = 0;
      },
    };
    const budz = () => {
      if (raf) return;
      raf = 1;
      wKlatce(petla);
    };
    const czekaj = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    const ruch = (ms: number, fn: (u: number) => void) =>
      new Promise<void>((res) => {
        if (red()) {
          fn(1);
          return res();
        }
        const t0 = performance.now();
        let k = false;
        const f = (n?: number) => {
          if (k) return;
          const u = Math.min(1, ((n || performance.now()) - t0) / ms);
          fn(u);
          if (u < 1) requestAnimationFrame(f);
          else {
            k = true;
            res();
          }
        };
        requestAnimationFrame(f);
        setTimeout(() => {
          if (!k) f(t0 + ms);
        }, ms + 300);
      });
    const przewijak = (el: Element) => {
      for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 2) return e;
      }
      return null;
    };
    async function pokazElement(el: Element) {
      const R = red();
      const sc = przewijak(el);
      if (sc) {
        const a = sc.getBoundingClientRect(),
          r = el.getBoundingClientRect();
        if (r.top < a.top + 8 || r.bottom > a.bottom - 8) {
          sc.scrollTo({ top: sc.scrollTop + r.top - a.top - (a.height - r.height) / 2, behavior: R ? "auto" : "smooth" });
          await czekaj(R ? 30 : 520);
        }
      }
      const r = el.getBoundingClientRect(),
        m = 70;
      if (r.top < m || r.bottom > innerHeight - m) {
        const y = scrollY + r.top - Math.max(m, (innerHeight - r.height) / 2);
        const lenis = pobierzLenis();
        if (lenis) lenis.scrollTo(Math.max(0, y), { duration: R ? 0 : 1.05, force: true, immediate: R });
        else scrollTo({ top: y, behavior: R ? "auto" : "smooth" });
        let a = -1,
          cisza = 0;
        const t0 = performance.now();
        while (performance.now() - t0 < 1600) {
          await new Promise<void>((q) => {
            requestAnimationFrame(() => q());
            setTimeout(q, 60);
          });
          const t = el.getBoundingClientRect().top;
          cisza = Math.abs(t - a) < 0.5 ? cisza + 1 : 0;
          a = t;
          if (cisza > 4) break;
        }
      }
    }
    async function idzDo(el: Element, o: { podpis?: string; od?: Element | null; czas?: number } = {}) {
      if (!el || !el.getBoundingClientRect) return false;
      clearTimeout(chowaj);
      const my = ++tok;
      przyp = null;
      podpis.classList.remove("on");
      await pokazElement(el);
      if (my !== tok) return false;
      if (!widac) {
        widac = true;
        const od = o.od && o.od.getBoundingClientRect ? o.od.getBoundingClientRect() : null;
        P.x = od ? od.left + od.width / 2 : innerWidth - 70;
        P.y = od ? od.top + od.height / 2 : innerHeight - 70;
        rys();
        root.classList.add("pw-k-duch-jest");
      }
      const A = { ...P },
        B0 = punktNa(el),
        dist = Math.hypot(B0.x - A.x, B0.y - A.y);
      const nx = -(B0.y - A.y) / (dist || 1),
        ny = (B0.x - A.x) / (dist || 1),
        luk = Math.min(90, dist * 0.18);
      ramaD.cel(null);
      budz();
      await ruch(o.czas || Math.min(1050, 420 + dist * 0.55), (u) => {
        const k = u < 0.5 ? 8 * u ** 4 : 1 - 8 * (1 - u) ** 4,
          B = punktNa(el),
          cx = (A.x + B.x) / 2 + nx * luk,
          cy = (A.y + B.y) / 2 + ny * luk;
        P.x = (1 - k) ** 2 * A.x + 2 * (1 - k) * k * cx + k * k * B.x;
        P.y = (1 - k) ** 2 * A.y + 2 * (1 - k) * k * cy + k * k * B.y;
        rys();
      });
      if (my !== tok) return false;
      przyp = el;
      ramaD.zKropli(P.x, P.y, 24);
      ramaD.cel(el, { pad: 6 });
      budz();
      if (o.podpis) {
        podpis.textContent = o.podpis;
        podpis.classList.add("on");
      }
      await czekaj(red() ? 200 : 420);
      return true;
    }
    async function klik(el: Element, o: { naprawde?: boolean } = {}) {
      clearTimeout(chowaj);
      if (!red()) duchEl.animate([{ scale: 1 }, { scale: 0.8, offset: 0.35 }, { scale: 1 }], { duration: 380, easing: "cubic-bezier(.7,0,.3,1)" });
      await czekaj(red() ? 0 : 130);
      fala(el, { mocna: true });
      if (o.naprawde && el instanceof HTMLElement) el.click();
      await czekaj(red() ? 120 : 300);
      return true;
    }
    function ukryj() {
      clearTimeout(chowaj);
      ++tok;
      widac = false;
      przyp = null;
      podpis.classList.remove("on");
      root.classList.remove("pw-k-duch-jest");
      ramaD.cel(null);
      budz();
    }
    /* wywołanie jak funkcja (asystent, ARCH): leci, obrysowuje, "klika" (niczego nie klika naprawdę), sam się chowa po chwili ciszy */
    const pokaz = async (cel: Element | string, o: OpcjeDucha = {}) => {
      const el = typeof cel === "string" ? document.querySelector(cel) : cel;
      if (!el) return;
      const ok = await idzDo(el, { podpis: o.podpis });
      if (ok && o.kliknij) await klik(el);
      if (ok) {
        clearTimeout(chowaj);
        chowaj = window.setTimeout(ukryj, 4200);
      }
    };
    sprzatanie.push(() => {
      bezKlatki(petla);
      raf = 0;
      clearTimeout(chowaj);
      ++tok;
    });
    return Object.assign(pokaz, { idzDo, klik, ukryj }) as Duch;
  })();

  wlaczMysz();
  MYSZ.addEventListener("change", wlaczMysz, sig);
  MNIEJ.addEventListener("change", wlaczMysz, sig);

  return {
    api: { duch, obrysuj: (el, o) => fala(el, o) },
    zniszcz() {
      stop.abort();
      sprzatanie.forEach((f) => f());
      root.remove();
    },
  };
}
