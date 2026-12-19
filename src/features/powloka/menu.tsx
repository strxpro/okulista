"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { WarstwySzkla } from "@/components/ui/szklo";
import { useKropla } from "@/components/ui/zakladki";
import { JEZYKI, NAZWY_JEZYKOW, sciezka, sciezkaBezJezyka, type Jezyk } from "@/i18n/jezyki";
import { useJezyk, useSlowa } from "@/i18n/klient";
import { przejdzNaJezyk } from "./skok-jezyka";
import { slowaPowloki } from "@/i18n/powloka";
import { slowaWspolne } from "@/i18n/wspolne";
import { zdarzenie } from "@/lib/api";
import { stanStrony, useMagazyn } from "@/lib/szyna";
import { cn } from "@/lib/utils";
import { LogoOD } from "./logo";
import { SEKCJE_MENU, type IdSekcjiMenu } from "./stale";
import { PrzelacznikTekstu } from "./tekst-przelacznik";

/*
 * Górne menu (nav#menu z rozpiski): pływające szklane zakładki, kropla jedzie pod aktywną sekcją (śledzi przewijanie)
 * i za kursorem. Logo OD to pierwsza zakładka (początek strony). Na wąskim ekranie przycisk z nazwą bieżącej sekcji
 * rozwija listę. Przełącznik języka w prawym górnym rogu zmienia adres (/, /en, /it) i zostaje w tej samej sekcji.
 * W tej samej pigułce, przed językami, stoi przełącznik aA (większy tekst). Na telefonie języki i aA są na dole
 * rozwijanej listy: w górnym rzędzie nie ma miejsca na trzecią rzecz obok nazwy sekcji, a dolny pasek jest zajęty.
 * Pasek ma data-menu-pasek: teleport ląduje sekcję tuż pod nim.
 */
type IdSekcji = IdSekcjiMenu | "start";

/** Sekcja, której górna krawędź minęła 45% wysokości ekranu (jak gdzie() w rozpisce). */
function biezaca(): IdSekcji | null {
  let n: IdSekcji | null = null;
  for (const el of document.querySelectorAll<HTMLElement>("[data-sekcja][id]")) {
    if (el.getBoundingClientRect().top < innerHeight * 0.45) n = el.id as IdSekcji;
  }
  return n;
}

export function Menu() {
  const jezyk = useJezyk();
  const s = useSlowa(slowaPowloki);
  const w = useSlowa(slowaWspolne);
  const pathname = usePathname();
  const bez = sciezkaBezJezyka(pathname);
  const glowna = bez === "/";
  const wejscie = useMagazyn(stanStrony, (x) => x.wejscie);
  const [aktywnaNaGlownej, setAktywna] = useState<IdSekcji | null>(null);
  /* lista otwarta na danej ścieżce: zmiana strony sama ją zamyka */
  const [otwarteNa, setOtwarteNa] = useState<string | null>(null);
  const otwarte = otwarteNa === pathname;
  const setOtwarte = useCallback((o: boolean | ((x: boolean) => boolean)) => setOtwarteNa((p) => ((typeof o === "function" ? o(p === pathname) : o) ? pathname : null)), [pathname]);
  const [saNaGlownej, setSa] = useState<Set<string> | null>(null);
  const aktywna = glowna ? aktywnaNaGlownej : null;
  const sa = glowna ? saNaGlownej : null;
  const tabs = useRef<HTMLDivElement>(null);
  const blob = useRef<HTMLElement>(null);
  const nav = useRef<HTMLElement>(null);
  const { idz } = useKropla(tabs, blob);
  const nad = useRef<HTMLElement | null>(null);
  const widziane = useRef(new Set<string>());

  /* sekcje, które naprawdę są na stronie (np. Nowości znikają, gdy nie ma nowości) */
  useEffect(() => {
    if (!glowna) return;
    const zbierz = () => setSa(new Set(Array.from(document.querySelectorAll<HTMLElement>("[data-sekcja][id]")).map((e) => e.id)));
    const raf = requestAnimationFrame(zbierz);
    const t = window.setTimeout(zbierz, 1200);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, [glowna, pathname]);

  /* śledzenie przewijania: aktywna sekcja + statystyka "sekcja" (pierwsze wejście w sekcję na tej stronie) */
  useEffect(() => {
    widziane.current = new Set();
    if (!glowna) return;
    let raf = 0;
    const licz = () => {
      raf = 0;
      const n = biezaca();
      setAktywna(n);
      if (n && n !== "start" && !widziane.current.has(n)) {
        widziane.current.add(n);
        zdarzenie("sekcja", { sekcja: n, jezyk });
      }
    };
    const plan = () => {
      if (!raf) raf = requestAnimationFrame(licz);
    };
    plan();
    addEventListener("scroll", plan, { passive: true });
    addEventListener("resize", plan);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("scroll", plan);
      removeEventListener("resize", plan);
    };
  }, [glowna, pathname, jezyk]);

  /* kropla: pod aktywną zakładką, chyba że kursor jest nad inną */
  const doAktywnej = useCallback(
    (cicho = false) => {
      const el = tabs.current;
      if (!el) return;
      const t = aktywna ? el.querySelector<HTMLElement>(`[data-id="${aktywna}"]`) : null;
      idz(t && t.offsetWidth ? t : null, cicho);
    },
    [aktywna, idz],
  );
  const pierwszy = useRef(true);
  useEffect(() => {
    if (nad.current) return;
    doAktywnej(pierwszy.current);
    pierwszy.current = false;
  }, [doAktywnej, sa]);

  /* otwarta lista na wąskim ekranie: Esc i klik obok zamykają */
  useEffect(() => {
    stanStrony.ustaw({ menu: otwarte });
    if (!otwarte) return;
    const klawisz = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOtwarte(false);
        nav.current?.querySelector<HTMLElement>(".gdzie")?.focus();
      }
    };
    const klik = (e: PointerEvent) => {
      if (!nav.current?.contains(e.target as Node)) setOtwarte(false);
    };
    addEventListener("keydown", klawisz);
    document.addEventListener("pointerdown", klik);
    return () => {
      removeEventListener("keydown", klawisz);
      document.removeEventListener("pointerdown", klik);
    };
  }, [otwarte, setOtwarte]);
  useEffect(() => () => stanStrony.ustaw({ menu: false }), []);

  const nazwy = w.sekcje as Record<string, string>;
  const linki = SEKCJE_MENU.filter((id) => !sa || sa.has(id));
  const href = (id: string) => (glowna ? `#${id}` : sciezka(jezyk, `/#${id}`));
  const naKlik = () => setOtwarte(false);
  const nadLink = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType !== "mouse") return;
    nad.current = e.currentTarget;
    idz(e.currentTarget);
  };
  const zLinku = () => {
    nad.current = null;
    doAktywnej();
  };
  const lnk = (id: string, className: string, children: ReactNode, etykieta?: string) => {
    const wspolne = {
      className,
      "data-id": id,
      "aria-current": aktywna === id ? ("true" as const) : undefined,
      "aria-label": etykieta,
      onClick: naKlik,
      onPointerEnter: nadLink,
      onPointerLeave: zLinku,
    };
    return glowna ? (
      <a key={id} href={href(id)} data-tele={id === "start" ? undefined : nazwy[id]} {...wspolne}>
        {children}
      </a>
    ) : (
      <Link key={id} href={href(id)} {...wspolne}>
        {children}
      </Link>
    );
  };

  /* newsletter jest na stronie, ale nie ma własnej zakładki: jego nazwa stoi w słowach powłoki */
  const gdzie = aktywna && aktywna !== "start" ? (nazwy[aktywna] ?? s.newsletter) : s.menu;

  return (
    <>
      <nav ref={nav} className={cn("pw-menu", wejscie && "schowane")} aria-label={s.nav} inert={wejscie || undefined}>
        <div ref={tabs} className={cn("tabs glass", otwarte && "open")} data-menu-pasek>
          <WarstwySzkla gladkosc={0} />
          {lnk("start", "pw-logo", <LogoOD />, s.logo)}
          <button type="button" className="gdzie" aria-expanded={otwarte} onClick={() => setOtwarte((o) => !o)}>
            <span>
              <span className="vh">{s.menu}: </span>
              {gdzie}
            </span>
            <svg className="ikona" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
          {linki.map((id) => lnk(id, "pw-link", nazwy[id]))}
          <div className="pw-jezyk-m" role="group" aria-label={s.jezyk}>
            <Jezyki />
          </div>
          <i ref={blob} className="blob" aria-hidden="true" />
        </div>
      </nav>
      <PrzelacznikJezyka schowany={wejscie} />
    </>
  );
}

