"use client";

import { createContext, useContext } from "react";
import { api, BladZapytania } from "@/lib/api";
import { stworzMagazyn, szyna, useMagazyn, type Magazyn } from "@/lib/szyna";
import { POZIOM, type Dostep, type Kolekcja, type Obszar, type SalonId } from "@/lib/typy-wspolne";
import { NAZWA_SALONU, dzienTxt, wPolsce } from "./wspolne";
import { podswietl as blysk } from "./ruch";
import { ZAKLADKI, type OdpowiedzZmiany, type StanPanelu, type Zakladka } from "./typy";

/*
 * Sterownik panelu: jeden magazyn stanu (dane z serwera + stan widoku + otwarta szuflada) i wszystkie akcje.
 * Komponenty czytają przez useP(s => ...), zmieniają tylko przez sterownik, więc asystent AI (narzędzia) i przyciski
 * idą tą samą drogą. Każda zmiana na serwerze wraca jako cały nowy StanPanelu plus wpis historii do "Cofnij".
 */
export type Ui = {
  zak: Zakladka;
  q: string;
  /** wizyty: wybrany dzień i salon */
  dz: string | null;
  sal: "oba" | SalonId;
  /** magazyn: salon, filtr */
  msal: SalonId;
  mf: "wszystkie" | "malo" | "brak";
  /** zamówienia: filtr */
  zf: "czekaja" | "klienci" | "dostawcy" | "zapytania";
  /** klienci: filtr */
  kf: "wszyscy" | "miesiac" | "zgody" | "import";
  zakres: "7d" | "30d" | "90d";
  /** wizyta z otwartym wyborem terminu i dzień w tym wyborze */
  przesun: string | null;
  przD: string | null;
  ciagnie: boolean;
};

export type Ark =
  | { typ: "klient"; id: string | null }
  | { typ: "prac"; id: string | null }
  | { typ: "import" }
  | { typ: "wizyta"; id: string }
  | { typ: "nowa-wizyta"; salon: SalonId; data: string; godzina: string }
  | { typ: "rezerwacja"; id: string }
  | { typ: "zapytanie"; id: string }
  | { typ: "historia" };

export type StanSterownika = {
  stan: StanPanelu;
  ui: Ui;
  ark: Ark | null;
  /** szuflada właśnie się chowa (animacja wyjścia) */
  arkZamyka: boolean;
  /** rośnie przy zmianie zakładki: widok wchodzi z animacją zamiast FLIP */
  nowy: number;
};

/* ---------- tosty (osobny magazyn: wołane z każdego miejsca, także z narzędzi asystenta) ---------- */
export type Tost = { id: number; tekst: string; akcja?: string; na?: () => void; blad?: boolean; czas: number };
export const tosty = stworzMagazyn({ lista: [] as Tost[] });
let tostN = 0;
export function tost(tekst: string, o: { akcja?: string; na?: () => void; blad?: boolean; czas?: number } = {}) {
  const t: Tost = { id: ++tostN, tekst, akcja: o.na ? o.akcja || "Cofnij" : undefined, na: o.na, blad: o.blad, czas: o.czas || (o.na ? 6500 : 4200) };
  tosty.ustaw((s) => ({ lista: [...s.lista, t].slice(-3) }));
  return t.id;
}
export const zdejmijTost = (id: number) => tosty.ustaw((s) => ({ lista: s.lista.filter((x) => x.id !== id) }));

/* ---------- sterownik ---------- */
export type Elementy = {
  korzen: HTMLElement | null;
  glowna: HTMLElement | null;
  widok: HTMLElement | null;
  nav: HTMLElement | null;
  szuk: HTMLInputElement | null;
};

type OpcjeWysylki = {
  metoda?: "POST" | "PATCH" | "DELETE";
  dane?: unknown;
  /** treść tostu (domyślnie opis wpisu historii); false = bez tostu */
  tost?: string | false;
  /** która kolekcja się zmieniła (strona w innych kartach się odświeży) */
  kolekcja?: Kolekcja;
  /** błąd idzie do wołającego (formularze pokazują go przy polu) */
  rzuc?: boolean;
};

export type Sterownik = ReturnType<typeof stworzSterownik>;

