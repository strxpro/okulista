"use client";

import { api, BladZapytania } from "@/lib/api";
import { stworzMagazyn } from "@/lib/szyna";
import { dataPl, dodajDni } from "@/lib/czas";
import { tost } from "./sterownik";

/*
 * Dane spoza panelu: statystyki strony (GET /api/statystyki, funkcja telegram) i stan bota (GET /api/telegram/stan).
 * Gdy serwer milczy albo czegoś nie podaje, wykresy biorą liczby przykładowe i mówią o tym wprost ("liczby przykładowe").
 */

/* ================= STATYSTYKI ================= */
export type Zakres = "7d" | "30d" | "90d";
export const DNI_ZAKRESU: Record<Zakres, number> = { "7d": 7, "30d": 30, "90d": 90 };
export type DzienStat = { data: string; odwiedziny: number; unikalni: number; zapytania: number; rezerwacje: number };
type Suma = { odwiedziny: number; unikalni: number; zapytania: number; rezerwacje: number };
export type StatDane = {
  zakres: Zakres;
  dni: DzienStat[];
  suma: Suma;
  zmiana: Record<keyof Suma, number | null>;
  zrodla: [string, number][];
  urzadzenia: [string, number][];
  oprawki: { id: string; n: string; wyswietlenia: number; zapytania: number }[];
  lejek: [string, number][];
  konw: number;
  konwOpis: string;
  heat: number[][];
  heatSzac?: boolean;
  czat: { rozmowy: number; wiadomosci: number };
  telegram: { raporty: number } | null;
  demo: boolean;
  czesciowo?: boolean;
  skad: "serwer" | "demo" | "brak";
  t: number;
};
type Katalog = readonly { id: string; nazwa: string; nowosc?: boolean; brak?: boolean }[];

function ziarno(s: number) {
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** liczby przykładowe: stałe w ciągu dnia, podobne do prawdziwego ruchu małego salonu */
export function demoStat(z: Zakres, katalog: Katalog, dzis: string): Omit<StatDane, "skad" | "t"> {
  const n = DNI_ZAKRESU[z],
    los = ziarno(n * 7919 + dataPl(dzis).getDate()),
    dni: DzienStat[] = [];
  for (let i = n; i >= 1; i--) {
    const data = dodajDni(dzis, -i),
      baza = [64, 118, 110, 116, 124, 138, 92][dataPl(data).getDay()],
      o = Math.round(baza * (0.84 + los() * 0.36) * (1 + ((n - i) / n) * 0.14));
    dni.push({ data, odwiedziny: o, unikalni: Math.round(o * (0.66 + los() * 0.08)), zapytania: Math.round(o * (0.032 + los() * 0.02)), rezerwacje: Math.round(o * (0.022 + los() * 0.014)) });
  }
  const suma = dni.reduce<Suma>(
    (a, d) => ({ odwiedziny: a.odwiedziny + d.odwiedziny, unikalni: a.unikalni + d.unikalni, zapytania: a.zapytania + d.zapytania, rezerwacje: a.rezerwacje + d.rezerwacje }),
    { odwiedziny: 0, unikalni: 0, zapytania: 0, rezerwacje: 0 },
  );
  const pk = 0.86 + los() * 0.16;
  const top = katalog
    .map((o) => [o, los() * (o.nowosc ? 1.6 : 1) * (o.brak ? 0.5 : 1)] as const)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([o, w], i) => {
      const v = Math.round(suma.odwiedziny * (0.34 - i * 0.045) * (0.8 + w * 0.3));
      return { id: o.id, n: o.nazwa, wyswietlenia: v, zapytania: Math.round(v * (0.05 + los() * 0.04)) };
    });
  const g = Math.round(suma.odwiedziny * 0.62),
    ot = Math.round(g * 0.48),
    kl = Math.round(ot * 0.19),
    wy = Math.round(kl * 0.58);
  const heat = [0, 1, 2, 3, 4, 5].map((r) =>
    [9, 10, 11, 12, 13, 14, 15, 16, 17].map((h) =>
      r === 5 && h >= 13
        ? 0
        : Math.round((r === 5 ? 1.4 : 1) * (2 + 6 * Math.exp(-((h - 10.5) ** 2) / 3) + 4 * Math.exp(-((h - 16) ** 2) / 2)) * (0.6 + los() * 0.8) * (n / 30) * 3),
    ),
  );
  const zr: [string, number][] = [
    ["Google", 0.44],
    ["Instagram", 0.19],
    ["Facebook", 0.12],
    ["Wejścia bezpośrednie", 0.14],
    ["Mapy Google", 0.09],
    ["Inne", 0.02],
  ];
  const ur: [string, number][] = [
    ["Telefon", 0.68],
    ["Komputer", 0.27],
    ["Tablet", 0.05],
  ];
  return {
    zakres: z,
    dni,
    suma,
    zmiana: { odwiedziny: 1 / pk - 1, unikalni: 1 / pk - 1, zapytania: 1 / (pk + 0.05) - 1, rezerwacje: 1 / (pk - 0.03) - 1 },
    zrodla: zr.map(([k, v]) => [k, Math.round(suma.odwiedziny * v * (0.9 + los() * 0.2))]),
    urzadzenia: ur.map(([k, v]) => [k, Math.round(suma.odwiedziny * v)]),
    oprawki: top,
    lejek: [
      ["Weszli do galerii", g],
      ["Otworzyli oprawkę", ot],
      ["Kliknęli „Zapytaj”", kl],
      ["Wysłali zapytanie", wy],
    ],
    konw: g ? wy / g : 0,
    konwOpis: "wejść do galerii kończy się zapytaniem",
    heat,
    czat: { rozmowy: Math.round(suma.odwiedziny * 0.045), wiadomosci: 5.4 },
    telegram: { raporty: Math.max(1, Math.round((n * 5) / 7)) },
    demo: true,
  };
}

