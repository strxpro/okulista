"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { Ikona, type NazwaIkony } from "@/components/ui/ikony";
import { Przycisk, PrzyciskLink } from "@/components/ui/przycisk";
import { WarstwySzkla } from "@/components/ui/szklo";
import { sciezka, sciezkaBezJezyka } from "@/i18n/jezyki";
import { useJezyk, useSlowa } from "@/i18n/klient";
import { slowaPowloki } from "@/i18n/powloka";
import { tekst, zl } from "@/i18n/slownik";
import { slowaWspolne } from "@/i18n/wspolne";
import { api, zdarzenie } from "@/lib/api";
import { useDotyk } from "@/lib/hooki";
import { wznowPrzewijanie, zatrzymajPrzewijanie } from "@/lib/przewijanie";
import { czyMniejRuchu, clamp, mix, ss } from "@/lib/ruch";
import { skocz } from "@/lib/skocz";
import { rejestr, stanStrony, szyna, useMagazyn, type Zdarzenia } from "@/lib/szyna";
import { cn } from "@/lib/utils";
import type { DzienWolny, Salon } from "@/server/typy";
import { hrefTelefonu } from "./godziny-opis";
import { rosnij, type Prost, type Wzrost } from "./lupa-telefon";
import { SEKCJE_MENU } from "./stale";
import { kategoria, szukaj, type Akcja, type OprawkaLupy, type SoczewkaLupy, type Wynik } from "./szukaj";

/*
 * Dolny pasek i lupa (#dol, #lupa, #mgla z rozpiski). Pasek: "Skontaktuj się" (ciemne pełne szkło) + miejsce na lupę.
 * Lupa rośnie z miejsca w pasku w okno na środku ekranu (szerokość i wysokość z opóźnieniem, góra szybciej), szuka
 * w oprawkach (nazwa, kolor, materiał, rodzaj, cena "do 900 zł"), soczewkach (producent, nazwa, na jak długo, do czego),
 * sekcjach, usługach i salonach, odpowiada na częste pytania z danych salonów. Nigdy "nie ma": zawsze propozycja
 * sprowadzenia. "Zapytaj asystenta" otwiera czat. Soczewki: klik wysyła "soczewki:pokaz" (producent, konkretne soczewki
 * albo pytanie o inne), a katalog pobiera się dopiero przy otwarciu lupy, więc nie obciąża wejścia na stronę.
 * Ctrl+K / Cmd+K otwiera, Esc zamyka, strzałki chodzą po wynikach. Kontrakty: data-dolny-pasek (czat stawia obok
 * kroplę), data-lupa na przycisku (galeria podskakuje nim), dowolny [data-lupa] otwiera lupę.
 * Na komputerze rośnie samo szkło lupy. Na dotyku (useDotyk) okno jest osobnym elementem .pw-okno, który od razu stoi na
 * miejscu, a z kółka wyrasta jego tło (lupa-telefon.ts): bez przeliczania układu i szkła co klatkę.
 */
type DaneLupy = { salony: Salon[]; wolne: DzienWolny[]; ustawienia: { sobotaSkoczow: boolean }; czatWlaczony: boolean };

let pamiecOprawek: OprawkaLupy[] | null = null;
let ladowanie: Promise<OprawkaLupy[]> | null = null;
function oprawki(): Promise<OprawkaLupy[]> {
  if (pamiecOprawek) return Promise.resolve(pamiecOprawek);
  if (!ladowanie)
    ladowanie = api<{ oprawki: OprawkaLupy[] }>("/api/oprawki")
      .then((d) => (pamiecOprawek = d.oprawki.map((o) => ({ ...o, slowa: o.slowa ?? "" }))))
      .catch(() => [])
      .finally(() => (ladowanie = null));
  return ladowanie;
}

/* katalog soczewek (osobna paczka) i ceny z magazynu; soczewki zdjęte ze strony w panelu nie wchodzą do podpowiedzi */
let pamiecSoczewek: SoczewkaLupy[] | null = null;
let ladowanieSoczewek: Promise<SoczewkaLupy[]> | null = null;
function soczewki(): Promise<SoczewkaLupy[]> {
  if (pamiecSoczewek) return Promise.resolve(pamiecSoczewek);
  if (!ladowanieSoczewek)
    ladowanieSoczewek = Promise.all([
      import("@/features/soczewki/katalog"),
      api<{ produkty: { id: string; cena: number }[] }>("/api/soczewki").catch(() => null),
    ])
      .then(([k, cennik]) => {
        const ceny = new Map(cennik?.produkty.map((p) => [p.id, p.cena]));
        const lista = k.SOCZEWKI.flatMap((x): SoczewkaLupy[] => {
          const jej = x.opakowania.flatMap((o) => ceny.get(k.idPozycji(x, o.sztuk)) ?? []);
          if (cennik && !jej.length) return [];
          const p = k.producent(x.producent);
          return [
            { id: x.id, nazwa: x.nazwa, firma: p.id, marka: p.nazwa, barwa: p.barwa, konstrukcja: x.konstrukcja, okres: x.okres, slowa: x.slowa ?? "", cena: jej.length ? Math.min(...jej) : null },
          ];
        });
        /* bez cennika pokazujemy katalog bez cen, ale następne otwarcie pyta znowu */
        if (cennik) pamiecSoczewek = lista;
        return lista;
      })
      .catch(() => [])
      .finally(() => (ladowanieSoczewek = null));
  return ladowanieSoczewek;
}

