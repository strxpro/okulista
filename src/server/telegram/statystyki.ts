import "server-only";
import { baza } from "@/server/baza";
import type { Oprawka, Wizyta, Zdarzenie } from "@/server/typy";
import { dodajDni, dzienTygodnia, dzisiaj } from "@/lib/czas";
import { NAZWY_USLUG, STREFA, type SalonId } from "@/lib/typy-wspolne";
import { los } from "./wspolne";

/*
 * Statystyki strony bez ciasteczek: liczymy zdarzenia z kolekcji "zdarzenia" (odsłony, oprawki, zapytania, rezerwacje,
 * wizyty, czat), nigdy ludzi. Zakres to pełne dni do wczoraj (liczby stałe w ciągu dnia), "dzis" to bieżący dzień na żywo.
 *
 * Dane przykładowe: póki prawdziwych odsłon jest mało (mniej niż 30% poziomu przykładowego w zakresie), do prawdziwych
 * liczb dodajemy przykładowe i odpowiedź ma przykladowe: true (panel i Telegram mówią to wprost). Przykład na dzień:
 * zdarzenia z seeda (demo: true), a dla dni bez seeda ten sam rozkład liczony deterministycznie z daty.
 *
 * Odsłony a wejścia: odsłona = każda wyświetlona strona; wejście = pierwsza strona po przyjściu z zewnątrz (bez
 * przeładowań, powrotów i przejść wewnątrz strony). Wejścia to najlepsze przybliżenie liczby gości bez identyfikatorów.
 * Pole "odwiedziny" trzyma odsłony, "unikalni" wejścia (kształt z serwer/api/telegram.py, którego używa panel).
 */
export type Zakres = "7d" | "30d" | "90d";
export const DNI_ZAKRESU: Record<Zakres, number> = { "7d": 7, "30d": 30, "90d": 90 };

const ZRODLA = ["google", "mapy", "wprost", "facebook", "instagram", "inne"] as const;
const URZADZENIA = ["telefon", "komputer", "tablet"] as const;
const JEZYKI = ["pl", "en", "it"] as const;
type Zrodlo = (typeof ZRODLA)[number];
type Urzadzenie = (typeof URZADZENIA)[number];
type JezykZ = (typeof JEZYKI)[number];

export const NAZWY_ZRODEL: Record<Zrodlo, string> = { google: "Google", mapy: "Mapy Google", wprost: "Bezpośrednio", facebook: "Facebook", instagram: "Instagram", inne: "Inne" };
const NAZWY_URZADZEN: Record<Urzadzenie, string> = { telefon: "Telefon", komputer: "Komputer", tablet: "Tablet" };
const NAZWY_JEZYKOW: Record<JezykZ, string> = { pl: "Polski", en: "Angielski", it: "Włoski" };
const NAZWY_TEMATOW: Record<string, string> = { godziny: "Godziny otwarcia", oprawki: "Oprawki", wizyta: "Wizyty", soczewki: "Soczewki", ceny: "Ceny", inne: "Inne" };
const NAZWA_SALONU: Record<SalonId, string> = { skoczow: "Skoczów", wapienica: "Bielsko-Biała" };
const DNI_KR = ["pn.", "wt.", "śr.", "czw.", "pt.", "sob.", "nd."];