const ob = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && Number.isFinite(+v) ? +v : 0);
const zm = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(+(v as number)) ? null : +(v as number));
const wielka = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function pary(v: unknown): [string, number][] | null {
  if (Array.isArray(v))
    return v.map((x) => {
      if (Array.isArray(x)) return [String(x[0]), num(x[1])];
      const o = ob(x);
      return [String(o.nazwa ?? o.zrodlo ?? o.name ?? o.n ?? o.klucz ?? "?"), num(o.odwiedziny ?? o.liczba ?? o.ile ?? o.wartosc ?? o.value)];
    });
  if (v && typeof v === "object") return Object.entries(v as Record<string, unknown>).map(([k, x]) => [wielka(k), num(x)]);
  return null;
}

/** dane z serwera (kształt z serwer/api/telegram.py) przez sito: czego brakuje, bierzemy z przykładu */
export function normStat(r: unknown, z: Zakres, katalog: Katalog, dzis: string): Omit<StatDane, "skad" | "t"> {
  const d = demoStat(z, katalog, dzis),
    R = ob(r);
  if (!r || R.blad) return d;
  const o: Omit<StatDane, "skad" | "t"> = { ...d, demo: !!(R.demo || R.przyklad || R.dane_przykladowe), czesciowo: false };
  const OD = ob(R.odwiedziny),
    ZA = ob(R.zapytania),
    RE = ob(R.rezerwacje),
    zd = Array.isArray(ZA.dni) ? ZA.dni : [],
    rd = Array.isArray(RE.dni) ? RE.dni : [];
  const dn = Array.isArray(OD.dni) ? OD.dni : Array.isArray(R.dni) ? R.dni : null;
  if (dn && dn.length)
    o.dni = dn.map((x, i): DzienStat => {
      if (Array.isArray(x)) return { data: String(x[0]), odwiedziny: num(x[1]), unikalni: num(x[2]), zapytania: num(zd[i]), rezerwacje: num(rd[i]) };
      const y = ob(x);
      return { data: String(y.data ?? y.d ?? ""), odwiedziny: num(y.odwiedziny ?? y.v), unikalni: num(y.unikalni ?? y.u), zapytania: num(y.zapytania ?? zd[i]), rezerwacje: num(y.rezerwacje ?? rd[i]) };
    });
  else o.czesciowo = true;
  const sm = o.dni.reduce<Suma>(
    (a, x) => ({ odwiedziny: a.odwiedziny + x.odwiedziny, unikalni: a.unikalni + x.unikalni, zapytania: a.zapytania + x.zapytania, rezerwacje: a.rezerwacje + x.rezerwacje }),
    { odwiedziny: 0, unikalni: 0, zapytania: 0, rezerwacje: 0 },
  );
  o.suma = { odwiedziny: num(OD.suma) || sm.odwiedziny, unikalni: num(OD.unikalni) || sm.unikalni, zapytania: num(ZA.suma) || sm.zapytania, rezerwacje: num(RE.suma) || sm.rezerwacje };
  o.zmiana = { odwiedziny: zm(OD.zmiana), unikalni: zm(OD.zmiana_unikalni), zapytania: zm(ZA.zmiana), rezerwacje: zm(RE.zmiana) };
  const zr = pary(R.zrodla);
  if (zr && zr.length) o.zrodla = zr;
  else o.czesciowo = true;
  const ur = pary(R.urzadzenia);
  if (ur && ur.length) o.urzadzenia = ur;
  else o.czesciowo = true;
  if (Array.isArray(R.oprawki) && R.oprawki.length) {
    const wszystkie = R.oprawki
      .map((x) => {
        const y = ob(x),
          id = String(y.id ?? y.oprawka ?? ""),
          op = katalog.find((q) => q.id === id);
        return { id, n: op ? op.nazwa : String(y.nazwa ?? y.n ?? id ?? "?"), wyswietlenia: num(y.wyswietlenia ?? y.odslony), zapytania: num(y.zapytania) };
      })
      .sort((a, b) => b.wyswietlenia - a.wyswietlenia);
    o.oprawki = wszystkie.slice(0, 6);
    const sw = wszystkie.reduce((a, x) => a + x.wyswietlenia, 0),
      sz = wszystkie.reduce((a, x) => a + x.zapytania, 0);
    if (sw) {
      o.lejek = [
        ["Wyświetlenia oprawek", sw],
        ["Zapytania o oprawki", sz || o.suma.zapytania],
        ["Rezerwacje wizyt", o.suma.rezerwacje],
      ];
      o.konw = (sz || o.suma.zapytania) / sw;
      o.konwOpis = "wyświetleń oprawki kończy się zapytaniem";
    }
  } else o.czesciowo = true;
  const hm = R.heat ?? R.heatmapa;
  const dt = Array.isArray(RE.dni_tygodnia) ? RE.dni_tygodnia.map((x) => num(x && typeof x === "object" ? ob(x).liczba : x)) : null,
    gd = Array.isArray(RE.godziny) ? RE.godziny.map((x) => num(x && typeof x === "object" ? ob(x).liczba : x)) : null;
  if (Array.isArray(hm) && Array.isArray(hm[0])) o.heat = (hm as unknown[][]).map((w) => w.map(num));
  else if (dt && gd && dt.length >= 6 && gd.length) {
    const T = dt.reduce((a, b) => a + b, 0) || 1;
    o.heat = dt.slice(0, 6).map((v, r_) => gd.map((h, c) => (r_ === 5 && 9 + c >= 13 ? 0 : Math.round(((v * h) / T) * 10) / 10)));
    o.heatSzac = true;
  } else o.czesciowo = true;
  if (R.czat != null) {
    const c = ob(R.czat);
    o.czat = typeof R.czat === "object" ? { rozmowy: num(c.rozmowy ?? c.liczba), wiadomosci: num(c.wiadomosci_srednio ?? c.wiadomosci ?? c.srednio) || d.czat.wiadomosci } : { rozmowy: num(R.czat), wiadomosci: d.czat.wiadomosci };
  }
  o.telegram = R.telegram != null ? (typeof R.telegram === "object" ? { raporty: num(ob(R.telegram).raporty ?? ob(R.telegram).wyslane) } : { raporty: num(R.telegram) }) : null;
  return o;
}