const IKONY_STRON: Record<string, NazwaIkony> = { "/polityka-prywatnosci": "tarcza", "/regulamin": "link" };

/** Kształt lupy między kółkiem z a oknem d; p: postęp 0..1. Góra rusza od razu, szerokość i wysokość chwilę po niej. */
const ez = (x: number) => (x < 0.5 ? 16 * x ** 5 : 1 - 16 * (1 - x) ** 5);
function ksztalt(z: Prost, d: Prost, p: number): Prost {
  const y = mix(ez(p), 1 - (1 - p) ** 4, 0.35),
    sw = ez(clamp((p - 0.12) / 0.88)),
    sh = ez(clamp((p - 0.2) / 0.8)),
    w = mix(z.w, d.w, sw);
  return { t: mix(z.t, d.t, y), w, h: mix(z.h, d.h, sh), l: mix(z.l + 31, d.l + d.w / 2, mix(y, sw, 0.5)) - w / 2, r: mix(z.r, d.r, sh) };
}

/** Klawiatura telefonu: ile zabrała ostatnio. Za pierwszym razem zgadujemy, żeby okno nie zmieniało wysokości, gdy wyjedzie. */
let klawiatura = 0;

/** Fokus wraca na przycisk. Obwódkę widać tylko przy obsłudze klawiaturą; po myszy i palcu zostałaby jako niebieskie kółko. */
function oddajFokus(el: HTMLElement | null, widoczny: boolean) {
  if (!el) return;
  el.toggleAttribute("data-cicho", !widoczny);
  el.focus({ preventScroll: true });
}