/** Linki języków (pełne adresy, więc działają też bez JS); klik zmienia język bez przeładowania i zostaje w sekcji. */
function Jezyki({ naNad, naOdejscie }: { naNad?: (el: HTMLElement) => void; naOdejscie?: () => void }) {
  const jezyk = useJezyk();
  const pathname = usePathname();
  const bez = sciezkaBezJezyka(pathname);
  const klik = (e: ReactMouseEvent<HTMLAnchorElement>, j: Jezyk) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (j === jezyk) return;
    zdarzenie("jezyk", { jezyk: j, wartosc: `${jezyk}>${j}` });
    przejdzNaJezyk(j, bez);
  };
  return (
    <>
      {JEZYKI.map((j) => (
        <a
          key={j}
          href={sciezka(j, bez)}
          hrefLang={j}
          lang={j}
          data-j={j}
          aria-current={j === jezyk ? "true" : undefined}
          aria-label={NAZWY_JEZYKOW[j]}
          onClick={(e) => klik(e, j)}
          onPointerEnter={(e) => e.pointerType === "mouse" && naNad?.(e.currentTarget)}
          onPointerLeave={() => naOdejscie?.()}
        >
          {j.toUpperCase()}
        </a>
      ))}
    </>
  );
}

function PrzelacznikJezyka({ schowany }: { schowany: boolean }) {
  const s = useSlowa(slowaPowloki);
  const jezyk = useJezyk();
  const tabs = useRef<HTMLDivElement>(null);
  const blob = useRef<HTMLElement>(null);
  const { idz } = useKropla(tabs, blob);
  const pierwszy = useRef(true);
  const naAktywny = useCallback(
    (cicho = false) => idz(tabs.current?.querySelector<HTMLElement>(`[data-j="${jezyk}"]`) ?? null, cicho),
    [idz, jezyk],
  );
  useEffect(() => {
    naAktywny(pierwszy.current);
    pierwszy.current = false;
  }, [naAktywny]);
  return (
    <div className={cn("pw-jezyk", schowany && "schowane")} inert={schowany || undefined}>
      <div ref={tabs} className="tabs glass" role="group" aria-label={s.ustawienia}>
        <WarstwySzkla gladkosc={0} />
        <PrzelacznikTekstu />
        <span className="pw-kreska" aria-hidden="true" />
        <Jezyki naNad={(el) => idz(el)} naOdejscie={() => naAktywny()} />
        <i ref={blob} className="blob" aria-hidden="true" />
      </div>
    </div>
  );
}
