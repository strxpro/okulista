"use client";

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from "react";
import { createPortal, flushSync } from "react-dom";
import type { ManifestGalerii, Oprawka } from "@/server/typy";
import { slowaOprawek, zKolorem } from "@/i18n/oprawki";
import { slowaWspolne } from "@/i18n/wspolne";
import { useJezyk } from "@/i18n/klient";
import { t, tekst, zl } from "@/i18n/slownik";
import { Ikona } from "@/components/ui/ikony";
import { PasekTresci } from "@/components/ui/pasek-tresci";
import { kadry as kadryOprawki, zdjecieKafla, type Kadr } from "@/lib/galeria";
import { clamp, czyMniejRuchu, EXPO } from "@/lib/ruch";
import { rejestr, stanStrony, szyna } from "@/lib/szyna";
import { zatrzymajPrzewijanie, wznowPrzewijanie } from "@/lib/przewijanie";
import { skocz } from "@/lib/skocz";
import { zdarzenie } from "@/lib/api";
import { useZamontowany } from "@/lib/hooki";
import { AkcjeOprawki, OpisOprawki, type SalonKrotki } from "./opis";
import { Rezerwacja } from "./rezerwacja";
import { ScenaKart } from "./scena";
import { PelnyEkran, poloz, polozPanel, polozPasek, przelot, R_PODGLADU, stronaPowiekszona, szarosc, uklad, widac, type Uklad } from "./podglad-ruch";
import { sumaStanu } from "./dane";
import { Miniatury, Powieksz } from "./miniatury";
import { Arkusz } from "./arkusz";
import { Szczypanie } from "./szczypanie";
import { PrzyciskPrzechylu } from "./przechyl-przycisk";
import type { Prostokat, Zrodlo } from "./siatka-gl";

/*
 * Podgląd oprawki (port Viewer z rozpiski): zdjęcie przypływa z kafla na środek, obok opis dokładnie tej samej
 * wysokości (na telefonie pod spodem, z miniaturami w równym rzędzie). Krzyżyk siedzi na zdjęciu w prawym górnym rogu.
 * Na miejscu: karuzela ujęć w 3D z rampą prędkości, głębia z mapy (paralaksa), kolory z płynnym przenikaniem.
 * Zamknięcie: zdjęcie wraca tam, gdzie źródło jest teraz; narożnik płynnie przechodzi w krzywiznę kafla.
 * Telefon pionowo: karta jest arkuszem, który chowa się pociągnięty palcem w dół (arkusz.ts), a zdjęcie na pełnym ekranie
 * powiększa się dwoma palcami (szczypanie.ts).
 * Komponent montuje się raz (portal do body); galeria steruje nim przez ref (ApiPodgladu).
 */
export type ApiPodgladu = {
  otworz(id: string, zrodlo: Zrodlo | null, kolor?: string): void;
  zamknij(): Promise<DOMRect | null>;
  teraz(): string | null;
  kolor(slug: string): void;
};

type Props = {
  oprawki: Oprawka[];
  manifest: ManifestGalerii;
  salony: SalonKrotki[];
  dniRezerwacji: number;
  /** źródło zamknięcia, gdy pierwotne zniknęło (kafel odjechał, siatka się przefiltrowała) */
  celZamkniecia(id: string): Zrodlo | null;
  /** zmiana otwartej oprawki albo koloru (adres strony, statystyki) */
  onZmiana?(id: string | null, kolor: string | null): void;
  ref?: Ref<ApiPodgladu>;
};

type Rect = Prostokat & { rad?: number; sm?: number };