/* ---------- liczniki ---------- */
type Licznik = {
  odslony: number;
  wejscia: number;
  zrodla: Record<Zrodlo, number>;
  urzadzenia: Record<Urzadzenie, number>;
  jezyki: Record<JezykZ, number>;
  oprawki: Map<string, { w: number; z: number; r: number }>;
  zapytania: number;
  odbior: number;
  wizyty: number;
  czat: number;
  czatSalon: number;
  tematy: Map<string, number>;
  telefon: number;
  mapa: number;
  szukaj: number;
  uslugi: Map<string, number>;
  salony: Record<SalonId, number>;
};
const pusty = (): Licznik => ({
  odslony: 0,
  wejscia: 0,
  zrodla: { google: 0, mapy: 0, wprost: 0, facebook: 0, instagram: 0, inne: 0 },
  urzadzenia: { telefon: 0, komputer: 0, tablet: 0 },
  jezyki: { pl: 0, en: 0, it: 0 },
  oprawki: new Map(),
  zapytania: 0,
  odbior: 0,
  wizyty: 0,
  czat: 0,
  czatSalon: 0,
  tematy: new Map(),
  telefon: 0,
  mapa: 0,
  szukaj: 0,
  uslugi: new Map(),
  salony: { skoczow: 0, wapienica: 0 },
});
const dodajM = <K>(m: Map<K, number>, k: K, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
const opr = (l: Licznik, id: string) => {
  let o = l.oprawki.get(id);
  if (!o) l.oprawki.set(id, (o = { w: 0, z: 0, r: 0 }));
  return o;
};

/** jedno zdarzenie do licznika; demo = zdarzenie przykładowe (każda odsłona to wejście) */
function zlicz(l: Licznik, z: Zdarzenie, demo: boolean) {
  switch (z.typ) {
    case "odslona": {
      /* odsłony bez znacznika licznika (stare, sprzed licznika) liczymy jak wejścia */
      const wejscie = demo || !z.wartosc || z.wartosc === "wejscie";
      l.odslony++;
      if (!wejscie) return;
      l.wejscia++;
      l.zrodla[z.zrodlo ?? "wprost"]++;
      if (z.urzadzenie) l.urzadzenia[z.urzadzenie]++;
      if (z.jezyk) l.jezyki[z.jezyk]++;
      return;
    }
    case "oprawka":
      if (z.oprawkaId) opr(l, z.oprawkaId).w++;
      return;
    case "zapytanie":
      l.zapytania++;
      if (z.oprawkaId) opr(l, z.oprawkaId).z++;
      return;
    case "rezerwacja":
      l.odbior++;
      if (z.oprawkaId) opr(l, z.oprawkaId).r++;
      return;
    case "wizyta": {
      l.wizyty++;
      if (z.salon) l.salony[z.salon]++;
      const u = z.wartosc && z.wartosc in NAZWY_USLUG ? z.wartosc : demo ? (los("usl", z.t) < 0.62 ? "badanie" : los("usl2", z.t) < 0.53 ? "soczewki" : "przymiarka") : "badanie";
      dodajM(l.uslugi, u);
      return;
    }
    case "czat":
      l.czat++;
      dodajM(l.tematy, z.wartosc && z.wartosc in NAZWY_TEMATOW ? z.wartosc : "inne");
      return;
    case "czat-salon":
      l.czatSalon++;
      return;
    case "telefon":
      l.telefon++;
      return;
    case "mapa":
      l.mapa++;
      return;
    case "szukaj":
      l.szukaj++;
      return;
    default:
      return;
  }
}

function zsumuj(a: Licznik, b: Licznik): Licznik {
  const w = pusty();
  for (const l of [a, b]) {
    w.odslony += l.odslony;
    w.wejscia += l.wejscia;
    for (const k of ZRODLA) w.zrodla[k] += l.zrodla[k];
    for (const k of URZADZENIA) w.urzadzenia[k] += l.urzadzenia[k];
    for (const k of JEZYKI) w.jezyki[k] += l.jezyki[k];
    for (const [id, o] of l.oprawki) {
      const x = opr(w, id);
      x.w += o.w;
      x.z += o.z;
      x.r += o.r;
    }
    w.zapytania += l.zapytania;
    w.odbior += l.odbior;
    w.wizyty += l.wizyty;
    w.czat += l.czat;
    w.czatSalon += l.czatSalon;
    for (const [k, n] of l.tematy) dodajM(w.tematy, k, n);
    w.telefon += l.telefon;
    w.mapa += l.mapa;
    w.szukaj += l.szukaj;
    for (const [k, n] of l.uslugi) dodajM(w.uslugi, k, n);
    w.salony.skoczow += l.salony.skoczow;
    w.salony.wapienica += l.salony.wapienica;
  }
  return w;
}

/* ---------- dzień w Polsce dla znacznika czasu ---------- */
const FORMAT_DNIA = new Intl.DateTimeFormat("sv-SE", { timeZone: STREFA, year: "numeric", month: "2-digit", day: "2-digit" });
const dzienZ = (t: string) => FORMAT_DNIA.format(new Date(t));

/* ---------- przykład dla dnia bez seeda (ten sam rozkład co src/dane/seed/dzialalnosc.ts) ---------- */
function losowe(ziarno: number) {
  let s = ziarno >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function wybierz<T>(r: () => number, lista: readonly (readonly [T, number])[]): T {
  const suma = lista.reduce((a, [, w]) => a + w, 0);
  let x = r() * suma;
  for (const [v, w] of lista) {
    x -= w;
    if (x <= 0) return v;
  }
  return lista[lista.length - 1][0];
}
const T_ZR = [["google", 46], ["mapy", 22], ["wprost", 18], ["facebook", 8], ["instagram", 4], ["inne", 2]] as const;
const T_UR = [["telefon", 68], ["komputer", 27], ["tablet", 5]] as const;
const T_JE = [["pl", 94], ["en", 4], ["it", 2]] as const;
const T_TE = [["godziny", 30], ["oprawki", 26], ["wizyta", 20], ["soczewki", 14], ["ceny", 10]] as const;

type Pamiec = { klucz: string; mapa: Map<string, Zdarzenie[]> };
const gl = globalThis as typeof globalThis & { __dobnerStatDemo?: Pamiec; __dobnerStatWynik?: Map<string, { t: number; w: Statystyki }> };

function demoDnia(data: string, popularnosc: [string, number][]): Zdarzenie[] {
  const klucz = popularnosc.map(([id, p]) => `${id}:${p}`).join(",");
  if (gl.__dobnerStatDemo?.klucz !== klucz) gl.__dobnerStatDemo = { klucz, mapa: new Map() };
  const pam = gl.__dobnerStatDemo.mapa;
  const juz = pam.get(data);
  if (juz) return juz;
  const r = losowe(Math.floor(los("demo", data) * 4294967296));
  const dt = dzienTygodnia(data);
  const mnoznik = dt === 7 ? 0.55 : dt === 6 ? 0.8 : 1;
  const t = () => {
    const h = 8 + Math.floor(r() * 13);
    const m = Math.floor(r() * 60);
    return new Date(`${data}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00+01:00`).toISOString();
  };
  const w: Zdarzenie[] = [];
  const odslon = Math.round((26 + r() * 22) * mnoznik);
  for (let i = 0; i < odslon; i++) {
    const kiedy = t();
    const urzadzenie = wybierz(r, T_UR);
    const jezyk = wybierz(r, T_JE);
    w.push({ t: kiedy, typ: "odslona", jezyk, zrodlo: wybierz(r, T_ZR), urzadzenie, demo: true });
    r();
    if (r() < 0.55 && popularnosc.length) w.push({ t: kiedy, typ: "oprawka", oprawkaId: wybierz(r, popularnosc), demo: true });
  }
  const ile = (srednio: number) => Math.max(0, Math.round(srednio * mnoznik + (r() - 0.5) * 2));
  for (let i = ile(2.2); i > 0; i--) w.push({ t: t(), typ: "wizyta", salon: r() < 0.6 ? "skoczow" : "wapienica", demo: true });
  for (let i = ile(1.4); i > 0; i--) w.push({ t: t(), typ: "zapytanie", oprawkaId: popularnosc.length ? wybierz(r, popularnosc) : undefined, demo: true });
  for (let i = ile(0.6); i > 0; i--) w.push({ t: t(), typ: "rezerwacja", oprawkaId: popularnosc.length ? wybierz(r, popularnosc) : undefined, demo: true });
  for (let i = ile(3.1); i > 0; i--) w.push({ t: t(), typ: "czat", wartosc: wybierz(r, T_TE), demo: true });
  for (let i = ile(1.2); i > 0; i--) w.push({ t: t(), typ: "telefon", salon: r() < 0.6 ? "skoczow" : "wapienica", demo: true });
  if (pam.size > 400) pam.clear();
  pam.set(data, w);
  return w;
}

/* ---------- wynik ---------- */
type Udzial = { klucz: string; nazwa: string; odwiedziny: number; udzial: number };
export type DzienStatystyk = { data: string; dzien: string; odwiedziny: number; unikalni: number; zapytania: number; rezerwacje: number };
export type Statystyki = {
  zakres: Zakres;
  dni: number;
  od: string;
  do: string;
  wygenerowano: string;
  /** true, gdy w liczbach są dane przykładowe (prawdziwych jest jeszcze mało) */
  przykladowe: boolean;
  /** to samo co przykladowe (nazwa z serwer/api/telegram.py, czyta ją panel) */
  dane_przykladowe: boolean;
  /** same prawdziwe zdarzenia w zakresie (dla uczciwego podpisu "w tym prawdziwych") */
  prawdziwe: { odslony: number; wejscia: number; zdarzenia: number };
  odwiedziny: { suma: number; unikalni: number; odslony: number; wejscia: number; zmiana: number | null; zmiana_unikalni: number | null; dni: DzienStatystyk[] };
  zrodla: Udzial[];
  urzadzenia: Udzial[];
  jezyki: Udzial[];
  oprawki: { id: string; nazwa: string; wyswietlenia: number; zapytania: number; rezerwacje: number; cena: number; stan: number; nowosc: boolean }[];
  zapytania: { suma: number; zmiana: number | null; dni: number[] };
  rezerwacje: {
    suma: number;
    zmiana: number | null;
    dni: number[];
    dni_tygodnia: { dzien: string; liczba: number }[];
    godziny: { godzina: string; liczba: number }[];
    uslugi: { klucz: string; nazwa: string; liczba: number }[];
    salony: { klucz: SalonId; nazwa: string; liczba: number }[];
  };
  odbior: { suma: number; zmiana: number | null; dni: number[] };
  czat: {
    rozmowy: number;
    zmiana: number | null;
    do_salonu: number;
    z_rezerwacja: number;
    wiadomosci_srednio: number | null;
    dni: number[];
    tematy: { klucz: string; nazwa: string; liczba: number }[];
  };
  kontakt: { telefon: number; mapa: number; szukaj: number };
  lejek: { klucz: string; nazwa: string; liczba: number }[];
  /** rezerwacje wizyt: wiersze pn..sob, kolumny 9:00..17:00 (godzina wizyty) */
  heat: number[][];
  konwersja: { rezerwacje: number; zapytania: number; razem: number };
  telegram: { raporty: number; proby: number; powiadomienia: number };
  /** dzisiaj do tej chwili, same prawdziwe zdarzenia */
  dzis: { data: string; odslony: number; wejscia: number; wizyty: number; zapytania: number; rezerwacje: number; czat: number };
};

const zmiana = (a: number, b: number): number | null => (b ? Math.round(((a - b) / b) * 1000) / 1000 : null);
const udzialy = <K extends string>(klucze: readonly K[], liczby: Record<K, number>, nazwy: Record<K, string>): Udzial[] => {
  const suma = klucze.reduce((s, k) => s + liczby[k], 0);
  return klucze.map((k) => ({ klucz: k, nazwa: nazwy[k], odwiedziny: liczby[k], udzial: suma ? Math.round((liczby[k] / suma) * 1000) / 1000 : 0 }));
};

/** kolumna i wiersz mapy ciepła dla wizyty przykładowej (rozkład jak w rozpisce: najwięcej czwartek, 10:00) */
function slotDemo(t: string): { dzien: number; godzina: number } {
  const WD = [1.1, 1, 1, 1.15, 1.05, 0.55];
  const WG = [1, 1.3, 1.25, 0.95, 0.7, 0.9, 1.05];
  const pick = (w: number[], x: number) => {
    const s = w.reduce((a, b) => a + b, 0);
    let r = x * s;
    for (let i = 0; i < w.length; i++) {
      r -= w[i];
      if (r <= 0) return i;
    }
    return w.length - 1;
  };
  const dzien = pick(WD, los("wd", t));
  const godzina = dzien === 5 ? pick(WG.slice(0, 4), los("wg", t)) : pick(WG, los("wg", t));
  return { dzien, godzina };
}

export async function statystyki(zakresWe: string | null | undefined): Promise<Statystyki> {
  const zakres: Zakres = zakresWe === "30d" || zakresWe === "90d" ? zakresWe : "7d";
  const n = DNI_ZAKRESU[zakres];
  const [zdarzenia, oprawki, wizyty, tg] = await Promise.all([baza.czytaj("zdarzenia"), baza.czytaj("oprawki"), baza.czytaj("wizyty"), baza.czytaj("telegram")]);
  const dzis = dzisiaj();
  const ostatnie = zdarzenia.length ? zdarzenia[zdarzenia.length - 1].t : "";
  const kluczPam = `${zakres}|${dzis}|${zdarzenia.length}|${ostatnie}|${wizyty.length}|${oprawki.map((o) => `${o.id}${o.cena}${o.stan.skoczow}${o.stan.wapienica}${o.aktywna ? 1 : 0}`).join("")}|${(tg.wyslane ?? []).length}`;
  const pam = (gl.__dobnerStatWynik ??= new Map());
  const juz = pam.get(kluczPam);
  if (juz && Date.now() - juz.t < 30_000) return juz.w;

  const doDnia = dodajDni(dzis, -1);
  const dni = Array.from({ length: n }, (_, i) => dodajDni(dzis, -n + i));
  const dniPop = Array.from({ length: n }, (_, i) => dodajDni(dzis, -2 * n + i));
  const odPop = dniPop[0];

  /* zdarzenia po dniach (od początku poprzedniego okresu do dziś) */
  const prawdziwe = new Map<string, Zdarzenie[]>();
  const seedowe = new Map<string, Zdarzenie[]>();
  for (const z of zdarzenia) {
    const d = dzienZ(z.t);
    if (d < odPop || d > dzis) continue;
    const m = z.demo ? seedowe : prawdziwe;
    const l = m.get(d);
    if (l) l.push(z);
    else m.set(d, [z]);
  }
  const popularnosc: [string, number][] = oprawki.filter((o) => o.aktywna).map((o) => [o.id, o.popularnosc]);
  const przykladDnia = (d: string) => seedowe.get(d) ?? demoDnia(d, popularnosc);

  const licz = (zbior: string[], zDemo: boolean) => {
    const dzienne = zbior.map((d) => {
      const lp = pusty();
      for (const z of prawdziwe.get(d) ?? []) zlicz(lp, z, false);
      if (!zDemo) return { d, l: lp, ld: pusty() };
      const ld = pusty();
      for (const z of przykladDnia(d)) zlicz(ld, z, true);
      /* przykładowi goście oglądają średnio więcej niż jedną stronę */
      ld.odslony = Math.round(ld.odslony * (1.3 + 0.25 * los("odsl", d)));
      return { d, l: zsumuj(lp, ld), ld };
    });
    return dzienne;
  };

  /* czy dokładać przykład: prawdziwych odsłon mniej niż 30% przykładowych */
  const realneOdslony = dni.reduce((s, d) => s + (prawdziwe.get(d) ?? []).filter((z) => z.typ === "odslona").length, 0);
  const realneWejscia = dni.reduce((s, d) => s + (prawdziwe.get(d) ?? []).filter((z) => z.typ === "odslona" && (!z.wartosc || z.wartosc === "wejscie")).length, 0);
  const realneZdarzenia = dni.reduce((s, d) => s + (prawdziwe.get(d) ?? []).length, 0);
  const przykladOdslon = dni.reduce((s, d) => s + przykladDnia(d).filter((z) => z.typ === "odslona").length, 0);
  const zDemo = realneOdslony < przykladOdslon * 0.3;

  const D = licz(dni, zDemo);
  const P = licz(dniPop, zDemo);
  const S = D.reduce((a, x) => zsumuj(a, x.l), pusty());
  const SP = P.reduce((a, x) => zsumuj(a, x.l), pusty());

  /* wizyty: mapa ciepła i rozkład godzin z prawdziwych rezerwacji ze strony + przykładowe */
  const heat = Array.from({ length: 6 }, () => Array<number>(9).fill(0));
  const dt = Array<number>(7).fill(0);
  const gd = Array<number>(8).fill(0);
  const wDniach = new Set(dni);
  const zeStrony = (w: Wizyta) => (w.zrodlo === "strona" || w.zrodlo === "czat") && w.status !== "odwolana" && wDniach.has(dzienZ(w.utworzono));
  let zRezCzat = 0;
  for (const w of wizyty) {
    if (!zeStrony(w)) continue;
    if (w.zrodlo === "czat") zRezCzat++;
    const r = dzienTygodnia(w.data) - 1;
    const h = Number(w.godzina.split(":")[0]);
    dt[r]++;
    if (h >= 9 && h <= 16) gd[h - 9]++;
    if (r < 6 && h >= 9 && h <= 17) heat[r][h - 9]++;
  }
  if (zDemo) {
    for (const x of D) {
      for (const z of przykladDnia(x.d)) {
        if (z.typ !== "wizyta") continue;
        const s = slotDemo(z.t);
        dt[s.dzien]++;
        gd[s.godzina]++;
        heat[s.dzien][s.godzina]++;
      }
    }
  }

  const czatDemo = zDemo ? D.reduce((s, x) => s + x.ld.czat, 0) : 0;
  const tematy = [...S.tematy].sort((a, b) => b[1] - a[1]).map(([k, liczba]) => ({ klucz: k, nazwa: NAZWY_TEMATOW[k] ?? k, liczba }));
  const wyslane = (tg.wyslane ?? []).filter((x) => wDniach.has(dzienZ(x.t)));

  const lista = oprawki
    .filter((o: Oprawka) => o.aktywna)
    .map((o) => {
      const x = S.oprawki.get(o.id) ?? { w: 0, z: 0, r: 0 };
      return { id: o.id, nazwa: o.nazwa, wyswietlenia: x.w, zapytania: x.z, rezerwacje: x.r, cena: o.cena, stan: o.stan.skoczow + o.stan.wapienica, nowosc: o.nowosc };
    })
    .sort((a, b) => b.wyswietlenia - a.wyswietlenia || b.zapytania - a.zapytania);
  const obejrzane = lista.reduce((s, o) => s + o.wyswietlenia, 0);

  const L = pusty();
  for (const z of prawdziwe.get(dzis) ?? []) zlicz(L, z, false);

  const wynik: Statystyki = {
    zakres,
    dni: n,
    od: dni[0],
    do: doDnia,
    wygenerowano: new Date().toISOString(),
    przykladowe: zDemo,
    dane_przykladowe: zDemo,
    prawdziwe: { odslony: realneOdslony, wejscia: realneWejscia, zdarzenia: realneZdarzenia },
    odwiedziny: {
      suma: S.odslony,
      unikalni: S.wejscia,
      odslony: S.odslony,
      wejscia: S.wejscia,
      zmiana: zmiana(S.odslony, SP.odslony),
      zmiana_unikalni: zmiana(S.wejscia, SP.wejscia),
      dni: D.map((x) => ({
        data: x.d,
        dzien: DNI_KR[dzienTygodnia(x.d) - 1],
        odwiedziny: x.l.odslony,
        unikalni: x.l.wejscia,
        zapytania: x.l.zapytania,
        rezerwacje: x.l.wizyty,
      })),
    },
    zrodla: udzialy(ZRODLA, S.zrodla, NAZWY_ZRODEL),
    urzadzenia: udzialy(URZADZENIA, S.urzadzenia, NAZWY_URZADZEN),
    jezyki: udzialy(JEZYKI, S.jezyki, NAZWY_JEZYKOW),
    oprawki: lista,
    zapytania: { suma: S.zapytania, zmiana: zmiana(S.zapytania, SP.zapytania), dni: D.map((x) => x.l.zapytania) },
    rezerwacje: {
      suma: S.wizyty,
      zmiana: zmiana(S.wizyty, SP.wizyty),
      dni: D.map((x) => x.l.wizyty),
      dni_tygodnia: DNI_KR.map((dzien, i) => ({ dzien, liczba: dt[i] })),
      godziny: gd.map((liczba, i) => ({ godzina: `${9 + i}:00`, liczba })),
      uslugi: [...S.uslugi]
        .sort((a, b) => b[1] - a[1])
        .map(([k, liczba]) => ({ klucz: k, nazwa: k in NAZWY_USLUG ? NAZWY_USLUG[k as keyof typeof NAZWY_USLUG].pl : k, liczba })),
      salony: (["skoczow", "wapienica"] as const).map((k) => ({ klucz: k, nazwa: NAZWA_SALONU[k], liczba: S.salony[k] })),
    },
    odbior: { suma: S.odbior, zmiana: zmiana(S.odbior, SP.odbior), dni: D.map((x) => x.l.odbior) },
    czat: {
      rozmowy: S.czat,
      zmiana: zmiana(S.czat, SP.czat),
      do_salonu: S.czatSalon + Math.round(czatDemo * 0.11),
      z_rezerwacja: zRezCzat + Math.round(czatDemo * 0.17),
      wiadomosci_srednio: zDemo ? Math.round((4.2 + 1.6 * los("wiad", zakres, doDnia)) * 10) / 10 : null,
      dni: D.map((x) => x.l.czat),
      tematy,
    },
    kontakt: { telefon: S.telefon, mapa: S.mapa, szukaj: S.szukaj },
    lejek: [
      { klucz: "wejscia", nazwa: "Wejścia na stronę", liczba: S.wejscia },
      { klucz: "oprawki", nazwa: "Obejrzane oprawki", liczba: obejrzane },
      { klucz: "zapytania", nazwa: "Zapytania o oprawki", liczba: S.zapytania },
      { klucz: "wizyty", nazwa: "Rezerwacje wizyt", liczba: S.wizyty },
    ],
    heat,
    konwersja: {
      rezerwacje: S.wejscia ? Math.round((S.wizyty / S.wejscia) * 10000) / 10000 : 0,
      zapytania: S.wejscia ? Math.round((S.zapytania / S.wejscia) * 10000) / 10000 : 0,
      razem: S.wejscia ? Math.round(((S.wizyty + S.zapytania + S.odbior) / S.wejscia) * 10000) / 10000 : 0,
    },
    telegram: {
      raporty: wyslane.filter((x) => x.rodzaj === "raport").length,
      proby: wyslane.filter((x) => x.rodzaj === "test").length,
      powiadomienia: wyslane.filter((x) => x.rodzaj === "powiadomienie").length,
    },
    dzis: { data: dzis, odslony: L.odslony, wejscia: L.wejscia, wizyty: L.wizyty, zapytania: L.zapytania, rezerwacje: L.odbior, czat: L.czat },
  };
  if (pam.size > 20) pam.clear();
  pam.set(kluczPam, { t: Date.now(), w: wynik });
  return wynik;
}
