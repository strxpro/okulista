"use client";

import { useSyncExternalStore } from "react";
import type { Kolekcja, SalonId, UslugaId } from "@/lib/typy-wspolne";

/*
 * Szyna zdarzeń i wspólny stan strony. Funkcje (galeria, wizyta, kontakt, czat, powłoka, panel) NIE importują się
 * nawzajem: rozmawiają przez szynę (zdarzenia) albo przez rejestr (funkcje, które ktoś wystawił).
 *
 *   szyna.emit("galeria:otworz", { id: "kocie", kolor: "szylkret" })
 *   const odpisz = szyna.on("galeria:otworz", ({ id }) => ...)   // w useEffect, zwróć odpisz
 *
 * "dane:zmiana" leci też do innych kart przeglądarki (BroadcastChannel), więc zmiana w panelu odświeża otwartą stronę.
 */
export type FiltrGalerii = {
  typ?: "korekcyjne" | "przeciwsloneczne" | null;
  dla?: "damskie" | "meskie" | "unisex" | null;
  material?: "acetat" | "metal" | null;
  nowosci?: boolean;
  szukaj?: string;
  /** zakres ceny w zł (oprawki zaokrąglają do 50 zł) */
  cenaOd?: number;
  cenaDo?: number;
};

export type Zdarzenia = {
  /** otwórz podgląd oprawki (galeria); ujecie: od którego zdjęcia zacząć (hero, przod, bok, detal), zrodlo: kliknięty kafel
   *  (w nim [data-foto] i w razie potrzeby nad nim [data-chowaj]), z którego zdjęcie wylatuje i na który wraca */
  "galeria:otworz": { id: string; kolor?: string; ujecie?: string; zrodlo?: HTMLElement | null };
  /** ustaw filtry galerii i przewiń do niej */
  "galeria:filtruj": FiltrGalerii;
  /** pokaż sekcję Wizyta z wybranym salonem, usługą, oprawką do przymiarki (opcjonalnie dzień YYYY-MM-DD i godzina "10:30");
   *  zrodlo: kliknięty przycisk, z którego rośnie soczewka teleportu */
  "wizyta:pokaz": { salon?: SalonId; usluga?: UslugaId; oprawka?: string; data?: string; godzina?: string; zrodlo?: Element | null };
  /** pokaż sekcję Soczewki z wybraną firmą albo konkretnymi soczewkami, z wpisaną nazwą (q) albo od razu z pytaniem
   *  o inne soczewki na zamówienie (inne); zrodlo: kliknięty element, z którego rośnie soczewka teleportu */
  "soczewki:pokaz": { firma?: string; produktId?: string; q?: string; inne?: boolean; zrodlo?: Element | null };
  /** dodaj oprawkę do listy w formularzu kontaktu ("Zapytaj, zanim przyjedziesz");
   *  zrodlo: prostokąt zdjęcia na ekranie (getBoundingClientRect), z którego zdjęcie przylatuje do listy */
  "kontakt:dodaj": { oprawkaId: string; kolor?: string; zrodlo?: { left: number; top: number; width: number; height: number } };
  /** otwórz czat, opcjonalnie od razu z pytaniem */
  "czat:otworz": { pytanie?: string };
  /** dane na serwerze się zmieniły (panel, Telegram, formularz) */
  "dane:zmiana": { kolekcja: Kolekcja };
};
export type TypZdarzenia = keyof Zdarzenia;

type Sluchacz<K extends TypZdarzenia> = (dane: Zdarzenia[K]) => void;
const sluchacze = new Map<TypZdarzenia, Set<Sluchacz<TypZdarzenia>>>();
const MIEDZY_KARTAMI: ReadonlySet<TypZdarzenia> = new Set<TypZdarzenia>(["dane:zmiana"]);
let kanal: BroadcastChannel | null = null;

function rozeslij<K extends TypZdarzenia>(typ: K, dane: Zdarzenia[K]) {
  const s = sluchacze.get(typ);
  if (!s) return;
  for (const fn of [...s]) {
    try {
      (fn as Sluchacz<K>)(dane);
    } catch (e) {
      console.error(`[szyna] ${typ}`, e);
    }
  }
}

