import { z } from "zod";
import { cialo, limit, obsluz, tenSamOrigin } from "@/server/api";
import { urzadzenieZUA, zapiszZdarzenie, zrodloZReferera } from "@/server/zdarzenia";
import { TypZdarzenia } from "@/server/typy";
import { SALONY } from "@/lib/typy-wspolne";
import { raportPrzyOkazji } from "@/server/telegram/harmonogram";
import { upewnijSieZeDziala } from "@/server/telegram/petla";

/*
 * POST /api/zdarzenia {typ, sciezka?, sekcja?, oprawkaId?, salon?, wartosc?, jezyk?, referer?} -> 204.
 * Statystyki bez ciasteczek (src/lib/api.ts zdarzenie(), licznik odsłon <LicznikOdwiedzin/> z funkcji telegram).
 * Właściciel: funkcja telegram. Zasady:
 * - nic nie zapisujemy, gdy przeglądarka prosi o brak śledzenia (nagłówek DNT: 1 albo Sec-GPC: 1),
 * - bez IP, bez identyfikatora osoby; Referer i User-Agent zamieniamy na kategorie (zrodlo, urzadzenie),
 * - ścieżka bez parametrów i kotwicy (?a=b#x nie trafia do danych),
 * - "odslona" liczymy tylko z licznika (wartosc: wejscie | dalej | powrot); źródło tylko dla "wejscie",
 * - wizyta, zapytanie i rezerwacja zapisuje serwer przy zapisie rekordu, więc te typy z przeglądarki pomijamy
 *   (nie da się ich nabić z zewnątrz).
 */
const Dane = z.object({
  typ: TypZdarzenia,
  sciezka: z.string().max(500).optional(),
  sekcja: z.string().max(40).optional(),
  oprawkaId: z.string().max(80).regex(/^[a-z0-9-]+$/).optional(),
  salon: z.enum(SALONY).optional(),
  wartosc: z.string().max(60).optional(),
  jezyk: z.enum(["pl", "en", "it"]).optional(),
  referer: z.string().max(500).optional(),
});

export const maxDuration = 60; /* raport może wyjść po odpowiedzi (after) */

const TYLKO_SERWER = new Set(["wizyta", "zapytanie", "rezerwacja"]);
const ODSLONY = new Set(["wejscie", "dalej", "powrot"]);
const nic = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export const POST = obsluz(async (req) => {
  upewnijSieZeDziala();
  tenSamOrigin(req);
  raportPrzyOkazji(); /* Vercel: zwykły ruch pilnuje pory raportu, bo nie ma tam stałego zegara */
  if (req.headers.get("dnt") === "1" || req.headers.get("sec-gpc") === "1") return nic();
  limit(req, "zdarzenia", 120, 60_000);
  const { referer, ...d } = await cialo(req, Dane);
  if (TYLKO_SERWER.has(d.typ)) return nic();
  if (d.typ === "odslona" && !ODSLONY.has(d.wartosc ?? "")) return nic();
  const sciezka = d.sciezka ? d.sciezka.split(/[?#]/)[0].slice(0, 200) : undefined;
  const jezyk = d.jezyk ?? (sciezka?.startsWith("/en") ? "en" : sciezka?.startsWith("/it") ? "it" : "pl");
  /* nie zapisujemy wejść do panelu (to pracownicy, nie goście strony) */
  if (sciezka?.startsWith("/panel")) return nic();
  await zapiszZdarzenie({
    ...d,
    sciezka,
    jezyk,
    zrodlo: d.typ === "odslona" && d.wartosc === "wejscie" ? zrodloZReferera(referer, req.headers.get("host")) : undefined,
    urzadzenie: urzadzenieZUA(req.headers.get("user-agent")),
  });
  return nic();
});