export const statM = stworzMagazyn({ cache: {} as Partial<Record<Zakres, StatDane>>, laduje: {} as Partial<Record<Zakres, boolean>> });
const obietnice: Partial<Record<Zakres, Promise<StatDane>>> = {};

export function pobierzStat(z: Zakres, katalog: Katalog, dzis: string, sila = false): Promise<StatDane> {
  const c = statM.pobierz().cache[z];
  if (c && !sila && Date.now() - c.t < 60000) return Promise.resolve(c);
  const juz = obietnice[z];
  if (juz) return juz;
  statM.ustaw((s) => ({ laduje: { ...s.laduje, [z]: true } }));
  const p = (async () => {
    let d: StatDane;
    const ac = new AbortController(),
      t = setTimeout(() => ac.abort(), 8000);
    try {
      const r = await api<unknown>(`/api/statystyki?zakres=${z}`, { sygnal: ac.signal });
      const n = normStat(r, z, katalog, dzis);
      d = { ...n, skad: n.demo ? "demo" : "serwer", t: Date.now() };
    } catch {
      d = { ...demoStat(z, katalog, dzis), skad: "brak", t: Date.now() };
    } finally {
      clearTimeout(t);
    }
    delete obietnice[z];
    statM.ustaw((s) => ({ cache: { ...s.cache, [z]: d }, laduje: { ...s.laduje, [z]: false } }));
    return d;
  })();
  obietnice[z] = p;
  return p;
}
export const zmianaProc = (d: StatDane) => d.zmiana.odwiedziny ?? 0;

