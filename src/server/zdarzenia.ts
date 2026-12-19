import "server-only";
import { znacznik } from "@/lib/czas";
import { baza } from "./baza";
import type { Zdarzenie } from "./typy";

/*
 * Statystyki bez ciasteczek: zapisujemy pojedyncze zdarzenia bez żadnego identyfikatora osoby
 * (bez IP, bez ciasteczek, bez localStorage, bez odcisku przeglądarki). Liczymy odsłony i działania, nie ludzi.
 * Źródło wizyty zapisujemy tylko jako kategorię (google, mapy, wprost, ...), urządzenie jako telefon/komputer/tablet.
 * Panel i raport Telegram pokazują wyłącznie sumy.
 */
const MAKS_ZDARZEN = 50_000;

export async function zapiszZdarzenie(z: Omit<Zdarzenie, "t"> & { t?: string }): Promise<void> {
  const pelne: Zdarzenie = { ...z, t: z.t ?? znacznik() };
  await baza.zmien("zdarzenia", (lista) => {
    lista.push(pelne);
    if (lista.length > MAKS_ZDARZEN) lista.splice(0, lista.length - MAKS_ZDARZEN);
  });
}

/** Kategoria źródła z nagłówka Referer (sam host, reszta adresu jest odrzucana). */
export function zrodloZReferera(referer: string | null | undefined, wlasnyHost?: string | null): Zdarzenie["zrodlo"] {
  if (!referer) return "wprost";
  let host = "";
  try {
    host = new URL(referer).hostname.replace(/^www\./, "");
  } catch {
    return "inne";
  }
  if (wlasnyHost && host === wlasnyHost.split(":")[0]) return "wprost";
  if (/(^|\.)maps\.google\.|(^|\.)google\.[a-z.]+$/.test(host) && /maps/.test(referer)) return "mapy";
  if (/(^|\.)google\./.test(host)) return "google";
  if (/(^|\.)(facebook|fb)\.com$|(^|\.)m\.facebook\.com$/.test(host)) return "facebook";
  if (/(^|\.)instagram\.com$/.test(host)) return "instagram";
  return "inne";
}

/** Rodzaj urządzenia z User-Agent (tylko kategoria, samego UA nie zapisujemy). */
export function urzadzenieZUA(ua: string | null | undefined): Zdarzenie["urzadzenie"] {
  if (!ua) return "komputer";
  if (/iPad|Tablet|(Android(?!.*Mobile))/i.test(ua)) return "tablet";
  if (/Mobi|iPhone|Android/i.test(ua)) return "telefon";
  return "komputer";
}
