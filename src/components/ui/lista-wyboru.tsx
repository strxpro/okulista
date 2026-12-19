"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ZdarzenieWskaznika, type RefObject } from "react";
import { createPortal } from "react-dom";
import { clamp, czyMniejRuchu } from "@/lib/ruch";
import { menuDol } from "@/lib/skocz";
import { bezOgonkow, cn } from "@/lib/utils";
import { chwytPalcem } from "./chwyt-paska";
import { WarstwySzkla } from "./szklo";
import { ZmienTekst } from "./zmien-tekst";
import "./lista-wyboru.css";

/*
 * Lista wyboru w stylu strony zamiast natywnego <select>:
 *   <ListaWyboru podpis="Cylinder" etykieta="Cylinder" opcje={[{ wartosc: -0.75, etykieta: "−0,75" }]} wartosc={v} onZmiana={setV} liczby />
 * Pole to przycisk z rolą combobox (fokus zostaje na nim cały czas), lista to szklany panel w <body>: nie ucina go żaden rodzic
 * i leży nad dolnym paskiem. Panel stoi w układzie dokumentu, więc przy przewijaniu jedzie razem z polem bez drgania.
 * Białe zaznaczenie ma szerokość pola i goni wskaźnik albo klawisze: przód szybciej, tył później, miękkie lądowanie.
 * Klawisze: strzałki, Home, End, PageUp, PageDown, Enter, spacja, Escape, Tab (wybiera) i wpisanie wartości: "-1,25", "1.25", "90" (Backspace cofa znak).
 * Wygląd pola i panelu: lista-wyboru.css (lw-).
 */
export type OpcjaListy<T> = { wartosc: T; etykieta: string };
type Aktywny = { i: number; /** ruch z klawiatury: lista sama dojeżdża do tej opcji */ klawisz: boolean };

/** odsunięcie zaznaczenia od krawędzi panelu */
const P = 7;
/** przerwa między polem a panelem, odstęp od krawędzi okna, największa wysokość */
const PRZERWA = 8,
  BRZEG = 8,
  MAKS = 326;
/** tyle trwa zamykanie (lista-wyboru.css) */
const ZAMYKANIE = 150;
/** po takiej przerwie znak, który nie pasuje do wpisu, zaczyna nowy; po dłuższej każdy */
const WPIS_MS = 1300,
  WPIS_NOWY = 4000;

/* otwarta jest najwyżej jedna lista na stronie */
let zamknijOtwarta: (() => void) | null = null;

/* "−1,25", "-1.25" i "+1,25" w jednym zapisie: zwykły minus, kropka, bez plusa i stopni */
const uprosc = (s: string) =>
  bezOgonkow(s)
    .replace(/[−–]/g, "-")
    .replace(/,/g, ".")
    .replace(/[\s°+]/g, "")
    .replace(/^(-?)\./, "$10.");

/** Opcja pasująca do tego, co wpisano, albo -1. Bez znaku: najpierw plusy, a gdy ich nie ma, sama wartość ("1.25" to −1,25 w cylindrach). */
export function dopasujWpis(etykiety: readonly string[], wpis: string): number {
  const w = uprosc(wpis),
    E = etykiety.map(uprosc);
  if (!w) return -1;
  const szukaj = (z: (e: string) => string) => E.flatMap((e, i) => (z(e).startsWith(w) ? [i] : []));
  let k = szukaj((e) => e);
  if (!k.length && /^\d/.test(w) && !wpis.includes("+")) k = szukaj((e) => e.replace("-", ""));
  if (!k.length) return -1;
  /* "-1" to −1,00, a nie −12,00: najbliżej tego, co już wpisano */
  const cel = Math.abs(Number(w)) || 0,
    ile = (i: number) => Math.abs(Math.abs(parseFloat(E[i])) - cel);
  return k.reduce((a, b) => (ile(b) < ile(a) ? b : a));
}

