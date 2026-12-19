"use client";

import "./panel.css";
import { useEffect, useLayoutEffect, useRef, useState, type JSX, type KeyboardEvent as RKeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { OPIS_ROL } from "@/lib/typy-wspolne";
import { Ik, type NazwaIkony } from "./ikony";
import { Awatar, Sw } from "./kontrolki";
import { flip, pozycje, stworzKrople, wejscie, zmienneRuchu, type Pozycje } from "./ruch";
import { KontekstPanelu, stworzSterownik, useP, useSterownik, type Sterownik } from "./sterownik";
import { czyZakladka, NAZWY_ZAKLADEK, type StanPanelu, type Zakladka } from "./typy";
import { NAZWA_SALONU, dlugi, wPolsce, wielka } from "./wspolne";
import { useTeraz } from "./zegar";
import { Arkusz } from "./arkusz";
import { Tosty } from "./tosty";
import { zamontujAsystenta } from "./asystent";
import { odznaki } from "./liczby";
import { Pulpit } from "./widoki/pulpit";
import { Wizyty } from "./widoki/wizyty";
import { Magazyn } from "./widoki/magazyn";
import { Zamowienia } from "./widoki/zamowienia";
import { Klienci } from "./widoki/klienci";
import { Newsletter } from "./widoki/newsletter";
import { Pracownicy } from "./widoki/pracownicy";
import { Statystyki } from "./widoki/statystyki";
import { Ustawienia } from "./widoki/ustawienia";
import { Szukaj } from "./widoki/szukaj";

/*
 * Panel salonu (rozpiska panel.js): jedno okno z ośmioma zakładkami, lepki nagłówek z szukaniem ("/"), szuflada
 * z formularzami, tosty z "Cofnij", asystent AI w rogu. Na telefonie zakładki są na dole, szuflada wjeżdża od dołu.
 * Dane przychodzą z serwera (StanPanelu) i wracają po każdej zmianie; co 30 s panel sam dociąga nowości ze strony.
 */
export function Panel({ poczatek }: { poczatek: StanPanelu }) {
  const [s] = useState<Sterownik>(() => stworzSterownik(poczatek, "pulpit"));
  /* router.refresh() (zdarzenie "dane:zmiana") przynosi nowszy stan z serwera; sterownik bierze go tylko, gdy jest nowszy.
     W efekcie, nie w renderze: magazyn sterownika powiadamia inne komponenty. */
  const pierwszy = useRef(poczatek);
  useLayoutEffect(() => {
    if (poczatek !== pierwszy.current) s.przyjmij(poczatek, false);
  }, [poczatek, s]);
  return (
    <KontekstPanelu.Provider value={s}>
      <Okno />
    </KontekstPanelu.Provider>
  );
}

const IKONY: Record<Zakladka, NazwaIkony> = {
  pulpit: "pulpit",
  wizyty: "wizyty",
  magazyn: "magazyn",
  zamowienia: "zamowienia",
  klienci: "klienci",
  newsletter: "list",
  pracownicy: "pracownicy",
  statystyki: "statystyki",
  ustawienia: "ustawienia",
};

function Okno() {
  const s = useSterownik();
  const ciemny = useP((x) => x.stan.ustawienia.motywPanelu === "ciemny");
  const szuka = useP((x) => !!x.ui.q);
  const ark = useP((x) => !!x.ark);
  const [zjechane, setZjechane] = useState(false);
  const korzen = useRef<HTMLDivElement>(null);
  const glowna = useRef<HTMLDivElement>(null);
  const gora = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const k = korzen.current!;
    s.ustawEl("korzen", k);
    s.ustawEl("glowna", glowna.current);
    zmienneRuchu(k);
    const g = gora.current!;
    const ro = new ResizeObserver(() => k.style.setProperty("--pn-gh", `${g.offsetHeight}px`));
    ro.observe(g);
    return () => ro.disconnect();
  }, [s]);

  /* umowa layoutu panelu: motyw ciemny to klasa "ciemny" na <html> (czyta ją też asystent AI i pasek przeglądarki) */
  useLayoutEffect(() => {
    const h = document.documentElement;
    h.classList.toggle("ciemny", ciemny);
    h.style.colorScheme = ciemny ? "dark" : "light";
    return () => {
      h.classList.remove("ciemny");
      h.style.colorScheme = "";
    };
  }, [ciemny]);

  /* zakładka z adresu (#wizyty) i zapis zakładki w adresie, żeby odświeżenie zostawiało w tym samym miejscu */
  const zak = useP((x) => x.ui.zak);
  useEffect(() => {
    const h = location.hash.slice(1);
    if (czyZakladka(h)) s.idz(h);
    const naHash = () => {
      const z = location.hash.slice(1);
      if (czyZakladka(z) && z !== s.get().ui.zak) s.idz(z);
    };
    addEventListener("hashchange", naHash);
    return () => removeEventListener("hashchange", naHash);
  }, [s]);
  useEffect(() => {
    if (location.hash.slice(1) !== zak) history.replaceState(null, "", `#${zak}`);
  }, [zak]);

  /* nowości ze strony: co 30 s, gdy karta jest na wierzchu, i od razu po powrocie do karty */
  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) void s.odswiez();
    }, 30000);
    const wid = () => {
      if (!document.hidden) {
        void s.odswiez();
        s.pokazNowe();
      }
    };
    document.addEventListener("visibilitychange", wid);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", wid);
    };
  }, [s]);

  /* "/" otwiera szukanie */
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== "/" || s.get().ark) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input,textarea,select,[contenteditable]")) return;
      e.preventDefault();
      s.el.szuk?.focus();
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [s]);

  /* asystent AI w rogu (czat montuje się, gdy jest gotowy) */
  useEffect(() => {
    if (!korzen.current) return;
    return zamontujAsystenta(s, korzen.current);
  }, [s]);

  return (
    <div
      ref={korzen}
      className={`pn${ciemny ? " pn-ciemny" : ""}${zjechane ? " pn-zjechane" : ""}${szuka ? " pn-szuka" : ""}${ark ? " pn-ark-otw" : ""}`}
      data-asystent="panel"
    >
      <div className="pn-tlo" aria-hidden="true">
        <i />
        <i />
      </div>
      <Bok inert={ark} />
      <div
        ref={glowna}
        className="pn-glowna"
        data-lenis-prevent
        inert={ark}
        onScroll={(e) => {
          const z = e.currentTarget.scrollTop > 6;
          if (z !== zjechane) setZjechane(z);
        }}
      >
        <header className="pn-gora" ref={gora}>
          <Tytul />
          <PoleSzukania />
          <div className="pn-gora-ja">
            <PrzelacznikMotywu />
            <Wyloguj />
          </div>
        </header>
        <Widok />
      </div>
      <Tosty />
      <Arkusz />
    </div>
  );
}

