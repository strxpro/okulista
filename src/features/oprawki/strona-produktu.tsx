"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ManifestGalerii, Oprawka } from "@/server/typy";
import { slowaOprawek, zKolorem } from "@/i18n/oprawki";
import { useJezyk } from "@/i18n/klient";
import { sciezka } from "@/i18n/jezyki";
import { t, tekst, zl } from "@/i18n/slownik";
import { Ikona } from "@/components/ui/ikony";
import { PasekTresci } from "@/components/ui/pasek-tresci";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { kadry as kadryOprawki, zdjecieKafla } from "@/lib/galeria";
import { czyMniejRuchu, EXPO } from "@/lib/ruch";
import { podmienAdres } from "@/lib/adres";
import { wznowPrzewijanie, zatrzymajPrzewijanie } from "@/lib/przewijanie";
import { rejestr, stanStrony, szyna } from "@/lib/szyna";
import { zdarzenie } from "@/lib/api";
import { czekaj } from "@/lib/utils";
import { Miniatury, Powieksz } from "./miniatury";
import { AkcjeOprawki, OpisOprawki, type SalonKrotki } from "./opis";
import { PelnyEkran, polozPasek } from "./podglad-ruch";
import { Rezerwacja } from "./rezerwacja";
import { ScenaKart } from "./scena";
import { Szczypanie } from "./szczypanie";
import { PrzyciskPrzechylu } from "./przechyl-przycisk";
import { sumaStanu } from "./dane";
import { gladz, puscGladz } from "./pomoc";

/*
 * Strona produktu (/oprawki/<id>): ten sam układ co podgląd, ale jako zwykła strona, którą można komuś wysłać.
 * Zdjęcie z karuzelą ujęć i głębią, obok opis dokładnie tej samej wysokości (na telefonie pod spodem), kolory
 * w adresie (?kolor=slug), rezerwacja do odbioru w salonie, przymiarka i pytanie przenoszą na stronę główną.
 * Kliknięcie w zdjęcie powiększa je na cały ekran tak samo jak w podglądzie (PelnyEkran): zdjęcie odrywa się wtedy
 * od układu, a .op-p-miejsce trzyma po nim miejsce.
 */
type Props = {
  o: Oprawka;
  manifest: ManifestGalerii;
  salony: SalonKrotki[];
  dniRezerwacji: number;
  powiazane: Oprawka[];
  /** kolor z adresu (?kolor=slug), sprawdzony na serwerze */
  kolorStart?: string;
};