export function stworzSterownik(poczatek: StanPanelu, zakladka: Zakladka) {
  const m: Magazyn<StanSterownika> = stworzMagazyn<StanSterownika>({
    stan: poczatek,
    ui: {
      zak: zakladka,
      q: "",
      dz: null,
      sal: "oba",
      msal: poczatek.ja.salony[0] ?? "skoczow",
      mf: "wszystkie",
      zf: "czekaja",
      kf: "wszyscy",
      zakres: "7d",
      przesun: null,
      przD: null,
      ciagnie: false,
    },
    ark: null,
    arkZamyka: false,
    nowy: 0,
  });
  const el: Elementy = { korzen: null, glowna: null, widok: null, nav: null, szuk: null };
  /** komponenty podpinają swoje elementy DOM (kropla, FLIP, podświetlenie, kursor-duch) */
  const ustawEl = <K extends keyof Elementy>(k: K, v: Elementy[K]) => {
    el[k] = v;
  };
  const get = () => m.pobierz();

  /* co już widzieliśmy: nowe rezerwacje ze strony dostają tost "Pokaż" */
  const znane = new Set<string>();
  const zapamietaj = (s: StanPanelu) => {
    s.wizyty?.forEach((w) => znane.add("w" + w.id));
    s.rezerwacje?.forEach((r) => znane.add("r" + r.id));
    s.zapytania?.forEach((z) => znane.add("q" + z.id));
    s.hurt?.forEach((h) => znane.add("h" + h.id));
  };
  zapamietaj(poczatek);
  const czeka: (() => void)[] = [];
  const pokazNowe = () => {
    while (czeka.length && !document.hidden) czeka.shift()!();
  };
  const wykryjNowe = (s: StanPanelu) => {
    for (const w of s.wizyty ?? [])
      if (!znane.has("w" + w.id) && (w.zrodlo === "strona" || w.zrodlo === "czat") && w.status !== "odwolana")
        czeka.push(() =>
          tost(`Nowa rezerwacja: ${w.godzina}, ${dzienTxt(w.data, dzis()).toLowerCase()}, ${NAZWA_SALONU[w.salon]}`, {
            akcja: "Pokaż",
            na: () => {
              ustawUi({ sal: "oba" });
              idz("wizyty", { dz: w.data, odswiez: true });
              podswietl(`[data-k="w${w.id}"]`);
            },
          }),
        );
    for (const r of s.rezerwacje ?? [])
      if (!znane.has("r" + r.id) && r.zrodlo !== "panel")
        czeka.push(() =>
          tost(`Nowe zamówienie ze strony: ${r.pozycje.map((p) => p.nazwa).join(", ")}`, {
            akcja: "Pokaż",
            na: () => {
              idz("zamowienia", { ui: { zf: "klienci" }, odswiez: true });
              podswietl(`[data-k="r-${r.id}"]`);
            },
          }),
        );
    for (const z of s.zapytania ?? [])
      if (!znane.has("q" + z.id))
        czeka.push(() =>
          tost(`Nowe pytanie ze strony: ${z.imie.split(" ")[0]}`, {
            akcja: "Pokaż",
            na: () => {
              idz("zamowienia", { ui: { zf: "zapytania" }, odswiez: true });
              podswietl(`[data-k="q-${z.id}"]`);
            },
          }),
        );
    for (const h of s.hurt ?? [])
      if (!znane.has("h" + h.id) && h.powod === "automat")
        czeka.push(() =>
          tost(`Automat ułożył zamówienie: ${h.pozycje.map((p) => `${p.ilosc} × ${p.nazwa}`).join(", ")}`, {
            akcja: "Pokaż",
            na: () => {
              idz("zamowienia", { ui: { zf: "dostawcy" }, odswiez: true });
              podswietl(`[data-k="h-${h.id}"]`);
            },
          }),
        );
    zapamietaj(s);
    pokazNowe();
  };

  /** nowy stan z serwera; wlasny = odpowiedź na naszą zmianę (bez tostów o nowościach) */
  const przyjmij = (s: StanPanelu, wlasny: boolean) => {
    const teraz = get();
    if (!wlasny && s.t < teraz.stan.t) return;
    if (wlasny) zapamietaj(s);
    else wykryjNowe(s);
    m.ustaw({ stan: s });
  };

  const moze = (o: Obszar, d: Dostep = "widzi") => (get().stan.ja.prawa[o] ?? 0) >= POZIOM[d];
  const dostepne = (): Zakladka[] => {
    const s = get().stan;
    return ZAKLADKI.filter((z) => {
      if (z === "pulpit" || z === "ustawienia") return true;
      if (z === "wizyty") return !!s.wizyty;
      if (z === "magazyn") return !!s.oprawki;
      if (z === "zamowienia") return !!s.rezerwacje;
      if (z === "klienci") return !!s.klienci;
      if (z === "newsletter") return !!s.newsletter;
      if (z === "pracownicy") return !!s.pracownicy;
      return moze("statystyki");
    });
  };
  const ustawUi = (z: Partial<Ui>) => m.ustaw((s) => ({ ui: { ...s.ui, ...z } }));
  const dzis = () => wPolsce(Date.now()).data;

  function idz(z: Zakladka, o: { dz?: string; ui?: Partial<Ui>; odswiez?: boolean } = {}) {
    if (!dostepne().includes(z)) return false;
    const s = get(),
      inna = z !== s.ui.zak || !!s.ui.q.trim();
    m.ustaw({
      ui: { ...s.ui, ...o.ui, zak: z, q: "", przesun: null, przD: null, ...(o.dz ? { dz: o.dz } : {}) },
      nowy: inna ? s.nowy + 1 : s.nowy,
    });
    if (inna && el.glowna) el.glowna.scrollTop = 0;
    return true;
  }

  function szukaj(q: string) {
    const s = get(),
      by = !!s.ui.q.trim(),
      jest = !!q.trim();
    m.ustaw({ ui: { ...s.ui, q, przesun: null }, nowy: by !== jest ? s.nowy + 1 : s.nowy });
    if (by !== jest && el.glowna) el.glowna.scrollTop = 0;
  }

  function podswietl(sel: string | Element | null) {
    const zrob = () => {
      if (!el.glowna || !el.korzen || !el.widok) return;
      const e = typeof sel === "string" ? el.widok.querySelector(sel) : sel;
      blysk(el.glowna, el.korzen, e);
    };
    requestAnimationFrame(() => requestAnimationFrame(zrob));
  }

  async function cofnij(id: string) {
    try {
      const r = await api<OdpowiedzZmiany>(`/api/panel/historia/${encodeURIComponent(id)}/cofnij`, { metoda: "POST", dane: {} });
      przyjmij(r.stan, true);
      szyna.emit("dane:zmiana", { kolekcja: "historia" });
      tost("Cofnięte. Jest jak przedtem.");
    } catch (e) {
      tost(e instanceof BladZapytania ? e.blad : "Nie udało się cofnąć.", { blad: true });
    }
  }

  async function wyslij<T extends object = object>(adres: string, o: OpcjeWysylki = {}): Promise<(OdpowiedzZmiany & T) | null> {
    try {
      const r = await api<OdpowiedzZmiany & T>(adres, { metoda: o.metoda ?? "POST", dane: o.dane ?? {} });
      if (r.stan) przyjmij(r.stan, true);
      if (o.kolekcja) szyna.emit("dane:zmiana", { kolekcja: o.kolekcja });
      const wpis = r.wpis;
      if (o.tost !== false && (wpis || o.tost)) tost(o.tost || wpis!.opis, wpis ? { akcja: "Cofnij", na: () => void cofnij(wpis.id) } : {});
      return r;
    } catch (e) {
      if (o.rzuc) throw e;
      tost(e instanceof BladZapytania ? e.blad : "Coś poszło nie tak. Spróbuj jeszcze raz.", { blad: true });
      return null;
    }
  }

  let pobiera = false;
  async function odswiez() {
    if (pobiera) return;
    pobiera = true;
    try {
      przyjmij(await api<StanPanelu>("/api/panel/stan"), false);
    } catch {
      /* sieć: spróbujemy przy następnym razie */
    } finally {
      pobiera = false;
    }
  }

  let powrot: HTMLElement | null = null;
  function otworz(a: Ark) {
    if (!get().ark && typeof document !== "undefined") powrot = document.activeElement as HTMLElement | null;
    m.ustaw({ ark: a, arkZamyka: false });
  }
  /** po zamknięciu szuflady fokus wraca tam, skąd ją otwarto */
  function wrocFokus() {
    const p = powrot;
    powrot = null;
    requestAnimationFrame(() => {
      if (p && p.isConnected && el.korzen?.contains(p) && !p.closest("[inert]")) p.focus({ preventScroll: true });
      else el.widok?.focus({ preventScroll: true });
    });
  }
  function zamknij() {
    if (get().ark) m.ustaw({ arkZamyka: true });
  }

  async function motyw(ciemny: boolean) {
    const s = get();
    const st = { ...s.stan, ustawienia: { ...s.stan.ustawienia, motywPanelu: ciemny ? ("ciemny" as const) : ("jasny" as const) } };
    m.ustaw({ stan: st });
    await wyslij("/api/panel/ustawienia", { metoda: "PATCH", dane: { motywPanelu: ciemny ? "ciemny" : "jasny" }, tost: false });
  }

  return { m, el, ustawEl, get, moze, dostepne, ustawUi, idz, szukaj, podswietl, cofnij, wyslij, odswiez, przyjmij, otworz, zamknij, wrocFokus, motyw, pokazNowe, dzis };
}

export const KontekstPanelu = createContext<Sterownik | null>(null);
export function useSterownik(): Sterownik {
  const s = useContext(KontekstPanelu);
  if (!s) throw new Error("useSterownik poza panelem");
  return s;
}
/** const wizyty = useP((s) => s.stan.wizyty) */
export function useP<W>(wybierz: (s: StanSterownika) => W): W {
  return useMagazyn(useSterownik().m, wybierz);
}