export function Podglad({ oprawki, manifest, salony, dniRezerwacji, celZamkniecia, onZmiana, ref }: Props) {
  const jezyk = useJezyk();
  const s = t(slowaOprawek, jezyk);
  const sw = t(slowaWspolne, jezyk);
  const [otwarty, setOtwarty] = useState(false);
  const [id, setId] = useState<string | null>(null);
  const [kolor, setKolor] = useState("");
  const [widok, setWidok] = useState<"opis" | "rezerwacja">("opis");
  const [tryb, setTryb] = useState<Uklad["tryb"]>("na");
  const [zwarty, setZwarty] = useState(false);
  /* zdjęcie na cały ekran (kliknięte w podglądzie) */
  const [pelny, setPelny] = useState(false);
  const [indeks, setIndeks] = useState(0);
  /* zdjęcie, które leci ze źródła: zwykle zdjęcie kafla, z muru nowości to ujęcie, które było na kaflu */
  const [foto, setFoto] = useState<string | null>(null);

  const box = useRef<HTMLDivElement>(null);
  const fig = useRef<HTMLElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const ark = useRef<HTMLDivElement>(null);
  const tlo = useRef<HTMLDivElement>(null);
  const xBtn = useRef<HTMLButtonElement>(null);
  const pan = useRef<HTMLDivElement>(null);
  const wn = useRef<HTMLDivElement>(null);
  const pasPod = useRef<HTMLDivElement>(null);
  const scena = useRef<ScenaKart | null>(null);
  const ekran = useRef<PelnyEkran | null>(null);
  const arkusz = useRef<Arkusz | null>(null);
  const szczyp = useRef<Szczypanie | null>(null);
  const naTle = useRef(false);
  const st = useRef({
    busy: false,
    chce: false,
    otwarty: false,
    id: null as string | null,
    kolor: "",
    src: null as Zrodlo | null,
    back: null as HTMLElement | null,
    cel: null as Prostokat | null,
    /* dokąd leci zdjęcie przy otwieraniu: zmiana rozmiaru okna poprawia ten cel w locie */
    lot: null as Prostokat | null,
    czeka: [] as ((r: DOMRect | null) => void)[],
    U: null as Uklad | null,
    nast: null as { id: string; zrodlo: Zrodlo | null; kolor?: string } | null,
  });

  const o = useMemo(() => oprawki.find((x) => x.id === id) ?? null, [oprawki, id]);
  const kadry = useMemo<Kadr[]>(() => (o ? kadryOprawki(manifest, o, kolor) : []), [manifest, o, kolor]);
  /* najnowsze wersje funkcji dla wywołań odroczonych (kolejna oprawka po zamknięciu, kolor tej samej) */
  const otworzRef = useRef<(id: string, zrodlo: Zrodlo | null, kolor?: string) => void>(() => undefined);
  const zmienKolorRef = useRef<(slug: string) => void>(() => undefined);
  const kadryRef = useRef(kadry);
  const oprawkiRef = useRef(oprawki);
  const onZmianaRef = useRef(onZmiana);
  const celRef = useRef(celZamkniecia);
  useLayoutEffect(() => {
    kadryRef.current = kadry;
    oprawkiRef.current = oprawki;
    onZmianaRef.current = onZmiana;
    celRef.current = celZamkniecia;
  });

  const zamontowany = useZamontowany();
  const portal = zamontowany ? document.body : null;

  const ustawUklad = useCallback((U: Uklad) => {
    st.current.U = U;
    if (pan.current) polozPanel(pan.current, U.o, U.zapas);
    setTryb(U.tryb);
    setZwarty(U.zwarty);
  }, []);

  useLayoutEffect(() => {
    if (tryb === "pod") polozPasek(pasPod.current, st.current.U?.p);
    if (ekran.current?.m) ekran.current.rysuj();
  }, [tryb, kadry.length, otwarty]);

  /* kliknięcie w zdjęcie: na cały ekran i z powrotem; w trakcie ruchu zawraca z miejsca */
  const powieksz = useCallback((on: boolean) => {
    const S = st.current;
    if (!S.otwarty || S.busy || !ekran.current || arkusz.current?.wRuchu) return;
    setPelny(on);
    void ekran.current.przelacz(on, czyMniejRuchu());
    /* strzałki znikają razem z pełnym ekranem, fokus wraca na zdjęcie */
    if (!on && document.activeElement?.matches(".op-strz")) box.current?.querySelector<HTMLElement>(".op-v-pow")?.focus({ preventScroll: true });
  }, []);

  /* źródło zamknięcia: pierwotne, a gdy zniknęło, to kafel tej oprawki widoczny teraz, a w ostateczności środek */
  const gdzie = useCallback((): Rect => {
    const S = st.current;
    let r: Rect | null = S.src ? S.src.rect() : null;
    let rad = S.src?.rad,
      sm = S.src?.sm;
    if (!widac(r) && S.id) {
      const z = celRef.current(S.id);
      const rr = z?.rect() ?? null;
      if (widac(rr) && z) {
        r = rr;
        rad = z.rad;
        sm = z.sm;
      }
    }
    if (!r || !(r.width > 0)) {
      const t = S.cel ?? uklad(kadryRef.current.length).f;
      r = { left: t.left + t.width * 0.35, top: t.top + t.height * 0.35, width: t.width * 0.3, height: t.height * 0.3 };
      rad = r.height * 0.2;
      sm = 0.6;
    }
    return { left: r.left, top: r.top, width: r.width, height: r.height, rad: rad ?? r.height * 0.2, sm: sm ?? 0.6 };
  }, []);

  /** karta zniknęła z ekranu (zdjęcie doleciało do kafla b albo arkusz zjechał): warstwa, scena i strona wracają do zera */
  const sprzatnij = useCallback((b: Rect) => {
    const S = st.current,
      f = fig.current!;
    S.otwarty = false;
    flushSync(() => setOtwarty(false));
    box.current?.classList.remove("on", "gotowy");
    f.getAnimations().forEach((a) => a.cancel());
    szarosc(f, 0);
    arkusz.current?.zeruj();
    S.src?.release?.();
    scena.current?.zwolnij();
    S.busy = false;
    S.chce = false;
    S.id = null;
    S.src = null;
    wznowPrzewijanie();
    stanStrony.ustaw({ podglad: false });
    onZmianaRef.current?.(null, null);
    const back = S.back;
    S.back = null;
    if (back?.isConnected) back.focus({ preventScroll: true });
    const d = new DOMRect(b.left, b.top, b.width, b.height);
    S.czeka.splice(0).forEach((fn) => fn(d));
    /* w międzyczasie ktoś poprosił o inną oprawkę (np. czat) */
    const n = S.nast;
    S.nast = null;
    if (n) otworzRef.current(n.id, n.zrodlo, n.kolor);
  }, []);

  /* scena 3D, pełny ekran i gesty: jedne na całe życie podglądu (płótno i tekstury żyją tylko przy otwartej karcie) */
  useEffect(() => {
    const w = box.current,
      f = fig.current,
      im = img.current;
    if (!portal || !w || !f || !im || !ark.current || !tlo.current) return;
    const sc = new ScenaKart({
      fig: f,
      img: im,
      onIndeks: (k) => {
        w.querySelectorAll<HTMLElement>(".op-postep").forEach((b) => (b.style.transform = "scaleX(0)"));
        setIndeks(k);
      },
      onPostep: (p) => {
        const b = w.querySelector<HTMLElement>('.op-m[aria-current="true"] .op-postep');
        if (b) b.style.transform = `scaleX(${p.toFixed(3)})`;
      },
      onGotowa: () => w.classList.add("gotowy"),
    });
    scena.current = sc;
    const pe = new PelnyEkran({
      warstwa: w,
      fig: f,
      scena: () => scena.current,
      karta: () => (st.current.U ?? uklad(kadryRef.current.length)).f,
      rad: () => R_PODGLADU,
      ile: () => kadryRef.current.length,
      mini: () => (st.current.U?.p && pasPod.current ? { el: pasPod.current, r: st.current.U.p } : null),
      naKarcie: () => szczyp.current?.zeruj(),
    });
    ekran.current = pe;
    const sz = new Szczypanie({ warstwa: w, fig: f, scena: () => scena.current, ekran: () => ekran.current, powieksz });
    szczyp.current = sz;
    sc.przedKlatka = (dt) => sz.krok(dt);
    sc.naZmiane = () => sz.zmiana();
    const ar = new Arkusz({
      warstwa: w,
      ark: ark.current,
      tlo: tlo.current,
      tresc: () => wn.current,
      wolno: () => {
        const S = st.current;
        /* zaczęta rezerwacja nie może zniknąć od jednego ruchu palcem */
        const wpisane = Array.from(wn.current?.querySelectorAll<HTMLInputElement>(".op-rez input.pole, .op-rez textarea") ?? []).some((p) => p.value.trim());
        /* strona powiększona dwoma palcami: palec przesuwa wtedy widok */
        return S.otwarty && !S.busy && !pe.wl && !pe.m && S.U?.tryb === "pod" && !wpisane && !stronaPowiekszona();
      },
      onRusz: () => {
        sc.puscPalec();
        sc.wstrzymaj(true);
        st.current.src?.hide?.(false);
      },
      onPowrot: () => {
        sc.wstrzymaj(false);
        st.current.src?.hide?.(true);
      },
      onSchowana: () => {
        st.current.busy = true;
        sc.stop();
        sprzatnij(gdzie());
      },
    });
    arkusz.current = ar;
    return () => {
      ar.zniszcz();
      arkusz.current = null;
      sz.zniszcz();
      pe.zerwij();
      szczyp.current = null;
      ekran.current = null;
      sc.zniszcz();
      scena.current = null;
    };
  }, [portal, powieksz, sprzatnij, gdzie]);

  const zamknij = useCallback((): Promise<DOMRect | null> => {
    const S = st.current;
    return new Promise((res) => {
      if (!S.otwarty) {
        res(null);
        return;
      }
      S.czeka.push(res);
      if (S.busy) {
        S.chce = true;
        return;
      }
      /* krzyżyk albo Escape, gdy karta jedzie za palcem lub wraca: zjeżdża w dół, skąd jest */
      const ar = arkusz.current;
      if (ar?.wRuchu) {
        if (!ar.schodzi) ar.schowaj();
        return;
      }
      S.busy = true;
      const f = fig.current!,
        reduced = czyMniejRuchu();
      void (async () => {
        /* z pełnego ekranu najpierw na kartę, dopiero stamtąd do kafla */
        if (ekran.current?.wl || ekran.current?.m) {
          setPelny(false);
          await ekran.current.przelacz(false, reduced);
        }
        scena.current?.stop();
        box.current?.classList.remove("on", "gotowy");
        scena.current?.schowaj();
        const b = gdzie(),
          g1 = S.src?.szary ? clamp(S.src.szary()) : 0;
        let oddane = false;
        const oddaj = () => {
          if (oddane) return;
          oddane = true;
          S.src?.hide?.(false);
        };
        await przelot(f, S.cel ?? uklad(kadryRef.current.length).f, b, {
          ms: 560,
          ra: R_PODGLADU,
          rb: b.rad ?? b.height * 0.2,
          g0: 0,
          g1,
          sa: 0.6,
          sb: b.sm ?? 0.6,
          co: (t) => {
            if (t > 0.42) oddaj();
          },
          reduced,
        });
        oddaj();
        if (!reduced)
          await f
            .animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: "cubic-bezier(.33,0,.67,1)", fill: "forwards" })
            .finished.catch(() => undefined);
        sprzatnij(b);
      })();
    });
  }, [gdzie, sprzatnij]);

  const otworz = useCallback(
    (nowy: string, zrodlo: Zrodlo | null, kol?: string) => {
      const S = st.current;
      const op = oprawkiRef.current.find((x) => x.id === nowy);
      if (!op) return;
      if (S.otwarty) {
        if (S.id === nowy) {
          if (kol && op.kolory.some((k) => k.slug === kol)) zmienKolorRef.current(kol);
          return;
        }
        S.nast = { id: nowy, zrodlo, kolor: kol };
        void zamknij();
        return;
      }
      if (S.busy || !fig.current || !box.current) return;
      S.busy = true;
      S.chce = false;
      S.otwarty = true;
      S.id = nowy;
      S.src = zrodlo;
      S.back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const k = kol && op.kolory.some((x) => x.slug === kol) ? kol : op.kolory[0].slug;
      S.kolor = k;
      const ujecia = kadryOprawki(manifest, op, k),
        ile = ujecia.length,
        od = Math.max(0, zrodlo?.ujecie ? ujecia.findIndex((x) => x.kat === zrodlo.ujecie) : 0);
      const U = uklad(ile),
        cel = { ...U.f };
      S.lot = cel;
      zatrzymajPrzewijanie();
      stanStrony.ustaw({ podglad: true });
      flushSync(() => {
        setId(nowy);
        setKolor(k);
        setWidok("opis");
        setIndeks(od);
        setFoto(zrodlo?.foto ?? null);
        setOtwarty(true);
        ustawUklad(U);
      });
      polozPasek(pasPod.current, U.p);
      /* ujęcia rozpakowują się w osobnym wątku w trakcie lotu: scena po wylądowaniu ma je od razu */
      scena.current?.przygotuj(ujecia[od] ? [ujecia[od], ...ujecia] : ujecia);
      if (wn.current) wn.current.scrollTop = 0;
      const f = fig.current!,
        reduced = czyMniejRuchu();
      const r0 = gdzie(),
        g0 = zrodlo?.szary ? clamp(zrodlo.szary()) : 0;
      poloz(f, r0, r0.rad ?? r0.height * 0.2, r0.sm);
      szarosc(f, g0);
      zrodlo?.hide?.(true);
      void box.current?.offsetWidth;
      box.current?.classList.add("on");
      onZmianaRef.current?.(nowy, k);
      zdarzenie("oprawka", { oprawkaId: nowy, jezyk });
      if (!reduced) f.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 170, easing: "linear" });
      void (async () => {
        await przelot(f, r0, cel, { ms: 660, ra: r0.rad ?? r0.height * 0.2, rb: R_PODGLADU, g0, g1: 0, sa: r0.sm ?? 0.6, sb: 0.6, reduced });
        S.cel = cel;
        S.lot = null;
        S.busy = false;
        if (S.chce) {
          void zamknij();
          return;
        }
        /* na dotyku fokus bierze cała karta: fokus ze skryptu rysowałby na krzyżyku obwódkę dla klawiatury */
        (matchMedia("(hover: none)").matches ? box : xBtn).current?.focus({ preventScroll: true });
        void scena.current?.start(kadryOprawki(manifest, op, S.kolor), zdjecieKafla(op), od);
      })();
    },
    [manifest, gdzie, zamknij, ustawUklad, jezyk],
  );
  useLayoutEffect(() => {
    otworzRef.current = otworz;
  });

  const zmienKolor = useCallback(
    (slug: string) => {
      const S = st.current;
      const op = oprawkiRef.current.find((x) => x.id === S.id);
      if (!op || slug === S.kolor || !op.kolory.some((k) => k.slug === slug)) return;
      S.kolor = slug;
      setKolor(slug);
      void scena.current?.kolor(kadryOprawki(manifest, op, slug));
      onZmianaRef.current?.(op.id, slug);
    },
    [manifest],
  );
  useLayoutEffect(() => {
    zmienKolorRef.current = zmienKolor;
  });

  useImperativeHandle(ref, () => ({ otworz, zamknij, teraz: () => (st.current.otwarty ? st.current.id : null), kolor: zmienKolor }), [otworz, zamknij, zmienKolor]);

  /* klawiatura: Escape zamyka (z pełnego ekranu najpierw wraca na kartę), strzałki zmieniają ujęcie, Tab krąży w podglądzie */
  useEffect(() => {
    if (!otwarty) return;
    const klawisz = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (ekran.current?.wl) powieksz(false);
        else void zamknij();
        return;
      }
      const t = e.target instanceof Element ? e.target : null;
      if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && !t?.closest("input,textarea,select,[role=slider],.tabs,.op-kol-w")) {
        const sc = scena.current;
        if (!sc) return;
        e.preventDefault();
        sc.idz(sc.idx() + (e.key === "ArrowRight" ? 1 : -1));
        return;
      }
      if (e.key !== "Tab" || !box.current) return;
      const f = Array.from(box.current.querySelectorAll<HTMLElement>('button:not([disabled]),[href],input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])')).filter(
        (el) => !el.closest("[inert]") && el.getClientRects().length && getComputedStyle(el).visibility !== "hidden",
      );
      if (!f.length) return;
      const a = f[0],
        z = f[f.length - 1];
      if (!box.current.contains(document.activeElement)) {
        e.preventDefault();
        a.focus();
      } else if (e.shiftKey && (document.activeElement === a || document.activeElement === box.current)) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault();
        a.focus();
      }
    };
    const rozmiar = () => {
      const S = st.current;
      if (!S.otwarty || !fig.current || (S.busy && !S.lot)) return;
      const U = uklad(kadryRef.current.length);
      ustawUklad(U);
      /* pasek adresu schował się, gdy zdjęcie jeszcze leciało: opis od razu sięga do dołu, a zdjęcie dolatuje w nowe miejsce */
      if (S.lot) {
        Object.assign(S.lot, U.f);
        polozPasek(pasPod.current, U.p);
        return;
      }
      S.cel = U.f;
      const ar = arkusz.current;
      if (U.tryb !== "pod" && ar?.wRuchu) {
        ar.zeruj();
        scena.current?.wstrzymaj(false);
        S.src?.hide?.(true);
      }
      if (ekran.current?.m) {
        szczyp.current?.zeruj();
        ekran.current.rysuj();
        return;
      }
      poloz(fig.current, U.f, R_PODGLADU);
      polozPasek(pasPod.current, U.p);
    };
    addEventListener("keydown", klawisz);
    addEventListener("resize", rozmiar);
    return () => {
      removeEventListener("keydown", klawisz);
      removeEventListener("resize", rozmiar);
    };
  }, [otwarty, zamknij, powieksz, ustawUklad]);

  /* inna liczba ujęć po zmianie koloru: pasek miniatur ma inną wysokość */
  useEffect(() => {
    const S = st.current;
    if (!S.otwarty || S.busy || !fig.current) return;
    const U = uklad(kadry.length);
    if (S.U && U.o.top === S.U.o.top && U.o.height === S.U.o.height) return;
    S.cel = U.f;
    ustawUklad(U);
  }, [kadry.length, ustawUklad]);

  /* rezerwacja albo opis: treść przenika się w panelu */
  const pierwszyWidok = useRef(true);
  useLayoutEffect(() => {
    if (pierwszyWidok.current) {
      pierwszyWidok.current = false;
      return;
    }
    const el = wn.current;
    if (!el) return;
    el.scrollTop = 0;
    if (!czyMniejRuchu()) el.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 520, easing: EXPO });
    if (widok === "rezerwacja") window.setTimeout(() => el.querySelector<HTMLElement>(".op-rez input.pole")?.focus({ preventScroll: true }), 60);
    else el.querySelector<HTMLElement>("#op-zamow")?.focus({ preventScroll: true });
  }, [widok]);

  /* panel zmienił katalog (np. oprawka zniknęła): zamykamy */
  useEffect(() => {
    if (otwarty && id && !o) void zamknij();
  }, [otwarty, id, o, zamknij]);

  const przymierz = async () => {
    const op = o;
    if (!op) return;
    await zamknij();
    szyna.emit("wizyta:pokaz", { usluga: "przymiarka", oprawka: op.id });
    if (!rejestr.wizyta) skocz("wizyta");
  };
  const zapytaj = async () => {
    const op = o;
    if (!op) return;
    const k = st.current.kolor;
    await zamknij();
    szyna.emit("kontakt:dodaj", { oprawkaId: op.id, kolor: k });
    if (!rejestr.kontakt) skocz("kontakt");
  };

  if (!portal) return null;
  const brak = o ? sumaStanu(o) === 0 : false;
  const fokus = (on: boolean) => scena.current?.ustawFokus(on);
  const idz = (j: number) => {
    /* miniatura zdjęcia, które już widać: wraca do 1x */
    if (scena.current?.idx() === j) szczyp.current?.zmiana();
    scena.current?.idz(j);
  };

  return createPortal(
    <div
      ref={box}
      className="op-v"
      data-uklad={tryb}
      data-pelny={pelny ? "" : undefined}
      hidden={!otwarty}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={o?.nazwa ?? s.tytul}
      /* tło zamyka tylko prawdziwe kliknięcie w tło, a nie zaznaczanie tekstu puszczone poza kartą */
      onPointerDown={(e) => (naTle.current = e.target === box.current)}
      onClick={(e) => {
        if (e.target === box.current && naTle.current) void zamknij();
      }}
    >
      <div ref={tlo} className="op-tlo" />
      {/* na telefonie pionowo to jedzie za palcem; przy układzie obok siebie pudełko nic nie zmienia */}
      <div ref={ark} className="op-ark">
        <span className="op-uchwyt" aria-hidden="true" />
        <figure ref={fig} className="op-v-fig">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={img} src={o ? (foto ?? zdjecieKafla(o)) : undefined} alt={o ? `${o.nazwa}, ${zKolorem(tekst(o.materialOpis, jezyk), o.id, kolor, jezyk).toLowerCase()}` : ""} draggable={false} />
          <Powieksz pelny={pelny} ile={kadry.length} jezyk={jezyk} onKlik={() => powieksz(!pelny)} onKrok={(d) => scena.current && idz(scena.current.idx() + d)} />
          <button ref={xBtn} type="button" className="op-x" aria-label={pelny ? s.pomniejsz : s.zamknijZdjecie} onClick={() => (pelny ? powieksz(false) : void zamknij())}>
            <Ikona nazwa="x" className="ikona" />
          </button>
          <figcaption>{o?.nowosc ? <span className="op-znak">{s.nowosc}</span> : null}</figcaption>
          <PrzyciskPrzechylu jezyk={jezyk} />
          {tryb === "na" && <Miniatury kadry={kadry} indeks={indeks} jezyk={jezyk} onIdz={idz} onFokus={fokus} />}
        </figure>
        {tryb === "pod" && <Miniatury ref={pasPod} className="pod" kadry={kadry} indeks={indeks} jezyk={jezyk} onIdz={idz} onFokus={fokus} />}
        <div ref={pan} className="op-opis" data-zwarte={zwarty && widok === "opis" ? "" : undefined} inert={pelny}>
          <div ref={wn} className="op-wn pt-okno" data-lenis-prevent>
            {o && widok === "opis" && (
              <>
                <OpisOprawki o={o} kolor={kolor} onKolor={zmienKolor} salony={salony} jezyk={jezyk} />
                <AkcjeOprawki
                  cena={o.cena}
                  brak={brak}
                  zwarte={zwarty}
                  jezyk={jezyk}
                  onZarezerwuj={() => setWidok("rezerwacja")}
                  onPrzymierz={() => void przymierz()}
                  onZapytaj={() => void zapytaj()}
                />
              </>
            )}
            {o && widok === "rezerwacja" && (
              <Rezerwacja o={o} kolor={kolor} salony={salony} dniRezerwacji={dniRezerwacji} jezyk={jezyk} onWroc={() => setWidok("opis")} />
            )}
          </div>
          <PasekTresci okno={wn} />
        </div>
      </div>
      <span className="vh" aria-live="polite">
        {o ? `${o.nazwa}, ${zl(o.cena)}` : sw.wczytywanie}
      </span>
    </div>,
    portal,
  );
}