/* ---- wykresy: ładne maksimum osi i gładka krzywa monotoniczna (bez przestrzeleń nad danymi) ---- */
export const niceMax = (v: number) => {
  const e = 10 ** Math.floor(Math.log10(v || 1)),
    s = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((q) => q * e >= v) ?? 10;
  return s * e;
};
export function sciezka(p: [number, number][]): string {
  const n = p.length,
    f = (v: number) => v.toFixed(1);
  if (n < 2) return "";
  const dx: number[] = [],
    m: number[] = [],
    t: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = p[i + 1][0] - p[i][0];
    m[i] = (p[i + 1][1] - p[i][1]) / (dx[i] || 1);
  }
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  let d = `M${f(p[0][0])},${f(p[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${f(p[i][0] + h)},${f(p[i][1] + t[i] * h)} ${f(p[i + 1][0] - h)},${f(p[i + 1][1] - t[i + 1] * h)} ${f(p[i + 1][0])},${f(p[i + 1][1])}`;
  }
  return d;
}
export const spark = (v: number[]) => {
  const mx = Math.max(...v),
    mn = Math.min(...v);
  return v.map((x, i) => `${i ? "L" : "M"}${((i / Math.max(1, v.length - 1)) * 100).toFixed(1)},${(22 - ((x - mn) / (mx - mn || 1)) * 20).toFixed(1)}`).join("");
};

/* ================= TELEGRAM ================= */
export type TgStan = {
  bot: string;
  token_ok?: boolean;
  polaczony: boolean;
  imie?: string | null;
  kod?: string | null;
  kod_wazny_do?: string | null;
  link?: string | null;
  polaczony_od?: string | null;
  nastepny_opis?: string | null;
};
export const tgM = stworzMagazyn({ stan: null as TgStan | null, blad: false, laduje: false, ostatnie: 0 });

function normTg(r: unknown): TgStan | null {
  const o = ob(r);
  if (!Object.keys(o).length) return null;
  const s = (v: unknown) => (typeof v === "string" && v ? v : null);
  return {
    bot: String(s(o.bot) ?? "optykdobnerbot").replace(/^@/, ""),
    token_ok: typeof o.token_ok === "boolean" ? o.token_ok : undefined,
    polaczony: o.polaczony === true,
    imie: s(o.imie),
    kod: s(o.kod),
    kod_wazny_do: s(o.kod_wazny_do),
    link: s(o.link),
    polaczony_od: s(o.polaczony_od),
    nastepny_opis: s(o.nastepny_opis),
  };
}

let tgObietnica: Promise<TgStan | null> | null = null;
export function tgStan(): Promise<TgStan | null> {
  if (tgObietnica) return tgObietnica;
  tgM.ustaw({ laduje: true });
  tgObietnica = api<unknown>("/api/telegram/stan")
    .then((r) => {
      const st = normTg(r);
      tgM.ustaw({ stan: st, blad: !st, ostatnie: Date.now() });
      return st;
    })
    .catch(() => {
      tgM.ustaw({ blad: true, ostatnie: Date.now() });
      return tgM.pobierz().stan;
    })
    .finally(() => {
      tgObietnica = null;
      tgM.ustaw({ laduje: false });
    });
  return tgObietnica;
}

const komunikat = (e: unknown) =>
  e instanceof BladZapytania ? (e.status === 404 ? "Serwer nie ma jeszcze tej funkcji." : e.status === 0 ? "Serwer nie odpowiada." : e.blad) : "Serwer nie odpowiada.";

export async function tgAkcja(co: "test" | "kod" | "rozlacz"): Promise<{ ok: true } | { blad: string }> {
  try {
    if (co === "test") {
      await api<unknown>("/api/telegram/test", { metoda: "POST", dane: {} });
      tost("Raport wysłany na Telegram");
      return { ok: true };
    }
    const r = await api<unknown>(co === "kod" ? "/api/telegram/nowy-kod" : "/api/telegram/rozlacz", { metoda: "POST", dane: {} });
    const st = normTg(r);
    if (st) tgM.ustaw({ stan: st, blad: false, ostatnie: Date.now() });
    else await tgStan();
    tost(co === "kod" ? "Nowy kod gotowy" : "Telegram rozłączony. Raporty przestaną przychodzić.");
    return { ok: true };
  } catch (e) {
    const m = komunikat(e);
    tost(co === "test" ? `Raport nie poszedł. ${m}` : m, { blad: true });
    return { blad: m };
  }
}
