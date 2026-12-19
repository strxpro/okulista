import { TZDate } from "@date-fns/tz";
import type { DzienWolny, Salon, Ustawienia } from "@/server/typy";
import { godzinyWDniu } from "@/lib/godziny";
import { dataPl, dodajDni, dzienTygodnia, minuty } from "@/lib/czas";
import { DLUGOSC_WIZYTY_MIN, GODZINY_WIZYT, STREFA, type SalonId } from "@/lib/typy-wspolne";

/* Czyste pomocnicze panelu (serwer i przeglądarka): odmiana, kwoty, daty po polsku, sloty wizyt. */

/** odm(2, "wizyta", "wizyty", "wizyt") -> "wizyty" */
export function odm(n: number, jeden: string, kilka: string, wiele: string): string {
  const a = Math.abs(n),
    d = a % 10,
    s = a % 100;
  if (a === 1) return jeden;
  if (d >= 2 && d <= 4 && (s < 12 || s > 14)) return kilka;
  return wiele;
}

export const fmt = (n: number) => Math.round(n).toLocaleString("pl-PL").replace(/\s/g, " ");
export const zl = (n: number) => `${fmt(n)} zł`;
export const proc = (v: number, c = 0) => (v * 100).toFixed(c).replace(".", ",") + "%";
export const p2 = (n: number | string) => String(n).padStart(2, "0");

export const NAZWA_SALONU: Record<SalonId, string> = { skoczow: "Skoczów", wapienica: "Bielsko-Biała" };
export const LITERA_SALONU: Record<SalonId, string> = { skoczow: "S", wapienica: "B" };

const DNI = ["poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota", "niedziela"];
const DKR = ["pn", "wt", "śr", "czw", "pt", "sob", "nd"];
const MIES = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"];
export const wielka = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "2026-12-15" -> "wtorek, 15 grudnia" */
export function dlugi(data: string): string {
  const d = dataPl(data);
  return `${DNI[dzienTygodnia(data) - 1]}, ${d.getDate()} ${MIES[d.getMonth()]}`;
}
export const nazwaDnia = (data: string) => DNI[dzienTygodnia(data) - 1];
export const krotkiDzien = (data: string) => DKR[dzienTygodnia(data) - 1];

/** "Dziś", "Jutro" albo "czw 17.12" */
export function dzienTxt(data: string, dzis: string): string {
  if (data === dzis) return "Dziś";
  if (data === dodajDni(dzis, 1)) return "Jutro";
  const d = dataPl(data);
  return `${krotkiDzien(data)} ${d.getDate()}.${p2(d.getMonth() + 1)}`;
}

/** data "YYYY-MM-DD" i minuty od północy w Polsce dla znacznika czasu (ms) */
export function wPolsce(ms: number): { data: string; min: number; godz: number } {
  const t = new TZDate(ms, STREFA);
  return { data: `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`, min: t.getHours() * 60 + t.getMinutes(), godz: t.getHours() };
}

/** "3 dni temu", "przed chwilą" */
export function temu(iso: string, teraz: number): string {
  const m = Math.round((teraz - Date.parse(iso)) / 60000);
  if (m < 1) return "przed chwilą";
  if (m < 60) return `${m} min temu`;
  if (m < 1440) return `${Math.round(m / 60)} godz. temu`;
  const d = Math.round(m / 1440);
  return `${d} ${odm(d, "dzień", "dni", "dni")} temu`;
}

/** sloty wizyt danego dnia w salonie (puste = zamknięte) */
export function slotyDnia(salon: Salon | undefined, data: string, wolne: readonly DzienWolny[], ust: Pick<Ustawienia, "sobotaSkoczow">): string[] {
  if (!salon) return [];
  const { godziny } = godzinyWDniu(salon, data, wolne, ust);
  if (!godziny) return [];
  const od = minuty(godziny.od),
    doo = minuty(godziny.do);
  return GODZINY_WIZYT.filter((g) => minuty(g) >= od && minuty(g) + DLUGOSC_WIZYTY_MIN <= doo);
}

export const AKTYWNA = (s: string) => s !== "odwolana";
