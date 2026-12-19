import { dataPl, dzienTygodnia } from "@/lib/czas";
import { LOCALE, type Jezyk } from "@/i18n/jezyki";

/*
 * Formatowanie dla wizyty, soczewek, salonów i kontaktu. Czyste funkcje (serwer i przeglądarka).
 */

/** Same cyfry numeru (bez +48 dla polskich numerów 11-cyfrowych). */
export function cyfryTelefonu(t: string): string {
  const c = t.replace(/\D/g, "");
  return c.length === 11 && c.startsWith("48") ? c.slice(2) : c;
}

/** Czy numer wygląda na prawdziwy: 9 cyfr (Polska) albo 10 do 15 z +. */
export function telefonPoprawny(t: string): boolean {
  const s = t.trim();
  if (!/^[+\d\s().-]+$/.test(s)) return false;
  const c = s.replace(/\D/g, "");
  return c.length >= 9 && c.length <= 15;
}

/** Ładny zapis do magazynu: "601 204 118", "+48 601 204 118" zostaje "601 204 118", obcy numer "+44 7700 900123" bez zmian. */
export function telefonLadny(t: string): string {
  const s = t.trim();
  const c = s.replace(/\D/g, "");
  const pl = c.length === 9 ? c : c.length === 11 && c.startsWith("48") ? c.slice(2) : null;
  if (pl) return `${pl.slice(0, 3)} ${pl.slice(3, 6)} ${pl.slice(6)}`;
  return (s.startsWith("+") ? "+" : "") + c;
}

/** "512 008 869" -> "tel:+48512008869" */
export function telHref(t: string): string {
  const c = t.replace(/\D/g, "");
  return `tel:${c.length === 9 ? "+48" + c : "+" + c}`;
}

export function emailPoprawny(e: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());
}

/* ---------- daty ---------- */
const formaty = new Map<string, Intl.DateTimeFormat>();
function fmt(jezyk: Jezyk, o: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const k = jezyk + JSON.stringify(o);
  let f = formaty.get(k);
  if (!f) {
    f = new Intl.DateTimeFormat(LOCALE[jezyk], { ...o, timeZone: "Europe/Warsaw" });
    formaty.set(k, f);
  }
  return f;
}

const wielka = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Skróty dni jak w rozpisce: pn. wt. śr. czw. pt. sob. nd. (1 = poniedziałek) */
const SKROTY_PL = ["pn.", "wt.", "śr.", "czw.", "pt.", "sob.", "nd."];

/** "wt." / "Tue" / "mar" */
export function dzienKrotki(data: string, jezyk: Jezyk): string {
  if (jezyk === "pl") return SKROTY_PL[dzienTygodnia(data) - 1];
  return fmt(jezyk, { weekday: "short" }).format(dataPl(data));
}

/** Nagłówek kolumny kalendarza (1 = poniedziałek): "pn" / "Mon" / "lun" */
export function naglowekDnia(dt: number, jezyk: Jezyk): string {
  if (jezyk === "pl") return SKROTY_PL[dt - 1].replace(".", "");
  /* 2024-01-01 to poniedziałek */
  return fmt(jezyk, { weekday: "short" }).format(dataPl(`2024-01-0${dt}`));
}

/** "16.12" */
export function dzienMiesiac(data: string): string {
  const [, m, d] = data.split("-");
  return `${Number(d)}.${m}`;
}

/** "wtorek, 16 grudnia" / "Wednesday 16 December" / "mercoledì 16 dicembre" */
export function dataDluga(data: string, jezyk: Jezyk): string {
  return fmt(jezyk, { weekday: "long", day: "numeric", month: "long" }).format(dataPl(data));
}

/** "Wtorek, 16 grudnia" */
export function dataDlugaWielka(data: string, jezyk: Jezyk): string {
  return wielka(dataDluga(data, jezyk));
}

/** "16 grudnia" / "16 December" */
export function dataBezDnia(data: string, jezyk: Jezyk): string {
  return fmt(jezyk, { day: "numeric", month: "long" }).format(dataPl(data));
}

/** "16 grudnia 2026" / "16 December 2026", nie łamie się między wierszami */
export function dataZRokiem(data: string, jezyk: Jezyk): string {
  return fmt(jezyk, { day: "numeric", month: "long", year: "numeric" }).format(dataPl(data)).replace(/ /g, "\u00a0");
}

/** "Grudzień 2026" (miesiąc z datą "YYYY-MM-01") */
export function nazwaMiesiaca(miesiac: string, jezyk: Jezyk): string {
  return wielka(fmt(jezyk, { month: "long", year: "numeric" }).format(dataPl(miesiac)));
}

/** Skrót do powiadomień: "śr. 17.12" */
export function skrotDnia(data: string): string {
  return `${SKROTY_PL[dzienTygodnia(data) - 1]} ${dzienMiesiac(data)}`;
}

/** "9:00" -> "09:00" (format w danych salonu) i odwrotnie do wyświetlania: "09:00" -> "9:00" */
export function godzinaKrotka(g: string): string {
  return g.replace(/^0(\d)/, "$1");
}

/** Moc szkła w zapisie z rozpiski: +1,25 / −2,50 / 0,00 (prawdziwy minus); po angielsku z kropką */
export function moc(v: number, jezyk?: Jezyk): string {
  const liczba = Math.abs(v).toFixed(2);
  return (v > 0 ? "+" : v < 0 ? "−" : "") + (jezyk === "en" ? liczba : liczba.replace(".", ","));
}

/** Moc do API: "-1,25" / "+0,50" / "0,00" (zwykły łącznik, schemat Moc w typy.ts) */
export function mocDoApi(v: number): string {
  return (v > 0 ? "+" : v < 0 ? "-" : "") + Math.abs(v).toFixed(2).replace(".", ",");
}

/** Lista z "i" na końcu: "Kocie oko, Panto i Lotnicze" */
export function lacz(a: string[], i: string): string {
  return a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} ${i} ${a[a.length - 1]}`;
}
