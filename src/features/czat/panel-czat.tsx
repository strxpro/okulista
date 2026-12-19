"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { stworzMagazyn, useMagazyn, zarejestruj, type NarzedzieAsystenta } from "@/lib/szyna";
import { t } from "@/i18n/slownik";
import { slowaCzatu } from "@/i18n/czat";
import { Rozmowa } from "./rozmowa";
import type { Narzedzie, Teksty, UchwytRozmowy } from "./silnik";
import { kontekstPanelu, narzedziaPanelu } from "./narzedzia-panelu";
import "./czat.css";

/*
 * Asystent AI w panelu (tryb "panel", tylko po polsku). Panel woła:
 *   const odmontuj = rejestr.czat?.zamontujWPanelu(kontener, { narzedzia, kontekst })
 * (albo import { zamontujWPanelu } from "@/features/czat"). Kropla i okno mieszkają w prawym dolnym rogu kontenera;
 * gdy kontener jest wyższy niż ekran albo sam się przewija, stoją przy ekranie (position: fixed).
 * Bez wywołania asystent montuje się sam na całym panelu (po zalogowaniu), z ogólnymi narzędziami
 * kliknij / wpisz / czytaj_ekran. Ekran może go wyłączyć atrybutem data-bez-asystenta.
 */
export type OpcjeMontazu = { narzedzia?: Record<string, NarzedzieAsystenta>; kontekst?: () => string };
type Montaz = { el: HTMLElement; o: OpcjeMontazu; nr: number; sam: boolean };

const montaz = stworzMagazyn<{ m: Montaz | null }>({ m: null });
let nrMontazu = 0;

/** Montuje asystenta w elemencie panelu. Zwraca odmontowanie. */
export function zamontujWPanelu(el: HTMLElement, o: OpcjeMontazu = {}, sam = false): () => void {
  const m: Montaz = { el, o, nr: ++nrMontazu, sam };
  montaz.ustaw({ m });
  return () => {
    if (montaz.pobierz().m === m) montaz.ustaw({ m: null });
  };
}

const s = t(slowaCzatu, "pl");
const TEKSTY: Teksty = {
  ...s,
  tytul: "Asystent panelu",
  podtytul: "Sztuczna inteligencja, nie człowiek",
  powitanie:
    "Cześć, jestem asystentem AI panelu, nie człowiekiem. Mogę zrobić zadanie za Ciebie albo pokazać krok po kroku, jak je zrobić. Nie wpisuj tu danych o zdrowiu klientów.",
  podpowiedzi: ["Co mamy dziś w wizytach?", "Czego brakuje w magazynie?", "Pokaż mi jak dodać klienta"],
  mysli: ["Sprawdzam dane w panelu…", "Szukam tego, o co prosisz…", "Układam odpowiedź…"],
  placeholder: "Napisz, co zrobić",
  otworz: "Zapytaj asystenta AI panelu",
  uwaga: "AI może się mylić. Ważne zmiany sprawdź na ekranie.",
  krok: (n: number, opis: string) => `Krok ${n}: ${opis}`,
};

/* kontener mieści się w oknie i sam się nie przewija: asystent w jego rogu; inaczej przy ekranie */
function wKontenerze(el: HTMLElement): boolean {
  if (el === document.body || el === document.documentElement) return false;
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const przewija = /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 2;
  return !przewija && r.height <= innerHeight + 2 && r.width <= innerWidth + 2 && r.height > 260 && r.width > 300;
}

/* asystent w rogu kontenera potrzebuje kontenera z position innym niż static; zwraca przywrócenie */
function pozycjonuj(el: HTMLElement): () => void {
  if (el === document.body || getComputedStyle(el).position !== "static") return () => {};
  const bylo = el.style.position;
  el.style.position = "relative";
  return () => {
    el.style.position = bylo;
  };
}