function otworzKanal() {
  if (kanal || typeof BroadcastChannel === "undefined") return;
  kanal = new BroadcastChannel("dobner");
  kanal.onmessage = (e: MessageEvent<{ typ: TypZdarzenia; dane: Zdarzenia[TypZdarzenia] }>) => {
    if (e.data && MIEDZY_KARTAMI.has(e.data.typ)) rozeslij(e.data.typ, e.data.dane);
  };
}

export const szyna = {
  emit<K extends TypZdarzenia>(typ: K, dane: Zdarzenia[K]) {
    rozeslij(typ, dane);
    if (MIEDZY_KARTAMI.has(typ)) {
      otworzKanal();
      kanal?.postMessage({ typ, dane });
    }
  },
  on<K extends TypZdarzenia>(typ: K, fn: Sluchacz<K>): () => void {
    if (MIEDZY_KARTAMI.has(typ)) otworzKanal();
    let s = sluchacze.get(typ);
    if (!s) {
      s = new Set();
      sluchacze.set(typ, s);
    }
    s.add(fn as Sluchacz<TypZdarzenia>);
    return () => {
      s.delete(fn as Sluchacz<TypZdarzenia>);
    };
  },
};

/* ---------- mały magazyn stanu z hookiem (bez bibliotek) ---------- */
export type Magazyn<T> = {
  pobierz(): T;
  ustaw(zmiana: Partial<T> | ((s: T) => Partial<T>)): void;
  subskrybuj(fn: () => void): () => void;
};

export function stworzMagazyn<T extends object>(poczatek: T): Magazyn<T> {
  let stan = poczatek;
  const fns = new Set<() => void>();
  return {
    pobierz: () => stan,
    ustaw(zmiana) {
      const z = typeof zmiana === "function" ? zmiana(stan) : zmiana;
      stan = { ...stan, ...z };
      fns.forEach((f) => f());
    },
    subskrybuj(fn) {
      fns.add(fn);
      return () => fns.delete(fn);
    },
  };
}

/** const otwarta = useMagazyn(stanStrony, (s) => s.lupa) */
export function useMagazyn<T extends object, W>(m: Magazyn<T>, wybierz: (s: T) => W): W {
  return useSyncExternalStore(
    m.subskrybuj,
    () => wybierz(m.pobierz()),
    () => wybierz(m.pobierz()),
  );
}

/**
 * Wspólny stan warstw nad stroną. Zasada: naraz otwarta jest najwyżej jedna duża warstwa (lupa, czat, podgląd, menu).
 * Kto otwiera swoją warstwę, ustawia swoje pole na true; pozostałe funkcje mogą na to reagować (np. czat się chowa).
 */
export const stanStrony = stworzMagazyn({
  /** preloader trwa: menu, dolny pasek, lupa i czat są schowane */
  wejscie: false,
  menu: false,
  lupa: false,
  czat: false,
  /** podgląd oprawki (viewer) */
  podglad: false,
});
export type StanStrony = ReturnType<typeof stanStrony.pobierz>;

/* ---------- rejestr: funkcje wystawione przez sekcje, dla czatu i asystenta ---------- */
export type OprawkaSkrot = { id: string; nazwa: string; cena: number; kolory: string[]; stan: number };