export function ListaWyboru<T extends string | number>({
  opcje,
  wartosc,
  onZmiana,
  etykieta,
  podpis,
  liczby,
  nakladka,
  className,
  klasaPanelu,
}: {
  opcje: readonly OpcjaListy<T>[];
  wartosc: T;
  /** tylko gdy wybrano coś innego niż teraz */
  onZmiana: (v: T) => void;
  /** nazwa dla czytników ekranu */
  etykieta: string;
  /** mały napis w polu */
  podpis?: string;
  /** liczby równają się do prawej, przecinek pod przecinkiem */
  liczby?: boolean;
  /** pole jest przezroczyste i leży na wartości rysowanej przez rodzica (licznik mocy); panel jest węższy i na środku */
  nakladka?: boolean;
  className?: string;
  klasaPanelu?: string;
}) {
  const id = useId();
  const calosc = useRef<HTMLSpanElement>(null);
  const pole = useRef<HTMLButtonElement>(null);
  const [faza, setFaza] = useState<"otwarta" | "zamyka" | null>(null);
  const [aktywny, setAktywny] = useState<Aktywny>({ i: 0, klawisz: false });
  const wpis = useRef({ t: "", kiedy: 0 });
  const wybrana = opcje.findIndex((o) => o.wartosc === wartosc);
  const otwarta = faza === "otwarta";
  const akt = clamp(aktywny.i, 0, opcje.length - 1);

  const zamknij = useCallback(() => setFaza((f) => (f === "otwarta" ? "zamyka" : f)), []);
  const schowaj = useCallback(() => setFaza((f) => (f === "zamyka" ? null : f)), []);
  const najedz = useCallback((i: number) => setAktywny((a) => (a.i === i ? a : { i, klawisz: false })), []);

  const otworz = (i = wybrana) => {
    if (zamknijOtwarta !== zamknij) zamknijOtwarta?.();
    zamknijOtwarta = zamknij;
    setAktywny({ i: Math.max(0, i), klawisz: true });
    setFaza("otwarta");
    /* Safari nie daje fokusu klikniętym przyciskom, a bez niego nie działają klawisze */
    pole.current?.focus({ preventScroll: true });
  };
  const wybierz = (i: number) => {
    const o = opcje[i];
    wpis.current.t = "";
    setAktywny({ i, klawisz: false });
    zamknij();
    if (o && o.wartosc !== wartosc) onZmiana(o.wartosc);
  };

  const klawisz = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.ctrlKey || e.metaKey) return;
    const naKoniec = opcje.length - 1;
    const idz = (i: number, t = "") => {
      e.preventDefault();
      wpis.current.t = t;
      if (otwarta) setAktywny({ i: clamp(i, 0, naKoniec), klawisz: true });
      else otworz(clamp(i, 0, naKoniec));
    };
    switch (e.key) {
      case "ArrowDown":
        return idz(otwarta ? akt + 1 : wybrana);
      case "ArrowUp":
        if (otwarta && e.altKey) {
          e.preventDefault();
          return wybierz(akt);
        }
        return idz(otwarta ? akt - 1 : wybrana);
      case "Home":
        return idz(0);
      case "End":
        return idz(naKoniec);
      case "PageDown":
      case "PageUp":
        if (otwarta) idz(akt + (e.key === "PageDown" ? 7 : -7));
        return;
      case "Enter":
      case " ":
        e.preventDefault();
        /* przytrzymany klawisz, który otworzył listę, jeszcze nic nie wybiera */
        if (e.repeat) return;
        return otwarta ? wybierz(akt) : otworz();
      case "Escape":
        if (!otwarta) return;
        e.preventDefault();
        e.stopPropagation();
        wpis.current.t = "";
        return zamknij();
      case "Tab":
        if (otwarta) wybierz(akt);
        return;
    }
    const w = wpis.current,
      cofa = e.key === "Backspace";
    if ((!cofa && e.key.length !== 1) || e.altKey) return;
    e.preventDefault();
    /* czas wciśnięcia, a nie obsługi: zajęta strona nie urywa wpisywanej liczby */
    const teraz = e.timeStamp,
      przerwa = teraz - w.kiedy,
      nazwy = opcje.map((o) => o.etykieta);
    w.kiedy = teraz;
    let t = cofa ? w.t.slice(0, -1) : e.key === "+" || przerwa > WPIS_NOWY ? e.key : w.t + e.key,
      i = dopasujWpis(nazwy, t);
    /* minus, plus i litera mogą od razu zacząć nową liczbę albo słowo */
    if (i < 0 && !cofa && (przerwa > WPIS_MS || /[-−–\p{L}]/u.test(e.key))) i = dopasujWpis(nazwy, (t = e.key));
    if (i >= 0) return idz(i, t);
    /* znak, który do niczego nie pasuje, wypada: "-1,5" i "25" to dalej −1,25, a nie samo 25 */
    if (cofa || /[-−–+]/.test(e.key)) w.t = t;
    if (!cofa && !otwarta) otworz();
  };

  return (
    <span ref={calosc} className={cn("lw", nakladka && "lw-nakladka", className)}>
      {podpis && (
        <label className="lw-podpis" htmlFor={`${id}-p`}>
          {podpis}
        </label>
      )}
      <button
        ref={pole}
        id={`${id}-p`}
        type="button"
        role="combobox"
        className="lw-pole"
        aria-label={podpis === etykieta ? undefined : etykieta}
        aria-haspopup="listbox"
        aria-expanded={otwarta}
        aria-controls={otwarta ? `${id}-l` : undefined}
        aria-activedescendant={otwarta ? `${id}-${akt}` : undefined}
        data-bez-magnesu=""
        onClick={() => (otwarta ? zamknij() : otworz())}
        onKeyDown={klawisz}
        /* Firefox robi z puszczonej spacji kliknięcie mimo preventDefault przy wciśnięciu */
        onKeyUp={(e) => e.key === " " && e.preventDefault()}
        /* Tylko fokus, który przeszedł na inny element. Safari zabiera go polu przy każdym dotknięciu, także drugim, i to przed
           kliknięciem: lista się zamykała, a klik zaraz otwierał ją od nowa. Dotknięcie obok zamyka nasłuch w Panelu. */
        onBlur={(e) => e.relatedTarget && zamknij()}
      >
        <span className="vh">{opcje[wybrana]?.etykieta}</span>
        {!nakladka && (
          <span className="lw-wartosc" aria-hidden="true">
            <ZmienTekst tekst={opcje[wybrana]?.etykieta ?? ""} />
          </span>
        )}
      </button>
      {!nakladka && <i className="lw-strzalka" aria-hidden="true" />}
      {faza &&
        createPortal(
          <Panel
            id={id}
            etykieta={etykieta}
            opcje={opcje}
            wybrana={wybrana}
            aktywny={aktywny}
            zamyka={faza === "zamyka"}
            poleRef={calosc}
            naSrodku={nakladka}
            className={cn("glass lw-panel", liczby && "lw-liczby", nakladka && "lw-srodek", klasaPanelu)}
            onNajedz={najedz}
            onWybor={wybierz}
            onZamknij={zamknij}
            onSchowaj={schowaj}
          />,
          document.body,
        )}
    </span>
  );
}