export function CzatPanelu() {
  const m = useMagazyn(montaz, (x) => x.m);
  const sciezka = usePathname();
  const [klucz, setKlucz] = useState<boolean | null>(null);
  const [ciemny, setCiemny] = useState(false);
  const [absolutnie, setAbsolutnie] = useState(false);
  const uchwyt = useRef<UchwytRozmowy | null>(null);

  /* rejestr.czat przed efektami ekranów panelu (useLayoutEffect, a CzatPanelu stoi w layoucie przed treścią) */
  useLayoutEffect(
    () =>
      zarejestruj("czat", {
        otworz: (pytanie?: string) => void uchwyt.current?.otworz(pytanie),
        zamknij: () => void uchwyt.current?.zamknij(),
        zamontujWPanelu: (el, o) => zamontujWPanelu(el, o ?? {}),
      }),
    [],
  );

  /* zalogowany pracownik i klucz Groq na serwerze (po każdej zmianie strony panelu, np. po zalogowaniu) */
  useEffect(() => {
    const ac = new AbortController();
    fetch("/api/czat/stan", { cache: "no-store", signal: ac.signal })
      .then((r) => (r.ok ? (r.json() as Promise<{ panel?: boolean }>) : {}))
      .then((d: { panel?: boolean }) => setKlucz(!!d.panel))
      .catch(() => {
        if (!ac.signal.aborted) setKlucz(false);
      });
    return () => ac.abort();
  }, [sciezka]);

  /* sam montaż, gdy ekran panelu nie zamontował asystenta */
  useEffect(() => {
    if (!klucz || m) return;
    const t = window.setTimeout(() => {
      if (montaz.pobierz().m || document.querySelector("[data-bez-asystenta]") || /\/logowanie/.test(location.pathname)) return;
      zamontujWPanelu(document.querySelector<HTMLElement>(".pn") ?? document.body, {}, true);
    }, 1200);
    return () => window.clearTimeout(t);
  }, [klucz, m, sciezka]);
  useEffect(() => {
    const st = montaz.pobierz().m;
    if (st?.sam && /\/logowanie/.test(sciezka ?? "")) montaz.ustaw({ m: null });
  }, [sciezka]);

  /* motyw panelu: klasa "ciemny" na <html> */
  useEffect(() => {
    const h = document.documentElement;
    const f = () => setCiemny(h.classList.contains("ciemny"));
    f();
    const mo = new MutationObserver(f);
    mo.observe(h, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);

  /* w rogu kontenera czy przy ekranie; kontener musi być pozycjonowany */
  useLayoutEffect(() => {
    if (!m) return;
    const licz = () => setAbsolutnie(wKontenerze(m.el));
    licz();
    const przywroc = pozycjonuj(m.el);
    addEventListener("resize", licz);
    return () => {
      removeEventListener("resize", licz);
      przywroc();
    };
  }, [m]);

  const narzedzia = useCallback(
    (): Record<string, Narzedzie> => {
      const el = m?.el ?? null;
      const kont = () => (el && el.isConnected && el !== document.body ? el : null);
      return { ...narzedziaPanelu(kont), ...(m?.o.narzedzia ?? {}) };
    },
    [m],
  );
  const kontekst = useCallback(() => {
    const el = m?.el && m.el !== document.body ? m.el : null;
    const wlasny = m?.o.kontekst?.() ?? "";
    return [wlasny, kontekstPanelu(el)].filter(Boolean).join("\n");
  }, [m]);
  const naUchwyt = useCallback((u: UchwytRozmowy | null) => {
    uchwyt.current = u;
  }, []);
  const slowa = useMemo(() => s, []);

  if (!m || !klucz || !m.el.isConnected) return null;
  return createPortal(
    <Rozmowa
      key={`${m.nr}-${absolutnie ? "a" : "f"}`}
      tryb="panel"
      jezyk="pl"
      teksty={TEKSTY}
      slowa={slowa}
      katalog={null}
      narzedzia={narzedzia}
      kontekst={kontekst}
      kontener={absolutnie ? m.el : null}
      ciemny={ciemny}
      onUchwyt={naUchwyt}
    />,
    absolutnie ? m.el : document.body,
  );
}
