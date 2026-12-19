import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

/*
 * Konwencje route handlerów (src/app/api/<obszar>/.../route.ts):
 *
 *   export const POST = obsluz(async (req) => {
 *     tenSamOrigin(req);                                   // każda zmiana danych (POST/PUT/PATCH/DELETE)
 *     limit(req, "wizyty", 10, 60_000);                    // publiczne formularze: 10 na minutę z jednego adresu
 *     const ja = await requirePracownik("wizyty", "edytuje");  // tylko panel (src/server/auth.ts)
 *     const dane = await cialo(req, SchematZod);           // walidacja, polskie komunikaty
 *     ...
 *     return ok({ wizyta });                               // 200 JSON
 *   });
 *
 * Błąd: rzuć new BladApi(status, "Zdanie po polsku dla człowieka.") -> odpowiedź {blad: "..."} z tym statusem.
 * Każdy nieprzewidziany wyjątek -> 500 {blad: "Coś poszło nie tak. Spróbuj jeszcze raz."} (szczegóły tylko w logu serwera,
 * bez danych osobowych i bez sekretów).
 */
z.config(z.locales.pl());

export class BladApi extends Error {
  constructor(
    public status: number,
    public blad: string,
    public szczegoly?: Record<string, string>,
  ) {
    super(blad);
  }
}

export type OdpowiedzBledu = { blad: string; pola?: Record<string, string> };

export function ok<T>(dane: T, status = 200): NextResponse<T> {
  return NextResponse.json(dane, { status, headers: { "Cache-Control": "no-store" } });
}

export function blad(status: number, tresc: string, pola?: Record<string, string>): NextResponse<OdpowiedzBledu> {
  return NextResponse.json(pola ? { blad: tresc, pola } : { blad: tresc }, { status, headers: { "Cache-Control": "no-store" } });
}

type Handler<C> = (req: NextRequest, ctx: C) => Promise<Response>;

/** Owija handler: BladApi -> {blad}, reszta -> 500 bez szczegółów. */
export function obsluz<C>(fn: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof BladApi) return blad(e.status, e.blad, e.szczegoly);
      /* redirect()/notFound() z next/navigation rzucają specjalne błędy: przepuszczamy je */
      if (e && typeof e === "object" && "digest" in e) throw e;
      console.error(`[api] ${req.method} ${req.nextUrl.pathname}:`, e instanceof Error ? e.message : e);
      return blad(500, "Coś poszło nie tak. Spróbuj jeszcze raz.");
    }
  };
}

/** Ciało JSON zwalidowane schematem zod. Zły JSON albo pola -> 400 {blad, pola}. */
export async function cialo<S extends z.ZodType>(req: Request, schemat: S): Promise<z.infer<S>> {
  let surowe: unknown;
  try {
    const tekst = await req.text();
    if (tekst.length > 100_000) throw new BladApi(413, "Za dużo danych w jednym zapytaniu.");
    surowe = tekst ? JSON.parse(tekst) : {};
  } catch (e) {
    if (e instanceof BladApi) throw e;
    throw new BladApi(400, "Nieprawidłowe dane zapytania.");
  }
  return sprawdz(surowe, schemat);
}

/** Parametry z adresu (?zakres=7d) zwalidowane schematem. */
export function parametry<S extends z.ZodType>(req: NextRequest, schemat: S): z.infer<S> {
  return sprawdz(Object.fromEntries(req.nextUrl.searchParams), schemat);
}

export function sprawdz<S extends z.ZodType>(dane: unknown, schemat: S): z.infer<S> {
  const w = schemat.safeParse(dane);
  if (w.success) return w.data;
  const pola: Record<string, string> = {};
  for (const i of w.error.issues) {
    const k = i.path.join(".") || "_";
    if (!pola[k]) pola[k] = i.message;
  }
  const pierwszy = w.error.issues[0];
  throw new BladApi(400, pierwszy ? pierwszy.message : "Sprawdź wpisane dane.", pola);
}

/** Zmiany danych tylko z tej samej strony (ochrona przed CSRF obok ciasteczka SameSite=Lax). */
export function tenSamOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (origin) {
    let o: URL;
    try {
      o = new URL(origin);
    } catch {
      throw new BladApi(403, "Zapytanie z innej strony zostało odrzucone.");
    }
    if (o.host !== host) throw new BladApi(403, "Zapytanie z innej strony zostało odrzucone.");
    return;
  }
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") throw new BladApi(403, "Zapytanie z innej strony zostało odrzucone.");
}

/* ---------- limit zapytań w pamięci procesu (okno przesuwne) ---------- */
type Okno = Map<string, number[]>;
const g = globalThis as typeof globalThis & { __dobnerLimity?: Okno };
const limity: Okno = (g.__dobnerLimity ??= new Map());

/** Adres klienta tylko do limitu w pamięci; nigdzie go nie zapisujemy. */
function adres(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "lokalnie";
}

/** Najwyżej `ile` zapytań na `oknoMs` z jednego adresu dla danego klucza, inaczej 429. */
export function limit(req: NextRequest, klucz: string, ile: number, oknoMs: number) {
  const k = `${klucz}:${adres(req)}`;
  const teraz = Date.now();
  const lista = (limity.get(k) ?? []).filter((t) => teraz - t < oknoMs);
  if (lista.length >= ile) {
    limity.set(k, lista);
    throw new BladApi(429, "Za dużo prób naraz. Odczekaj chwilę i spróbuj ponownie.");
  }
  lista.push(teraz);
  limity.set(k, lista);
  if (limity.size > 5000) {
    for (const [kk, v] of limity) if (!v.some((t) => teraz - t < 3_600_000)) limity.delete(kk);
  }
}