export function DolLupa({ dane }: { dane: DaneLupy }) {
  const jezyk = useJezyk();
  const s = useSlowa(slowaPowloki);
  const w = useSlowa(slowaWspolne);
  const router = useRouter();
  const pathname = usePathname();
  const glowna = sciezkaBezJezyka(pathname) === "/";
  const wejscie = useMagazyn(stanStrony, (x) => x.wejscie);
  const podglad = useMagazyn(stanStrony, (x) => x.podglad);
  const czatOtwarty = useMagazyn(stanStrony, (x) => x.czat);
  const schowane = wejscie || podglad;

  const [otwarta, setOtwarta] = useState(false);
  const [widok, setWidok] = useState(false);
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<OprawkaLupy[]>(pamiecOprawek ?? []);
  const [listaSoczewek, setListaSoczewek] = useState<SoczewkaLupy[]>(pamiecSoczewek ?? []);
  /* dopóki listy się nie wczytały, lupa nie proponuje sprowadzenia czegoś, co za chwilę sama znajdzie */
  const [gotowe, setGotowe] = useState(false);
  /* co jest na stronie w chwili otwarcia: sekcje, czat, galeria */
  const [otoczenie, setOtoczenie] = useState<{ ids: string[]; czat: boolean; galeria: boolean }>({ ids: [...SEKCJE_MENU], czat: false, galeria: false });
  const { czat, galeria } = otoczenie;
  const sekcje = useMemo(
    () =>
      otoczenie.ids.map((id) => ({
        id,
        nazwa: (w.sekcje as Record<string, string>)[id] ?? s.newsletter,
        opis: (s.opisySekcji as Record<string, string>)[id] ?? "",
      })),
    [otoczenie.ids, w, s],
  );

  const dol = useRef<HTMLDivElement>(null);
  const miejsce = useRef<HTMLSpanElement>(null);
  const E = useRef<HTMLDivElement>(null);
  const ot = useRef<HTMLButtonElement>(null);
  const sr = useRef<HTMLDivElement>(null);
  const pole = useRef<HTMLInputElement>(null);
  const wy = useRef<HTMLDivElement>(null);
  const anim = useRef({ tok: 0, p: 0, busy: false, on: false });
  /* dotyk: okno, jego rosnące tło i trwający ruch */
  const dotyk = useDotyk();
  const okno = useRef<HTMLDivElement>(null);
  const tlo = useRef<HTMLDivElement>(null);
  const wzrost = useRef<Wzrost | null>(null);
  /* oprawka otwarta z lupy: po zamknięciu podglądu fokus wraca na przycisk lupy (wynik w schowanej lupie go nie przyjmie) */
  const fokusPoPodgladzie = useRef(false);
  /* lupa otwarta Enterem albo spacją na przycisku: tylko wtedy po zamknięciu widać na nim obwódkę fokusu */
  const zKlawiatury = useRef(false);
  const otwartaOd = useRef(0);
  /* soczewki wybrane na innej stronie: czekają, aż otworzy się strona główna */
  const soczewkiPotem = useRef<Zdarzenia["soczewki:pokaz"] | null>(null);

  /* ---------- geometria: małe kółko w pasku albo okno na środku ---------- */
  const maly = useCallback((): Prost => {
    const m = miejsce.current,
      d = dol.current;
    if (!m || !d) return { l: innerWidth / 2, t: innerHeight - 80, w: 62, h: 62, r: 31 };
    const r = m.getBoundingClientRect(),
      b = parseFloat(getComputedStyle(d).bottom) || 18;
    return { l: r.left, t: innerHeight - b - 62, w: 62, h: 62, r: 31 };
  }, []);
  const duzy = useCallback((): Prost => {
    const ww = Math.min(720, innerWidth - 24),
      n = innerWidth < 700,
      t = n ? 12 : innerHeight * 0.15;
    /* klawiatura telefonu zasłania dół ekranu: okno kończy się nad nią, żeby żaden wynik nie był przykryty */
    const widac = (visualViewport?.height ?? innerHeight) - t - 12;
    return { l: (innerWidth - ww) / 2, t, w: ww, h: Math.min(612, innerHeight * (n ? 0.62 : 0.68), Math.max(240, widac)), r: 42 };
  }, []);
  const put = useCallback((r: Prost) => {
    const el = E.current;
    if (!el) return;
    Object.assign(el.style, { left: `${r.l}px`, top: `${r.t}px`, bottom: "auto", width: `${r.w}px`, height: `${r.h}px` });
    /* --r dziedziczy całe wnętrze lupy (ok. 100 elementów): zapis tylko przy zmianie o cały piksel, nie co klatkę */
    const rr = `${Math.round(r.r)}px`;
    if (el.style.getPropertyValue("--r") !== rr) el.style.setProperty("--r", rr);
  }, []);
  /* dotyk: okno z miejscem na klawiaturę, która zaraz wyjedzie */
  const naTelefonie = useCallback((): Prost => {
    const d = duzy();
    return { ...d, h: Math.min(d.h, Math.max(240, innerHeight - d.t - 12 - (klawiatura || innerHeight * 0.42))) };
  }, [duzy]);
  const spocznij = useCallback(() => {
    const a = anim.current;
    if (a.busy) return;
    put(a.on && !dotyk ? duzy() : maly());
    E.current?.removeAttribute("data-ruch");
  }, [put, duzy, maly, dotyk]);

  const ruchDotykiem = useCallback(
    async (otworz: boolean) => {
      const a = anim.current,
        k = okno.current,
        t = tlo.current;
      if (!k || !t) return;
      const my = ++a.tok,
        p1 = otworz ? 1 : 0,
        w0 = wzrost.current,
        p0 = w0 ? w0.teraz() : a.p;
      /* zawrócone w połowie: stoi w tym samym miejscu, w którym stało */
      const d = otworz && !w0 ? naTelefonie() : { l: k.offsetLeft, t: k.offsetTop, w: k.offsetWidth, h: k.offsetHeight, r: 42 };
      if (otworz && !w0) Object.assign(k.style, { left: `${d.l}px`, top: `${d.t}px`, width: `${d.w}px`, height: `${d.h}px`, translate: "" });
      a.p = p1;
      if (!czyMniejRuchu()) {
        const z = maly();
        a.busy = true;
        t.classList.add("on");
        E.current?.toggleAttribute("data-pod", true);
        const w = (wzrost.current = rosnij(t, k, (p) => ksztalt(z, d, p), p0, p1, (otworz ? 480 : 360) * Math.max(0.4, Math.abs(p1 - p0))));
        w0?.sprzatnij();
        await w.koniec;
        if (my !== a.tok) return;
        wzrost.current = null;
        a.busy = false;
        if (!otworz) spocznij();
        /* tło, okno i kółko zamieniają się w jednej klatce */
        t.classList.remove("on");
        k.style.opacity = otworz ? "" : "0";
        w.sprzatnij();
      } else k.style.opacity = "";
      E.current?.toggleAttribute("data-pod", otworz);
    },
    [maly, naTelefonie, spocznij],
  );

  const ruch = useCallback(
    async (otworz: boolean) => {
      const a = anim.current,
        el = E.current,
        s0 = sr.current,
        o0 = ot.current;
      if (!el || !s0 || !o0) return;
      const my = ++a.tok,
        p0 = a.p,
        p1 = otworz ? 1 : 0,
        T = czyMniejRuchu() ? 1 : otworz ? 640 : 460,
        t0 = performance.now(),
        z = maly(),
        d = duzy();
      a.busy = true;
      el.setAttribute("data-ruch", "");
      await new Promise<void>((res) => {
        const f = (n: number) => {
          if (my !== a.tok) return res();
          const u = clamp((n - t0) / T),
            qq = mix(p0, p1, u);
          a.p = qq;
          put(ksztalt(z, d, qq));
          s0.style.opacity = String(ss(0.62, 0.95, qq));
          o0.style.opacity = String(1 - ss(0, 0.3, qq));
          if (u < 1) requestAnimationFrame(f);
          else res();
        };
        requestAnimationFrame(f);
      });
      if (my === a.tok) {
        a.busy = false;
        spocznij();
      }
    },
    [maly, duzy, put, spocznij],
  );

  /* lupa stoi w miejscu w pasku: przy zmianie rozmiaru, języka (szerokość przycisku) i gdy czat robi miejsce na kroplę.
     Bez obserwowania stylu <html>: tam co klatkę piszą przewijanie i ściany, a każdy zapis odpalał 760 ms pomiarów. */
  useEffect(() => {
    const d = dol.current;
    if (!d) return;
    /* kropla jest już w dokumencie: o miejscu na nią decyduje dalej sama kropla (:has w powloka.css), jak przed zmianą ustawień */
    d.removeAttribute("data-czat");
    const html = document.documentElement;
    /* zmienna na <html> przelicza styl całej strony (po przewinięciu całej na telefonie 150-270 ms), więc tylko przy zmianie */
    let w0 = "";
    const szer = () => {
      const w = `${d.offsetWidth}px`;
      if (w !== w0) html.style.setProperty("--dol-w", (w0 = w));
    };
    let raf = 0,
      koniec = 0;
    const jedz = () => {
      cancelAnimationFrame(raf);
      koniec = performance.now() + 760;
      const f = () => {
        spocznij();
        if (performance.now() < koniec) raf = requestAnimationFrame(f);
      };
      raf = requestAnimationFrame(f);
    };
    const ro = new ResizeObserver(() => {
      szer();
      jedz();
    });
    ro.observe(d);
    /* przesunięcie grupy (miejsce na kroplę czatu) jest przejściem CSS: lupa jedzie razem z nim do samego końca */
    const poPrzejsciu = (e: TransitionEvent) => {
      if (e.target === d) spocznij();
    };
    d.addEventListener("transitionrun", jedz);
    d.addEventListener("transitionend", poPrzejsciu);
    addEventListener("resize", spocznij);
    visualViewport?.addEventListener("resize", spocznij);
    szer();
    jedz();
    const t = window.setTimeout(spocznij, 600);
    void document.fonts?.ready.then(jedz);
    return () => {
      ro.disconnect();
      d.removeEventListener("transitionrun", jedz);
      d.removeEventListener("transitionend", poPrzejsciu);
      removeEventListener("resize", spocznij);
      visualViewport?.removeEventListener("resize", spocznij);
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, [spocznij]);

  /* ---------- otwieranie i zamykanie ---------- */
  const otworz = useCallback((klawiszem = false) => {
    const a = anim.current;
    if (a.on) {
      pole.current?.focus({ preventScroll: true });
      pole.current?.select();
      return;
    }
    if (stanStrony.pobierz().wejscie || stanStrony.pobierz().podglad) return;
    a.on = true;
    zKlawiatury.current = klawiszem;
    otwartaOd.current = performance.now();
    const naStronie = glowna ? new Set(Array.from(document.querySelectorAll<HTMLElement>("[data-sekcja][id]")).map((e) => e.id)) : null;
    /* od razu, jeszcze w obsłudze dotknięcia: iPhone wysuwa klawiaturę tylko dla fokusu z tego samego gestu */
    flushSync(() => {
      setOtoczenie({
        ids: [...SEKCJE_MENU, "newsletter"].filter((id) => !naStronie || naStronie.has(id)),
        czat: !!rejestr.czat && dane.czatWlaczony,
        galeria: !!rejestr.galeria && glowna,
      });
      setOtwarta(true);
      setWidok(true);
    });
  }, [glowna, dane.czatWlaczony]);
  const zamknij = useCallback((cicho = false) => {
    const a = anim.current;
    if (!a.on) return;
    a.on = false;
    wznowPrzewijanie();
    setOtwarta(false);
    if (!cicho) oddajFokus(ot.current, zKlawiatury.current);
    else if (dotyk) pole.current?.blur();
  }, [dotyk]);

  useLayoutEffect(() => {
    stanStrony.ustaw({ lupa: otwarta });
    if (otwarta) {
      zatrzymajPrzewijanie();
      pole.current?.focus({ preventScroll: true });
      /* oprawki z API (raz na stronę, odświeżane po zmianie danych) */
      const wczytaj = () => void Promise.all([oprawki().then(setLista), soczewki().then(setListaSoczewek)]).then(() => setGotowe(true));
      /* telefon: dane i katalog dopiero, gdy okno stoi; w trakcie ruchu zabierałyby mu klatki */
      if (dotyk) void ruchDotykiem(true).then(wczytaj);
      else {
        wczytaj();
        void ruch(true);
      }
    } else if (widok) {
      void (dotyk ? ruchDotykiem : ruch)(false).then(() => {
        if (!anim.current.on) {
          setWidok(false);
          setQ("");
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otwarta]);
  useEffect(
    () => () => {
      if (anim.current.on) wznowPrzewijanie();
      stanStrony.ustaw({ lupa: false });
    },
    [],
  );

  /* dotyk, otwarte okno: klawiatura tylko skraca je od dołu, góra z polem stoi, a strona pod spodem się nie rusza */
  useEffect(() => {
    const k = okno.current,
      vv = window.visualViewport;
    if (!dotyk || !otwarta || !k) return;
    let y0 = scrollY,
      szer = innerWidth;
    const dopasuj = () => {
      if (vv && vv.scale > 1.01) return;
      if (anim.current.busy) return void wzrost.current?.koniec.then(() => requestAnimationFrame(dopasuj));
      if (!anim.current.on) return;
      const zabrane = vv ? innerHeight - vv.height : 0;
      if (zabrane > 120) klawiatura = zabrane;
      /* obrócony telefon: wszystko od nowa */
      if (innerWidth !== szer) {
        const d = naTelefonie();
        szer = innerWidth;
        y0 = scrollY;
        Object.assign(k.style, { left: `${d.l}px`, top: `${d.t}px`, width: `${d.w}px`, height: `${d.h}px` });
      }
      const miejsce = Math.max(240, (vv?.height ?? innerHeight) - k.offsetTop - 12);
      if (k.offsetHeight > miejsce) k.style.height = `${miejsce}px`;
      /* Safari potrafi zsunąć widok albo stronę do pola, choć jest na ekranie */
      k.style.translate = vv && vv.offsetTop > 1 ? `0 ${vv.offsetTop}px` : "";
      if (Math.abs(scrollY - y0) > 1) scrollTo({ top: y0, behavior: "instant" });
    };
    const trzymaj = (e: TouchEvent) => {
      const l = wy.current;
      if (e.touches.length > 1 || !e.cancelable) return;
      if (l?.contains(e.target as Node) && l.scrollHeight > l.clientHeight + 1) return;
      e.preventDefault();
    };
    const stop = new AbortController(),
      o = { signal: stop.signal };
    vv?.addEventListener("resize", dopasuj, o);
    vv?.addEventListener("scroll", dopasuj, o);
    addEventListener("resize", dopasuj, o);
    document.addEventListener("touchmove", trzymaj, { passive: false, ...o });
    return () => stop.abort();
  }, [dotyk, otwarta, naTelefonie]);

  /* czat, podgląd, wejście albo zmiana strony zamykają lupę */
  useEffect(() => {
    if ((czatOtwarty || schowane) && anim.current.on) zamknij(true);
  }, [czatOtwarty, schowane, zamknij]);
  useEffect(() => {
    if (anim.current.on) zamknij(true);
  }, [pathname, zamknij]);
  useEffect(() => {
    if (podglad || !fokusPoPodgladzie.current) return;
    fokusPoPodgladzie.current = false;
    /* podgląd oddaje fokus na pole lupy, które jest już schowane; jego przycisk zamknięcia gaśnie chwilę później */
    const a = document.activeElement;
    const pisze = a instanceof HTMLElement && a.matches("input, textarea, [contenteditable]") && !E.current?.contains(a);
    if (!pisze) oddajFokus(ot.current, zKlawiatury.current);
  }, [podglad]);
  useEffect(
    () =>
      szyna.on("dane:zmiana", ({ kolekcja }) => {
        if (kolekcja === "oprawki") {
          pamiecOprawek = null;
          if (anim.current.on) void oprawki().then(setLista);
        } else if (kolekcja === "magazyn") {
          pamiecSoczewek = null;
          if (anim.current.on) void soczewki().then(setListaSoczewek);
        }
      }),
    [],
  );

  /* strona główna już jest: sekcja Soczewki dostaje to, co wybrano w lupie na innej stronie */
  useEffect(() => {
    if (!glowna) soczewkiPotem.current = null;
    if (!glowna || !soczewkiPotem.current) return;
    let proby = 0;
    const t = window.setInterval(() => {
      const d = soczewkiPotem.current;
      if (++proby > 40 || !d) return clearInterval(t);
      if (!document.getElementById("soczewki")) return;
      clearInterval(t);
      soczewkiPotem.current = null;
      szyna.emit("soczewki:pokaz", d);
    }, 150);
    return () => clearInterval(t);
  }, [glowna, pathname]);

  /* skróty: Ctrl+K / Cmd+K, Esc; [data-lupa] w dowolnym miejscu otwiera lupę */
  useEffect(() => {
    const klawisz = (e: KeyboardEvent) => {
      if (e.key === "Escape" && anim.current.on) {
        e.preventDefault();
        zamknij();
      } else if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        otworz();
      }
    };
    const klik = (e: MouseEvent) => {
      const t = (e.target as Element | null)?.closest?.("[data-lupa],[data-otworz-lupe]");
      if (!t || t === ot.current) return;
      e.preventDefault();
      e.stopPropagation();
      otworz();
    };
    addEventListener("keydown", klawisz);
    document.addEventListener("click", klik, true);
    return () => {
      removeEventListener("keydown", klawisz);
      document.removeEventListener("click", klik, true);
    };
  }, [otworz, zamknij]);

  /* ---------- wyniki ---------- */
  const wyniki = useMemo(
    () =>
      q.trim()
        ? szukaj({ q, jezyk, s, w, oprawki: lista, soczewki: listaSoczewek, salony: dane.salony, wolne: dane.wolne, ustawienia: dane.ustawienia, sekcje, czat, galeria }).filter(
            (x) => gotowe || !(x.rodzaj === "sprowadz" || (x.rodzaj === "inne" && x.karta)),
          )
        : [],
    [gotowe, q, jezyk, s, w, lista, listaSoczewek, dane, sekcje, czat, galeria],
  );
  useEffect(() => {
    if (wy.current) wy.current.scrollTop = 0;
  }, [wyniki]);

  const stat = (x: Wynik) => zdarzenie("szukaj", { wartosc: kategoria(x), jezyk });
  const doSekcji = (id: string, etykieta?: string) => {
    if (glowna && document.getElementById(id)) skocz(id, { etykieta });
    else router.push(sciezka(jezyk, `/#${id}`));
  };
  const doSoczewek = (d: Zdarzenia["soczewki:pokaz"]) => {
    zamknij(true);
    if (glowna && document.getElementById("soczewki")) szyna.emit("soczewki:pokaz", { ...d, zrodlo: ot.current });
    else {
      soczewkiPotem.current = d;
      router.push(sciezka(jezyk, "/#soczewki"));
    }
  };
  const wybierz = (x: Wynik) => {
    stat(x);
    switch (x.rodzaj) {
      case "oprawka":
        zamknij(true);
        if (rejestr.galeria && glowna) {
          fokusPoPodgladzie.current = true;
          szyna.emit("galeria:otworz", { id: x.o.id });
        }
        else router.push(sciezka(jezyk, `/oprawki/${x.o.id}`));
        return;
      case "wszystkie":
        zamknij(true);
        szyna.emit("galeria:filtruj", x.filtr);
        return;
      case "soczewka":
        doSoczewek({ produktId: x.so.id });
        return;
      case "firma":
        doSoczewek({ firma: x.firma });
        return;
      case "wszystkieSoczewki":
        doSoczewek({ q: x.q });
        return;
      case "inne":
        doSoczewek({ inne: true, q: x.q });
        return;
      case "sekcja":
        zamknij(true);
        doSekcji(x.id, x.nazwa);
        return;
      case "usluga":
        zamknij(true);
        if (rejestr.wizyta && glowna) szyna.emit("wizyta:pokaz", { usluga: x.usluga, zrodlo: ot.current });
        else doSekcji("wizyta", w.sekcje.wizyta);
        return;
      case "zapytaj":
        zamknij(true);
        szyna.emit("czat:otworz", { pytanie: x.pytanie });
        return;
      default:
        return;
    }
  };
  const akcja = (a: Akcja) => {
    zdarzenie(a.rodzaj === "tel" ? "telefon" : a.rodzaj === "mapa" ? "mapa" : "szukaj", {
      salon: "salon" in a ? a.salon : undefined,
      wartosc: a.rodzaj === "tel" || a.rodzaj === "mapa" ? "lupa" : `akcja:${a.rodzaj}`,
      jezyk,
    });
    if (a.rodzaj === "wizyta") {
      zamknij(true);
      if (rejestr.wizyta && glowna) szyna.emit("wizyta:pokaz", { salon: a.salon, usluga: a.usluga, zrodlo: ot.current });
      else doSekcji("wizyta", w.sekcje.wizyta);
    } else if (a.rodzaj === "sekcja") {
      zamknij(true);
      doSekcji(a.id, a.etykieta);
    } else if (a.rodzaj === "strona") zamknij(true);
  };

  /* klawiatura: strzałki po wynikach i przyciskach odpowiedzi, Enter wybiera pierwszy wynik, Tab zostaje w oknie */
  const naPolu = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    const b = Array.from(wy.current?.querySelectorAll<HTMLElement>(".pw-wynik,.pw-odp .btn") ?? []);
    if (e.key === "Enter" && b[0] && q.trim()) {
      e.preventDefault();
      /* odpowiedź z przyciskami (telefon, mapa): Enter tylko na nie przechodzi, niczego sam nie wybiera */
      if (b[0].matches(".pw-wynik")) b[0].click();
      else b[0].focus();
    } else if (e.key === "ArrowDown" && b[0]) {
      e.preventDefault();
      b[0].focus();
    }
  };
  const naWynikach = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const b = Array.from(wy.current?.querySelectorAll<HTMLElement>(".pw-wynik,.pw-odp .btn") ?? []),
      i = b.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      (b[i + 1] || b[0]).focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      (b[i - 1] || pole.current)?.focus();
    }
  };
  const pulapka = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab" || !sr.current) return;
    const f = Array.from(sr.current.querySelectorAll<HTMLElement>("input,button,a[href]")).filter((x) => x.offsetWidth || x.offsetHeight);
    if (!f.length) return;
    const pierwszy = f[0],
      ostatni = f[f.length - 1];
    if (e.shiftKey && document.activeElement === pierwszy) {
      e.preventDefault();
      ostatni.focus();
    } else if (!e.shiftKey && document.activeElement === ostatni) {
      e.preventDefault();
      pierwszy.focus();
    }
  };

  const kontaktHref = glowna ? "#kontakt" : sciezka(jezyk, "/#kontakt");
  const ileWynikow = wyniki.filter((x) => x.rodzaj !== "zapytaj" && x.rodzaj !== "inne").length;

  return (
    <>
      {/* data-czat: miejsce na kroplę czatu od pierwszej klatki (powloka.css), zanim przeglądarka dojdzie do kropli w HTML */}
      <div ref={dol} className={cn("pw-dol", schowane && "schowane")} data-dolny-pasek data-czat={dane.czatWlaczony || undefined} inert={schowane || undefined}>
        <PrzyciskLink href={kontaktHref} tele={w.sekcje.kontakt} wariant="ciemny">
          {s.dol.kontakt}
        </PrzyciskLink>
        <span ref={miejsce} className="pw-miejsce" aria-hidden="true" />
      </div>
      {/* drugi klik podwójnego kliknięcia w lupę trafia już w mgłę: nie zamyka okna, które dopiero rośnie */}
      <div className={cn("pw-mgla", otwarta && "on")} aria-hidden="true" onClick={(e) => e.detail < 2 && e.timeStamp - otwartaOd.current > 400 && zamknij()} />
      <div ref={E} id="lupa" className={cn("pw-lupa glass", widok && !dotyk && "on", widok && !otwarta && "zamyka", schowane && !otwarta && "schowane")} inert={(schowane && !otwarta) || undefined}>
        <WarstwySzkla />
        <button
          ref={ot}
          type="button"
          className="otworz"
          data-lupa
          aria-label={s.lupa.etykieta}
          aria-expanded={otwarta}
          aria-haspopup="dialog"
          tabIndex={otwarta ? -1 : 0}
          style={{ pointerEvents: otwarta ? "none" : undefined }}
          /* dane lupy ruszają już po najechaniu, żeby pierwsze słowo miało od razu wyniki */
          onPointerEnter={(e) => e.pointerType === "mouse" && void Promise.all([oprawki(), soczewki()])}
          onClick={(e) => otworz(e.detail === 0)}
          onBlur={(e) => e.currentTarget.removeAttribute("data-cicho")}
        >
          <Ikona nazwa="szukaj" />
        </button>
        {!dotyk && srodek()}
      </div>
      {dotyk && (
        <>
          <div ref={tlo} className="pw-rosnie" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <b />
            <b />
            <Ikona nazwa="szukaj" />
          </div>
          <div ref={okno} className={cn("pw-okno glass solid", widok && "on", widok && !otwarta && "zamyka")}>
            <WarstwySzkla bezRefrakcji />
            {srodek()}
          </div>
        </>
      )}
    </>
  );

  function srodek() {
    return (
      <div ref={sr} className="srodek" role="dialog" aria-modal="true" aria-label={s.lupa.okno} onKeyDown={pulapka}>
        <div className="pw-pole">
          <Ikona nazwa="szukaj" />
          <input
            ref={pole}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={naPolu}
            placeholder={s.lupa.etykieta}
            aria-label={s.lupa.etykieta}
            autoComplete="off"
            enterKeyHint="search"
            spellCheck={false}
            maxLength={120}
          />
          <kbd>{s.lupa.skrot}</kbd>
          <button type="button" className="pw-zamknij" aria-label={s.lupa.zamknij} onClick={() => zamknij()}>
            <Ikona nazwa="x" />
          </button>
        </div>
        <div ref={wy} className="pw-wyniki" data-lenis-prevent onKeyDown={naWynikach}>
          <p className="vh" aria-live="polite">
            {q.trim() ? s.lupa.wynikow(ileWynikow) : ""}
          </p>
          {!q.trim() ? (
            <>
              <p className="pw-wstep cicho">{s.lupa.wstep}</p>
              {(["a", "f", "c", "b", "d", "e"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  className="pw-wynik"
                  onClick={() => {
                    setQ(s.lupa.przyklady[k]);
                    pole.current?.focus({ preventScroll: true });
                  }}
                >
                  <span className="pw-ik">
                    <Ikona nazwa="szukaj" />
                  </span>
                  <span>{s.lupa.przyklady[k]}</span>
                </button>
              ))}
            </>
          ) : (
            wyniki.map((x, i) => <Fragment key={`${x.rodzaj}-${i}`}>{wiersz(x)}</Fragment>)
          )}
        </div>
      </div>
    );
  }

  function wiersz(x: Wynik) {
    switch (x.rodzaj) {
      case "odp":
        return (
          <div className="pw-odp">
            {x.tekst.map((t, i) => (
              <p key={i}>{t}</p>
            ))}
            {x.akcje.length > 0 && (
              <div className="pw-odp-akcje">
                {x.akcje.map((a, i) => (
                  <Fragment key={i}>{przyciskAkcji(a)}</Fragment>
                ))}
              </div>
            )}
          </div>
        );
      case "sprowadz":
        return (
          <div className="pw-odp">
            <p>{s.lupa.sprowadzTekst}</p>
            <div className="pw-odp-akcje">
              <PrzyciskLink
                href={glowna ? "#kontakt" : sciezka(jezyk, "/#kontakt")}
                tele={w.sekcje.kontakt}
                wariant="jasny"
                rozmiar="maly"
                data-sprowadz={q.trim()}
                onClick={() => {
                  stat(x);
                  zamknij(true);
                }}
              >
                {s.lupa.sprowadz}
              </PrzyciskLink>
              {!x.oOprawkach && przyciskInne(q.trim(), x)}
            </div>
          </div>
        );
      case "oprawka": {
        const o = x.o,
          ile = o.stan.skoczow + o.stan.wapienica;
        return (
          <button type="button" className="pw-wynik" onClick={() => wybierz(x)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={o.zdjecie} alt="" width={76} height={57} loading="lazy" decoding="async" />
            <span>
              {o.nazwa}
              <small>
                {tekst(o.materialOpis, jezyk)}, {zl(o.cena)}
                {ile === 0 ? <span className="nie">, {s.lupa.sprowadzimy}</span> : ile === 1 ? `, ${s.lupa.ostatnia}` : ""}
              </small>
            </span>
          </button>
        );
      }
      case "wszystkie":
        return (
          <button type="button" className="pw-wynik" onClick={() => wybierz(x)}>
            <span className="pw-ik">
              <Ikona nazwa="oko" />
            </span>
            <span>
              {s.lupa.wszystkie(x.ile)}
              <small>{s.lupa.wszystkieOpis}</small>
            </span>
          </button>
        );
      case "soczewka": {
        const so = x.so,
          k = s.lupa.soczewki;
        return (
          <button type="button" className="pw-wynik" onClick={() => wybierz(x)}>
            <span className="pw-ik pw-socz" style={{ "--b": so.barwa } as CSSProperties} />
            <span>
              {so.nazwa}
              <small>{[k.okresy[so.okres], k.rodzaje[so.konstrukcja], so.cena === null ? "" : k.od(zl(so.cena))].filter(Boolean).join(", ")}</small>
            </span>
          </button>
        );
      }
      case "firma":
        return (
          <button type="button" className="pw-wynik" onClick={() => wybierz(x)}>
            <span className="pw-ik pw-socz" style={{ "--b": x.barwa } as CSSProperties} />
            <span>
              {x.marka}
              <small>{s.lupa.soczewki.ile(x.ile)}</small>
            </span>
          </button>
        );
      case "wszystkieSoczewki":
        return (
          <button type="button" className="pw-wynik" onClick={() => wybierz(x)}>
            <span className="pw-ik">
              <Ikona nazwa="oko" />
            </span>
            <span>
              {s.lupa.soczewki.wszystkie(x.ile)}
              <small>{s.lupa.soczewki.wszystkieOpis}</small>
            </span>
          </button>
        );
      case "inne":
        return x.karta ? (
          <div className="pw-odp">
            <p>{s.lupa.soczewki.inneTekst}</p>
            <div className="pw-odp-akcje">{przyciskInne(x.q, x)}</div>
          </div>
        ) : (
          <button type="button" className="pw-wynik" onClick={() => wybierz(x)}>
            <span className="pw-ik">
              <Ikona nazwa="plus" />
            </span>
            <span>
              {s.lupa.soczewki.inne}
              <small>{s.lupa.soczewki.inneOpis}</small>
            </span>
          </button>
        );
      case "sekcja":
        return (
          <button type="button" className="pw-wynik" onClick={() => wybierz(x)}>
            <span className="pw-ik">
              <Ikona nazwa="strzalka" />
            </span>
            <span>
              {x.nazwa}
              <small>{x.opis}</small>
            </span>
          </button>
        );
      case "usluga":
        return (
          <button type="button" className="pw-wynik" onClick={() => wybierz(x)}>
            <span className="pw-ik">
              <Ikona nazwa="kalendarz" />
            </span>
            <span>
              {x.nazwa}
              <small>{x.opis}</small>
            </span>
          </button>
        );
      case "strona":
        return (
          <Link
            href={sciezka(jezyk, x.sciezka)}
            className="pw-wynik"
            onClick={() => {
              stat(x);
              zamknij(true);
            }}
          >
            <span className="pw-ik">
              <Ikona nazwa={IKONY_STRON[x.sciezka] ?? "link"} />
            </span>
            <span>
              {x.nazwa}
              <small>{x.opis}</small>
            </span>
          </Link>
        );
      case "zapytaj":
        return (
          <button type="button" className="pw-wynik pw-zapytaj" onClick={() => wybierz(x)}>
            <span className="pw-ik">
              <Ikona nazwa="asystent" />
            </span>
            <span>
              {s.lupa.zapytaj}
              <small>{s.lupa.zapytajOpis}</small>
            </span>
          </button>
        );
    }
  }

  function przyciskInne(pytanie: string, x: Wynik) {
    return (
      <Przycisk
        wariant="jasny"
        rozmiar="maly"
        onClick={() => {
          stat(x);
          doSoczewek({ inne: true, q: pytanie });
        }}
      >
        {s.lupa.soczewki.inne}
      </Przycisk>
    );
  }

  function przyciskAkcji(a: Akcja) {
    if (a.rodzaj === "tel")
      return (
        <PrzyciskLink href={hrefTelefonu(a.numer)} wariant="jasny" rozmiar="maly" ikonaPrzed={<Ikona nazwa="telefon" />} onClick={() => akcja(a)}>
          {a.etykieta}
        </PrzyciskLink>
      );
    if (a.rodzaj === "mapa")
      return (
        <PrzyciskLink href={a.href} wariant="jasny" rozmiar="maly" target="_blank" rel="noopener noreferrer" ikonaPrzed={<Ikona nazwa="pinezka" />} onClick={() => akcja(a)}>
          {a.etykieta}
        </PrzyciskLink>
      );
    if (a.rodzaj === "strona")
      return (
        <PrzyciskLink href={sciezka(jezyk, a.sciezka)} wariant="jasny" rozmiar="maly" onClick={() => akcja(a)}>
          {a.etykieta}
        </PrzyciskLink>
      );
    return (
      <button
        type="button"
        className="btn glass solid s"
        onClick={() => akcja(a)}
      >
        <WarstwySzkla />
        {a.rodzaj === "wizyta" && <Ikona nazwa="kalendarz" />}
        {a.etykieta}
      </button>
    );
  }
}