type Strona = "dol" | "gora";

function Panel<T>({
  id,
  etykieta,
  opcje,
  wybrana,
  aktywny,
  zamyka,
  poleRef,
  naSrodku,
  className,
  onNajedz,
  onWybor,
  onZamknij,
  onSchowaj,
}: {
  id: string;
  etykieta: string;
  opcje: readonly OpcjaListy<T>[];
  wybrana: number;
  aktywny: Aktywny;
  zamyka: boolean;
  poleRef: RefObject<HTMLElement | null>;
  naSrodku?: boolean;
  className: string;
  onNajedz: (i: number) => void;
  onWybor: (i: number) => void;
  onZamknij: () => void;
  onSchowaj: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const okno = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const kropla = useRef<HTMLElement>(null);
  const pasek = useRef<HTMLElement>(null);
  /* g, d: góra i dół zaznaczenia; s: dokąd dojeżdża lista; h: wysokość opcji; mysz: gdzie stoi; klaw: ostatni ruch był z klawiatury */
  const st = useRef({ i: -1, g: 0, d: 0, s: null as number | null, sc: 0, h: 44, mysz: null as { x: number; y: number } | null, klaw: true });
  /* pole w układzie dokumentu i miejsce panelu względem niego */
  const poz = useRef({ x: 0, y: 0, w: 0, vw: 0, vh: 0, strona: "dol" as Strona, h: 0, dx: 0 });

  /** Miejsce panelu: pod polem, a gdy brakuje miejsca, nad nim; między górnym menu a dolnym paskiem, jeśli się da. */
  const ustaw = useCallback(() => {
    const el = panel.current,
      l = lista.current,
      r = poleRef.current?.getBoundingClientRect();
    if (!el || !l || !r) return;
    const q = poz.current,
      vw = document.documentElement.clientWidth,
      vh = innerHeight,
      chce = Math.min(l.offsetHeight + 2 * P, MAKS);
    /* zaznaczenie ma dokładnie szerokość pola */
    el.style.minWidth = `${naSrodku ? Math.min(r.width + 2 * P, 156) : r.width + 2 * P}px`;
    const w = el.offsetWidth,
      lewo = clamp(naSrodku ? r.left + (r.width - w) / 2 : r.left - P, BRZEG, Math.max(BRZEG, vw - BRZEG - w));
    const pd = document.querySelector("[data-dolny-pasek]")?.getBoundingClientRect(),
      naPasku = !!pd && pd.top < vh && pd.left < lewo + w && pd.right > lewo;
    const ile = (gora: number, dol: number) => ({ gora: r.top - PRZERWA - gora, dol: dol - r.bottom - PRZERWA });
    let m = ile(menuDol() + BRZEG, naPasku ? pd.top - BRZEG : vh - BRZEG);
    /* ciasno (niski telefon): panel i tak leży nad paskami, więc może zająć całe okno */
    if (Math.max(m.gora, m.dol) < Math.min(chce, 3.5 * st.current.h)) m = ile(BRZEG, vh - BRZEG);
    const strona: Strona = m.dol >= chce || m.dol >= m.gora ? "dol" : "gora";
    const h = Math.round(Math.min(chce, Math.max(m[strona], 2 * st.current.h)));
    Object.assign(q, { x: r.left + scrollX, y: r.top + scrollY, w: r.width, vw, vh, strona, h, dx: lewo - r.left });
    el.style.height = `${h}px`;
    el.style.left = `${Math.round(lewo + scrollX)}px`;
    el.style.top = `${Math.round((strona === "dol" ? r.bottom + PRZERWA : r.top - PRZERWA - h) + scrollY)}px`;
    el.toggleAttribute("data-gora", strona === "gora");
    el.toggleAttribute("data-przewija", l.offsetHeight + 2 * P > h + 1);
  }, [poleRef, naSrodku]);

  /** Pasek w odstępie przy krawędzi i gaśnięcie góry i dołu listy. */
  const paski = useCallback(() => {
    const o = okno.current,
      b = pasek.current?.firstElementChild as HTMLElement | null;
    if (!o || !b || !pasek.current) return;
    const reszta = o.scrollHeight - o.clientHeight,
      tor = pasek.current.offsetHeight,
      /* Safari odbija listę na końcach: scrollTop schodzi wtedy poniżej zera albo poza koniec. Uchwyt się skraca, jak
         systemowy, i zostaje w pudełku */
      s = clamp(o.scrollTop, 0, Math.max(0, reszta)),
      h = Math.min(tor, Math.max(14, Math.max(30, (tor * o.clientHeight) / o.scrollHeight) - Math.abs(o.scrollTop - s)));
    o.style.setProperty("--g", `${Math.min(s, 28)}px`);
    o.style.setProperty("--d", `${Math.max(0, Math.min(reszta - s, 28))}px`);
    b.style.height = `${h}px`;
    b.style.transform = `translateY(${reszta > 0 ? ((tor - h) * s) / reszta : 0}px)`;
  }, []);

  const rysuj = () => {
    const s = st.current,
      k = kropla.current;
    if (!k) return;
    k.style.top = `${s.g.toFixed(2)}px`;
    k.style.height = `${(s.d - s.g).toFixed(2)}px`;
  };

  /* otwarcie: rozmiar i miejsce, zanim lista stanie na wybranej wartości */
  useLayoutEffect(() => {
    st.current.h = (lista.current?.firstElementChild as HTMLElement | null)?.offsetHeight || 44;
    ustaw();
  }, [ustaw]);

  useLayoutEffect(() => {
    const o = okno.current,
      s = st.current,
      pierwszy = s.i < 0;
    s.i = aktywny.i;
    s.klaw = aktywny.klawisz;
    if (!o) return;
    const g = P + aktywny.i * s.h;
    if (pierwszy) {
      s.g = g;
      s.d = g + s.h;
      o.scrollTop = g - (o.clientHeight - s.h) / 2;
      rysuj();
      paski();
    } else if (aktywny.klawisz) {
      /* sąsiednia opcja też ma być widoczna, a zaznaczenie nie może gasnąć przy brzegu */
      const zapas = s.h * 0.75,
        teraz = s.s ?? o.scrollTop;
      const cel = clamp(g - zapas < teraz ? g - zapas : g + s.h + zapas > teraz + o.clientHeight ? g + s.h + zapas - o.clientHeight : teraz, 0, o.scrollHeight - o.clientHeight);
      if (Math.abs(cel - o.scrollTop) > 0.5) {
        if (s.s === null) s.sc = o.scrollTop;
        s.s = cel;
      }
    }
  }, [aktywny, paski]);

  /* stan na końcu: przejścia w CSS ruszają od zmierzonego, zamkniętego kształtu i dają się odwrócić w połowie */
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    el.getBoundingClientRect();
    el.dataset.stan = zamyka ? "zamyka" : "otwarta";
    if (!zamyka) return;
    const t = setTimeout(onSchowaj, czyMniejRuchu() ? 0 : ZAMYKANIE);
    return () => clearTimeout(t);
  }, [zamyka, onSchowaj]);

  /* klik poza zamyka; pole samo przełącza */
  useEffect(() => {
    const poza = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!poleRef.current?.contains(t) && !panel.current?.contains(t)) onZamknij();
    };
    /* Escape działa też wtedy, gdy przeglądarka zabrała polu fokus; z fokusem obsługuje go samo pole */
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || poleRef.current?.contains(document.activeElement)) return;
      e.preventDefault();
      e.stopPropagation();
      onZamknij();
    };
    document.addEventListener("pointerdown", poza, true);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", poza, true);
      document.removeEventListener("keydown", esc, true);
    };
  }, [poleRef, onZamknij]);

  /* palec: przytrzymany uchwyt paska rośnie i prowadzi listę, zwykłe machnięcie dalej ją przewija */
  useEffect(() => {
    const o = okno.current,
      tor = pasek.current,
      b = tor?.firstElementChild as HTMLElement | null;
    if (!o || !tor || !b) return;
    return chwytPalcem(o, {
      uchwyt: b,
      droga: () => tor.offsetHeight - b.offsetHeight,
      onChwyt: (trzyma) => {
        st.current.s = null;
        tor.toggleAttribute("data-ciagnie", trzyma);
      },
    });
  }, []);

  /* jedna pętla, tylko gdy lista jest otwarta: zaznaczenie, dojazd listy i pozycja przy polu */
  useEffect(() => {
    let raf = 0,
      t0 = 0;
    const mniej = czyMniejRuchu();
    const klatka = (t: number) => {
      raf = requestAnimationFrame(klatka);
      const dt = Math.min(0.05, t0 ? (t - t0) / 1000 : 0.016),
        s = st.current,
        q = poz.current,
        o = okno.current,
        el = panel.current,
        r = poleRef.current?.getBoundingClientRect();
      t0 = t;
      if (!o || !el || !r) return;
      const w = (k: number) => (mniej ? 1 : 1 - Math.exp(-dt * k));

      const g = P + s.i * s.h,
        d = g + s.h;
      if (Math.abs(g - s.g) + Math.abs(d - s.d) > 0.04) {
        const wDol = g > s.g;
        s.g += (g - s.g) * w(wDol ? 15 : 27);
        s.d += (d - s.d) * w(wDol ? 27 : 15);
        if (Math.abs(g - s.g) + Math.abs(d - s.d) < 0.3) {
          s.g = g;
          s.d = d;
        }
        rysuj();
      }
      if (s.s !== null) {
        s.sc += (s.s - s.sc) * w(20);
        if (Math.abs(s.s - s.sc) < 0.5) s.sc = s.s;
        o.scrollTop = s.sc;
        if (s.sc === s.s) s.s = null;
      }

      const x = r.left + scrollX,
        y = r.top + scrollY;
      if (innerHeight !== q.vh || document.documentElement.clientWidth !== q.vw || Math.abs(r.width - q.w) > 0.5) {
        const widac = s.s === null && s.g >= o.scrollTop && s.d <= o.scrollTop + o.clientHeight;
        ustaw();
        /* niższe okno (obrót telefonu): zaznaczona opcja zostaje na widoku */
        if (widac) o.scrollTop = clamp(o.scrollTop, s.d + P - o.clientHeight, s.g - P);
        paski();
      } else if (Math.abs(x - q.x) + Math.abs(y - q.y) > 0.4) {
        q.x = x;
        q.y = y;
        el.style.left = `${Math.round(x + q.dx)}px`;
        el.style.top = `${Math.round(q.strona === "dol" ? y + r.height + PRZERWA : y - PRZERWA - q.h)}px`;
      }
      if (el.dataset.stan !== "otwarta") return;
      if (r.bottom < menuDol() || r.top > innerHeight) return onZamknij();
      /* przewinięta strona: panel wychodzi za okno, a po drugiej stronie pola mieści się cały */
      const miejsceDol = innerHeight - BRZEG - r.bottom - PRZERWA,
        miejsceGora = r.top - PRZERWA - menuDol() - BRZEG;
      if (q.strona === "dol" ? miejsceDol < q.h && miejsceGora >= q.h : miejsceGora + menuDol() < q.h && miejsceDol >= q.h) {
        el.style.transition = "none";
        delete el.dataset.stan;
        ustaw();
        paski();
        el.getBoundingClientRect();
        el.style.transition = "";
        el.dataset.stan = "otwarta";
      }
    };
    raf = requestAnimationFrame(klatka);
    return () => cancelAnimationFrame(raf);
  }, [poleRef, ustaw, paski, onZamknij]);

  /* kółko nad panelem nigdy nie rusza strony, także na krótkiej liście i przy jej końcu */
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const kolko = (e: WheelEvent) => {
      const o = okno.current;
      if (e.ctrlKey || !o) return;
      const s = st.current;
      s.s = null;
      s.klaw = false;
      const moze = e.deltaY > 0 ? o.scrollTop < o.scrollHeight - o.clientHeight - 0.5 : o.scrollTop > 0.5;
      if (moze && o.contains(e.target as Node)) return;
      e.preventDefault();
      if (moze) o.scrollTop += e.deltaY;
    };
    el.addEventListener("wheel", kolko, { passive: false });
    return () => el.removeEventListener("wheel", kolko);
  }, []);

  const podMysza = () => {
    const o = okno.current,
      s = st.current;
    if (!o || !s.mysz || s.klaw) return;
    onNajedz(clamp(Math.floor((s.mysz.y - o.getBoundingClientRect().top + o.scrollTop - P) / s.h), 0, opcje.length - 1));
  };
  const ruchMyszy = (e: ZdarzenieWskaznika) => {
    if (e.pointerType !== "mouse" || pasek.current?.hasAttribute("data-ciagnie")) return;
    const s = st.current;
    /* lista przewinięta klawiszami pod nieruchomą myszą nie zmienia zaznaczenia */
    if (s.mysz?.x === e.clientX && s.mysz.y === e.clientY) return;
    s.mysz = { x: e.clientX, y: e.clientY };
    s.klaw = false;
    podMysza();
  };

  /* pasek daje się ciągnąć; klik w tor od razu przenosi */
  const ciagnij = (e: ZdarzenieWskaznika<HTMLElement>) => {
    const tor = e.currentTarget,
      b = tor.firstElementChild as HTMLElement,
      o = okno.current;
    if (!o || e.button !== 0) return;
    const T = tor.getBoundingClientRect(),
      B = b.getBoundingClientRect(),
      s = st.current,
      chwyt = e.clientY >= B.top && e.clientY <= B.bottom ? e.clientY - B.top : B.height / 2;
    const jedz = (y: number) => {
      s.s = null;
      o.scrollTop = ((y - T.top - chwyt) / Math.max(1, T.height - B.height)) * (o.scrollHeight - o.clientHeight);
    };
    s.mysz = null;
    tor.setAttribute("data-ciagnie", "");
    tor.setPointerCapture(e.pointerId);
    const ruch = (z: PointerEvent) => jedz(z.clientY);
    const pusc = () => {
      tor.removeAttribute("data-ciagnie");
      tor.removeEventListener("pointermove", ruch);
    };
    tor.addEventListener("pointermove", ruch);
    tor.addEventListener("lostpointercapture", pusc, { once: true });
    jedz(e.clientY);
  };

  return (
    /* wciśnięcie w panelu nie zabiera fokusu z pola; duża kropla kursora zasłaniałaby liczbę, więc na liście jest sama kropka */
    <div ref={panel} className={className} data-lenis-prevent="" data-wlasny-kursor="" inert={zamyka} onMouseDown={(e) => e.preventDefault()}>
      <WarstwySzkla bezRefrakcji />
      <div ref={okno} className="lw-okno" onScroll={() => (paski(), podMysza())} onPointerMove={ruchMyszy} onPointerLeave={() => (st.current.mysz = null)}>
        <i ref={kropla} className="lw-kropla" aria-hidden="true" />
        <ul
          ref={lista}
          id={`${id}-l`}
          role="listbox"
          aria-label={etykieta}
          onClick={(e) => {
            const li = (e.target as Element).closest<HTMLElement>("[data-i]");
            if (li) onWybor(Number(li.dataset.i));
          }}
        >
          {opcje.map((o, i) => (
            <li key={i} id={`${id}-${i}`} role="option" aria-selected={i === wybrana} data-i={i} data-akt={i === aktywny.i ? "" : undefined}>
              <span>{o.etykieta}</span>
            </li>
          ))}
        </ul>
      </div>
      <i ref={pasek} className="lw-pasek" aria-hidden="true" onPointerDown={ciagnij}>
        <b />
      </i>
    </div>
  );
}