function Bok({ inert }: { inert: boolean }) {
  const s = useSterownik();
  const zak = useP((x) => x.ui.zak);
  const stan = useP((x) => x.stan);
  const ja = stan.ja;
  const teraz = useTeraz(stan.t);
  const zakladki = s.dostepne();
  const nav = useRef<HTMLDivElement>(null);
  const kr = useRef<HTMLElement>(null);
  const kropla = useRef<ReturnType<typeof stworzKrople> | null>(null);
  const n = odznaki(stan, wPolsce(teraz).data);

  useLayoutEffect(() => {
    if (!nav.current || !kr.current) return;
    s.ustawEl("nav", nav.current);
    const k = stworzKrople(nav.current, kr.current);
    kropla.current = k;
    return () => k.zniszcz();
  }, [s]);
  useLayoutEffect(() => {
    const b = nav.current?.querySelector<HTMLElement>(`[data-z="${zak}"]`) ?? null;
    kropla.current?.idz(b);
    const N = nav.current;
    if (b && N && N.scrollWidth > N.clientWidth + 2) N.scrollTo({ left: b.offsetLeft - (N.clientWidth - b.offsetWidth) / 2, behavior: "smooth" });
  }, [zak, zakladki.length]);

  const klawisze = (e: RKeyboardEvent) => {
    const t = Array.from(nav.current?.querySelectorAll<HTMLButtonElement>("[role=tab]") ?? []),
      i = t.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const d = ({ ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 } as Record<string, number>)[e.key];
    const j = d ? (i + d + t.length) % t.length : e.key === "Home" ? 0 : e.key === "End" ? t.length - 1 : -1;
    if (j < 0) return;
    e.preventDefault();
    t[j].focus();
    s.idz(t[j].dataset.z as Zakladka);
  };

  return (
    <nav className="pn-bok" aria-label="Zakładki panelu" inert={inert}>
      <div className="pn-marka" aria-hidden="true">
        <b>Dobner</b>
        <small>Panel salonu</small>
      </div>
      <div ref={nav} className="pn-nav" role="tablist" aria-orientation="vertical" aria-label="Zakładki panelu" onKeyDown={klawisze}>
        <i ref={kr} className="pn-kropla" aria-hidden="true" />
        {zakladki.map((z) => {
          const x = n[z] ?? 0;
          return (
            <button
              key={z}
              type="button"
              role="tab"
              id={`pn-t-${z}`}
              aria-controls="pn-widok"
              aria-selected={z === zak}
              tabIndex={z === zak ? 0 : -1}
              data-z={z}
              data-asystent={`zakladka-${z}`}
              title={NAZWY_ZAKLADEK[z]}
              onClick={() => s.idz(z)}
            >
              <Ik n={IKONY[z]} />
              <span className="pn-nav-t">{NAZWY_ZAKLADEK[z]}</span>
              {x > 0 && (
                <span className={`pn-odz${z === "zamowienia" ? " pilne" : ""}${z === "magazyn" && n.brak ? " brak" : ""}`} aria-label={`${x} do uwagi`}>
                  <ZmienTekst tekst={String(x)} />
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="pn-ja">
        <Awatar imie={`${ja.imie} ${ja.nazwisko}`} />
        <span className="pn-ja-t">
          <b>{`${ja.imie} ${ja.nazwisko}`.trim()}</b>
          <small>
            {OPIS_ROL[ja.rola].nazwa}, {ja.salony.length > 1 ? "oba salony" : NAZWA_SALONU[ja.salony[0]]}
          </small>
        </span>
        <PrzelacznikMotywu />
        <Wyloguj />
      </div>
    </nav>
  );
}

function PrzelacznikMotywu() {
  const s = useSterownik();
  const ciemny = useP((x) => x.stan.ustawienia.motywPanelu === "ciemny");
  return (
    <span className="pn-motyw" title="Ciemny panel">
      <span className="pn-motyw-t" aria-hidden="true">
        Ciemny panel
      </span>
      <Sw on={ciemny} onChange={(v) => s.motyw(v)} label="Ciemny panel" />
    </span>
  );
}

function Wyloguj() {
  const router = useRouter();
  const [trwa, setTrwa] = useState(false);
  return (
    <button
      type="button"
      className="pn-wyloguj"
      aria-label="Wyloguj"
      title="Wyloguj"
      disabled={trwa}
      onClick={async () => {
        setTrwa(true);
        try {
          await api("/api/auth/wylogowanie", { metoda: "POST", dane: {} });
        } catch {
          /* i tak wracamy do logowania */
        } finally {
          router.replace("/panel/logowanie");
          router.refresh();
        }
      }}
    >
      <Ik n="wyjdz" />
    </button>
  );
}

function Tytul() {
  const zak = useP((x) => x.ui.zak);
  const q = useP((x) => x.ui.q.trim());
  const t = useP((x) => x.stan.t);
  const teraz = useTeraz(t);
  return (
    <div className="pn-tyt">
      <p className="pn-pod">{wielka(dlugi(wPolsce(teraz).data))}</p>
      <h3>
        <ZmienTekst tekst={q ? "Szukaj" : NAZWY_ZAKLADEK[zak]} />
      </h3>
    </div>
  );
}

function PoleSzukania() {
  const s = useSterownik();
  const q = useP((x) => x.ui.q);
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    s.ustawEl("szuk", ref.current);
  }, [s]);
  return (
    <label className="pn-szuk">
      <Ik n="szukaj" />
      <input
        ref={ref}
        type="search"
        value={q}
        placeholder="Szukaj klienta, oprawki, godziny"
        aria-label="Szukaj w całym panelu"
        data-asystent="szukaj"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="search"
        onChange={(e) => s.szukaj(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && q) {
            e.stopPropagation();
            s.szukaj("");
          }
          if (e.key === "Enter") {
            const r = s.el.widok?.querySelector<HTMLButtonElement>(".pn-wynik");
            if (r) {
              e.preventDefault();
              r.click();
            }
          }
        }}
      />
      <kbd aria-hidden="true">/</kbd>
      <button
        type="button"
        className="pn-czysc"
        aria-label="Wyczyść szukanie"
        onClick={() => {
          s.szukaj("");
          ref.current?.focus();
        }}
      >
        <Ik n="x" />
      </button>
    </label>
  );
}

const WIDOKI: Record<Zakladka, () => JSX.Element> = {
  pulpit: Pulpit,
  wizyty: Wizyty,
  magazyn: Magazyn,
  zamowienia: Zamowienia,
  klienci: Klienci,
  newsletter: Newsletter,
  pracownicy: Pracownicy,
  statystyki: Statystyki,
  ustawienia: Ustawienia,
};

/* widok zakładki: przy zmianie zakładki wchodzi falą, przy zmianie danych elementy dojeżdżają na nowe miejsca (FLIP) */
function Widok() {
  const s = useSterownik();
  const zak = useP((x) => x.ui.zak);
  const q = useP((x) => x.ui.q.trim());
  const nowy = useP((x) => x.nowy);
  useP((x) => x.stan);
  useP((x) => x.ui);
  const ref = useRef<HTMLDivElement>(null);
  const przed = useRef<Pozycje | null>(null);
  const bylNowy = useRef(nowy);
  useLayoutEffect(() => {
    s.ustawEl("widok", ref.current);
  }, [s]);
  useLayoutEffect(() => {
    const w = ref.current;
    if (!w) return;
    if (bylNowy.current !== nowy) {
      bylNowy.current = nowy;
      wejscie(w);
    } else if (!s.get().ui.ciagnie) flip(w, przed.current);
    przed.current = pozycje(w);
    const p = w.querySelector<HTMLElement>(".pn-lepki");
    s.el.korzen?.style.setProperty("--pn-ph", `${p ? p.offsetHeight : 0}px`);
  });
  const W = WIDOKI[zak];
  return (
    <div ref={ref} className="pn-widok" id="pn-widok" role="tabpanel" aria-labelledby={`pn-t-${zak}`} tabIndex={-1}>
      {q ? <Szukaj /> : <W key={zak} />}
    </div>
  );
}