export function StronaProduktu({ o, manifest, salony, dniRezerwacji, powiazane, kolorStart }: Props) {
  const jezyk = useJezyk();
  const s = t(slowaOprawek, jezyk);
  const router = useRouter();
  const [kolor, setKolor] = useState(kolorStart && o.kolory.some((x) => x.slug === kolorStart) ? kolorStart : o.kolory[0].slug);
  const [widok, setWidok] = useState<"opis" | "rezerwacja">("opis");
  const [indeks, setIndeks] = useState(0);
  const [skopiowano, setSkopiowano] = useState(false);
  const [pelny, setPelny] = useState(false);
  const kadry = useMemo(() => kadryOprawki(manifest, o, kolor), [manifest, o, kolor]);
  const N = kadry.length;

  const fig = useRef<HTMLElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const wn = useRef<HTMLDivElement>(null);
  const lewa = useRef<HTMLDivElement>(null);
  const miejsce = useRef<HTMLDivElement>(null);
  const rzad = useRef<HTMLDivElement>(null);
  const mini = useRef<HTMLDivElement>(null);
  const ekran = useRef<PelnyEkran | null>(null);
  const scena = useRef<ScenaKart | null>(null);
  const szczyp = useRef<Szczypanie | null>(null);
  const kadryRef = useRef(kadry);
  useLayoutEffect(() => {
    kadryRef.current = kadry;
  });

  /* scena 3D, wstrzymana poza ekranem */
  useEffect(() => {
    const f = fig.current,
      im = img.current;
    if (!f || !im) return;
    const sc = new ScenaKart({
      fig: f,
      img: im,
      onIndeks: (k) => {
        lewa.current?.querySelectorAll<HTMLElement>(".op-postep").forEach((b) => (b.style.transform = "scaleX(0)"));
        setIndeks(k);
      },
      onPostep: (p) => {
        lewa.current?.querySelectorAll<HTMLElement>('.op-m[aria-current="true"] .op-postep').forEach((b) => (b.style.transform = `scaleX(${p.toFixed(3)})`));
      },
    });
    sc.przedKlatka = (dt) => szczyp.current?.krok(dt);
    sc.naZmiane = () => szczyp.current?.zmiana();
    scena.current = sc;
    void sc.start(kadryRef.current, zdjecieKafla(o));
    const io = new IntersectionObserver(([e]) => sc.wstrzymaj(!e.isIntersecting));
    io.observe(f);
    zdarzenie("oprawka", { oprawkaId: o.id, jezyk });
    return () => {
      io.disconnect();
      sc.zniszcz();
      scena.current = null;
    };
    // jezyk tylko do statystyki pierwszego wejścia; po odświeżeniu danych (nowy obiekt, ta sama oprawka) scena zostaje
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.id]);

  const powieksz = useCallback((on: boolean) => {
    const pe = ekran.current;
    if (!pe) return;
    setPelny(on);
    if (on && !pe.m) {
      puscGladz(fig.current);
      zatrzymajPrzewijanie();
      stanStrony.ustaw({ podglad: true });
    }
    void pe.przelacz(on, czyMniejRuchu());
    /* X i strzałki znikają razem z pełnym ekranem, fokus wraca na zdjęcie */
    if (!on && document.activeElement?.matches(".op-p-fig .op-x, .op-strz")) fig.current?.querySelector<HTMLElement>(".op-v-pow")?.focus({ preventScroll: true });
  }, []);

  /* gładkie narożniki zdjęcia, powiększanie na cały ekran i gesty na nim */
  useEffect(() => {
    const f = fig.current,
      l = lewa.current,
      m = miejsce.current;
    if (!f || !l || !m) return;
    gladz(f);
    const pe = new PelnyEkran({
      warstwa: l,
      fig: f,
      scena: () => scena.current,
      karta: () => m.getBoundingClientRect(),
      rad: () => parseFloat(getComputedStyle(f).getPropertyValue("--r")) || 40,
      ile: () => kadryRef.current.length,
      /* rząd pod zdjęciem (wąski ekran) odrywa się razem z nim, jego miejsce zostaje */
      mini: () => {
        const el = mini.current,
          r = rzad.current;
        if (!el || !r || !r.offsetWidth) return null;
        const n = kadryRef.current.length,
          h = ((r.offsetWidth - 8 * (n - 1)) / n) * 0.75,
          b = r.getBoundingClientRect();
        r.style.height = `${h}px`;
        return { el, r: { left: b.left, top: b.top, width: b.width, height: h } };
      },
      naKarcie: () => {
        szczyp.current?.zeruj();
        Object.assign(f.style, { width: "", height: "", transform: "" });
        polozPasek(mini.current, undefined);
        rzad.current?.removeAttribute("style");
        gladz(f);
        wznowPrzewijanie();
        stanStrony.ustaw({ podglad: false });
      },
    });
    ekran.current = pe;
    const sz = new Szczypanie({ warstwa: l, fig: f, scena: () => scena.current, ekran: () => ekran.current, powieksz });
    szczyp.current = sz;
    return () => {
      sz.zniszcz();
      if (pe.wl || pe.m) pe.zerwij();
      szczyp.current = null;
      ekran.current = null;
      puscGladz(f);
    };
  }, [powieksz]);

  /* pełny ekran: Escape wraca, strzałki zmieniają ujęcie, Tab krąży po zdjęciu i miniaturach */
  useEffect(() => {
    if (!pelny) return;
    const klawisz = (e: KeyboardEvent) => {
      const sc = scena.current,
        l = lewa.current;
      if (e.key === "Escape") {
        e.preventDefault();
        powieksz(false);
      } else if (sc && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
        e.preventDefault();
        sc.idz(sc.idx() + (e.key === "ArrowRight" ? 1 : -1));
      } else if (e.key === "Tab" && l) {
        const b = Array.from(l.querySelectorAll<HTMLElement>("button")).filter((x) => x.getClientRects().length && getComputedStyle(x).visibility !== "hidden"),
          i = b.indexOf(document.activeElement as HTMLElement);
        if (!b.length || (i > 0 && i < b.length - 1) || (i === 0 && !e.shiftKey) || (i === b.length - 1 && e.shiftKey)) return;
        e.preventDefault();
        b[e.shiftKey ? b.length - 1 : 0].focus();
      }
    };
    const rozmiar = () => {
      szczyp.current?.zeruj();
      ekran.current?.rysuj();
    };
    addEventListener("keydown", klawisz);
    addEventListener("resize", rozmiar);
    return () => {
      removeEventListener("keydown", klawisz);
      removeEventListener("resize", rozmiar);
    };
  }, [pelny, powieksz]);

  const zmienKolor = (slug: string) => {
    if (slug === kolor) return;
    setKolor(slug);
    void scena.current?.kolor(kadryOprawki(manifest, o, slug));
  };
  /* kolor w adresie: po zmianie i po odświeżeniu danych (router.refresh wpisuje adres znany routerowi) */
  useEffect(() => {
    const u = new URL(location.href);
    if (kolor === o.kolory[0].slug) u.searchParams.delete("kolor");
    else u.searchParams.set("kolor", kolor);
    if (u.href !== location.href) podmienAdres(u.pathname + u.search + u.hash);
  }, [kolor, o]);

  /* opis <-> rezerwacja: treść przenika się w miejscu */
  const poprzedni = useRef(widok);
  useLayoutEffect(() => {
    /* porównanie zamiast "pierwszy raz": w trybie strict efekt rusza dwa razy i po wejściu zabierał fokus na przycisk */
    if (poprzedni.current === widok) return;
    poprzedni.current = widok;
    const el = wn.current;
    if (!el) return;
    el.scrollTop = 0;
    if (!czyMniejRuchu()) el.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 520, easing: EXPO });
    if (widok === "rezerwacja") window.setTimeout(() => el.querySelector<HTMLElement>(".op-rez input.pole")?.focus({ preventScroll: true }), 60);
    else el.querySelector<HTMLElement>("#op-zamow")?.focus({ preventScroll: true });
  }, [widok]);

  /* przymiarka i pytanie żyją na stronie głównej: przechodzimy tam i czekamy, aż sekcja się zarejestruje */
  const naGlowna = async (kto: "wizyta" | "kontakt", akcja: () => void) => {
    router.push(sciezka(jezyk, "/") + `#${kto}`);
    /* do 15 s: na wolnym łączu (i w trybie dev) strona główna potrafi wstawać dłużej niż 6 s, a zdarzenie bez słuchacza przepada */
    for (let i = 0; i < 150 && !rejestr[kto]; i++) await czekaj(100);
    await czekaj(120);
    akcja();
  };
  const przymierz = () => void naGlowna("wizyta", () => szyna.emit("wizyta:pokaz", { usluga: "przymiarka", oprawka: o.id }));
  const zapytaj = () => void naGlowna("kontakt", () => szyna.emit("kontakt:dodaj", { oprawkaId: o.id, kolor }));

  const kopiuj = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(location.href);
      ok = true;
    } catch {
      /* bez https albo bez zgody przeglądarki: zapasowo przez zaznaczenie ukrytego pola */
      const fokus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const t = document.createElement("textarea");
      t.value = location.href;
      t.setAttribute("readonly", "");
      t.style.cssText = "position:fixed;opacity:0;pointer-events:none;inset:0 auto auto 0";
      document.body.append(t);
      t.select();
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
      t.remove();
      fokus?.focus({ preventScroll: true });
    }
    if (!ok) return;
    setSkopiowano(true);
    window.setTimeout(() => setSkopiowano(false), 2200);
  };

  const brak = sumaStanu(o) === 0;
  const idz = (j: number) => {
    if (scena.current?.idx() === j) szczyp.current?.zmiana();
    scena.current?.idz(j);
  };
  const fokus = (on: boolean) => scena.current?.ustawFokus(on);
  return (
    <main id="tresc" className="op-strona">
      <div className="wrap">
        <nav className="op-p-nav" aria-label={s.tytul}>
          <Link href={sciezka(jezyk, "/") + "#oprawki"} className="op-p-wstecz">
            <Ikona nazwa="wstecz" className="ikona" />
            {s.wstecz}
          </Link>
          <button type="button" className="op-p-kopiuj" onClick={() => void kopiuj()}>
            <Ikona nazwa={skopiowano ? "ok" : "link"} className="ikona" />
            <ZmienTekst tekst={skopiowano ? s.skopiowano : s.kopiujLink} />
          </button>
        </nav>

        <div className="op-p-uklad">
          <div
            ref={lewa}
            className="op-p-lewa"
            data-pelny={pelny ? "" : undefined}
            {...(pelny ? { role: "dialog", "aria-modal": true, "aria-label": o.nazwa, tabIndex: -1 } : null)}
          >
            <div ref={miejsce} className="op-p-miejsce">
              <figure ref={fig} className="op-p-fig">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img ref={img} src={zdjecieKafla(o)} alt={`${o.nazwa}, ${zKolorem(tekst(o.materialOpis, jezyk), o.id, kolor, jezyk).toLowerCase()}`} width={1280} height={960} draggable={false} fetchPriority="high" />
                <Powieksz pelny={pelny} ile={N} jezyk={jezyk} onKlik={() => powieksz(!pelny)} onKrok={(d) => scena.current && idz(scena.current.idx() + d)} />
                <button type="button" className="op-x" aria-label={s.pomniejsz} onClick={() => powieksz(false)}>
                  <Ikona nazwa="x" className="ikona" />
                </button>
                {o.nowosc && (
                  <figcaption>
                    <span className="op-znak">{s.nowosc}</span>
                  </figcaption>
                )}
                <PrzyciskPrzechylu jezyk={jezyk} />
                {/* dwa rzędy miniatur, jeden widoczny (CSS): na zdjęciu albo na wąskim ekranie pod nim */}
                <Miniatury className="op-p-na" kadry={kadry} indeks={indeks} jezyk={jezyk} onIdz={idz} onFokus={fokus} />
              </figure>
            </div>
            <div ref={rzad} className="op-p-rzad">
              <Miniatury ref={mini} className="op-p-pas" kadry={kadry} indeks={indeks} jezyk={jezyk} onIdz={idz} onFokus={fokus} />
            </div>
          </div>

          <div className="op-p-panel">
            <div ref={wn} className="op-wn pt-okno" data-wlasny-scroll="" data-zwarte={widok === "opis" ? "" : undefined}>
              {widok === "opis" ? (
                <>
                  <OpisOprawki o={o} kolor={kolor} onKolor={zmienKolor} salony={salony} jezyk={jezyk} naglowek="h1" />
                  {/* panel ma wysokość zdjęcia (do 574 px): większe przyciski zasłoniłyby opis */}
                  <AkcjeOprawki
                    cena={o.cena}
                    brak={brak}
                    zwarte
                    jezyk={jezyk}
                    onZarezerwuj={() => setWidok("rezerwacja")}
                    onPrzymierz={przymierz}
                    onZapytaj={zapytaj}
                  />
                </>
              ) : (
                <Rezerwacja o={o} kolor={kolor} salony={salony} dniRezerwacji={dniRezerwacji} jezyk={jezyk} onWroc={() => setWidok("opis")} />
              )}
            </div>
            <PasekTresci okno={wn} />
          </div>
        </div>

        {powiazane.length > 0 && (
          <section className="op-p-podobne" aria-labelledby="op-podobne">
            <h2 id="op-podobne" className="op-p-h2">
              {s.powiazane}
            </h2>
            <ul className="op-karty op-p-karty">
              {powiazane.map((p) => (
                <li key={p.id} className="op-oprawka">
                  <Link
                    href={sciezka(jezyk, `/oprawki/${p.id}`)}
                    className="op-foto sq"
                    ref={(el) => {
                      gladz(el);
                      return () => puscGladz(el);
                    }}
                    aria-label={`${p.nazwa}, ${zl(p.cena)}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={zdjecieKafla(p)} alt="" loading="lazy" decoding="async" width={640} height={480} draggable={false} />
                    {p.nowosc && <span className="op-znak">{s.nowosc}</span>}
                  </Link>
                  <p className="op-opis-k" aria-hidden="true">
                    <b>{p.nazwa}</b>
                    <span className="op-cena">{zl(p.cena)}</span>
                    <span className="op-mat">{tekst(p.materialOpis, jezyk)}</span>
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