export interface Rejestr {
  galeria?: {
    otworz(id: string, kolor?: string): void;
    filtruj(f: FiltrGalerii): void;
    /** oprawki widoczne teraz w galerii (po filtrach) */
    widoczne(): OprawkaSkrot[];
    /** aktywne filtry galerii i liczba wyników (oprawki) */
    aktywne?(): { rodzaj: string[]; dla: string[]; material: string[]; nowosc: boolean; cenaOd: number; cenaDo: number; szukaj: string; ile: number };
  };
  wizyta?: {
    /** teleport do formularza, opcjonalnie wypełnia salon, usługę, oprawkę, dzień i godzinę */
    pokaz(o: Zdarzenia["wizyta:pokaz"]): void;
    /** wolne godziny w salonie w danym dniu (YYYY-MM-DD) */
    wolne(salon: SalonId, dzien: string): Promise<string[]>;
    /** następne dni z wolnymi godzinami od daty (domyślnie od jutra), np. ["2026-12-16", ...]; świeże dane z serwera */
    wolneDni(salon: SalonId, od?: string, ile?: number): Promise<string[]>;
    /** wolne godziny w danym dniu, np. ["9:45", "10:30"]; pusta lista, gdy zamknięte albo pełne */
    wolneGodziny(salon: SalonId, data: string): Promise<string[]>;
    /**
     * Rezerwacja. Z imieniem, telefonem i zgodaKontakt: true zapisuje od razu (POST /api/wizyty, źródło czat).
     * Bez nich wypełnia formularz na stronie terminem, przenosi tam klienta i zwraca ok: false z opisem.
     * opis jest po polsku, do pokazania klientowi albo do notatki czatu.
     */
    zarezerwuj(o: {
      salon: SalonId;
      data: string;
      godzina: string;
      usluga?: UslugaId;
      oprawka?: string;
      imie?: string;
      telefon?: string;
      email?: string;
      zgodaKontakt?: boolean;
    }): Promise<{ ok: boolean; opis: string; wizyta?: { id: string; salon: SalonId; data: string; godzina: string; usluga: UslugaId } }>;
  };
  kontakt?: {
    dodaj(oprawkaId: string, kolor?: string): void;
    lista(): string[];
    /** "Takie oprawki możemy dla Ciebie sprowadzić": wpisuje prośbę o sprowadzenie do formularza kontaktu */
    sprowadz(zapytanie?: string): void;
  };
  kursor?: {
    /**
     * kursor-duch: przelatuje do elementu i "klika" go, żeby pokazać, gdzie coś jest. Kończy się po animacji
     * i sam się chowa po chwili ciszy. Niczego nie klika naprawdę.
     * Kroki pokazu (powloka): duch.idzDo(el, { podpis }), duch.klik(el, { naprawde? }), duch.ukryj().
     */
    duch: ((cel: Element | string, o?: { kliknij?: boolean; podpis?: string }) => Promise<void>) & {
      idzDo(el: Element, o?: { podpis?: string; od?: Element | null; czas?: number }): Promise<boolean>;
      klik(el: Element, o?: { naprawde?: boolean }): Promise<boolean>;
      ukryj(): void;
    };
    /** krótka fala obrysu wokół elementu (np. potwierdzenie, że coś się zmieniło) */
    obrysuj?(el: Element, o?: { mocna?: boolean }): void;
  };
  czat?: {
    otworz(pytanie?: string): void;
    zamknij(): void;
    /** panel: asystent w rogu elementu (kontener ekranu panelu) z narzędziami tego ekranu; zwraca odmontowanie */
    zamontujWPanelu?(el: HTMLElement, o?: { narzedzia?: Record<string, NarzedzieAsystenta>; kontekst?: () => string }): () => void;
  };
}

/**
 * Narzędzie asystenta w panelu (czat wywołuje je, gdy model o to poprosi). Wynik (obiekt JSON) wraca do modelu;
 * { blad: "..." } znaczy, że się nie udało. cel() wskazuje element, który kursor-duch pokazuje przy "pokaż mi jak".
 */
export type NarzedzieAsystenta = {
  opis: string;
  parametry?: { type: "object"; properties: Record<string, unknown>; required?: string[] };
  wykonaj(args: Record<string, unknown>): unknown;
  cel?(args: Record<string, unknown>): Element | null;
  krok?(args: Record<string, unknown>): string;
  /** wynik widać na ekranie, model nie musi go komentować */
  wystarczy?: boolean;
};

export const rejestr: Rejestr = {};

/** Funkcja wystawia swoje API: useEffect(() => zarejestruj("galeria", { ... }), []). Zwraca wyrejestrowanie. */
export function zarejestruj<K extends keyof Rejestr>(klucz: K, api: NonNullable<Rejestr[K]>): () => void {
  rejestr[klucz] = api;
  return () => {
    if (rejestr[klucz] === api) delete rejestr[klucz];
  };
}
