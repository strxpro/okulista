/*
 * Klient API dla komponentów przeglądarki. Zawsze JSON, zawsze ta sama strona (ciasteczko sesji panelu idzie samo).
 *
 *   const { wizyta } = await api<{ wizyta: Wizyta }>("/api/wizyty", { metoda: "POST", dane: { ... } });
 *
 * Błąd serwera ({blad, pola}) rzuca BladZapytania z polskim komunikatem gotowym do pokazania człowiekowi.
 * Brak sieci -> BladZapytania(0, "Brak połączenia...").
 */
export class BladZapytania extends Error {
  constructor(
    public status: number,
    public blad: string,
    public pola?: Record<string, string>,
  ) {
    super(blad);
  }
}

export type OpcjeApi = {
  metoda?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  dane?: unknown;
  sygnal?: AbortSignal;
};

export async function api<T>(adres: string, o: OpcjeApi = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(adres, {
      method: o.metoda ?? (o.dane === undefined ? "GET" : "POST"),
      headers: o.dane === undefined ? { Accept: "application/json" } : { "Content-Type": "application/json", Accept: "application/json" },
      body: o.dane === undefined ? undefined : JSON.stringify(o.dane),
      credentials: "same-origin",
      cache: "no-store",
      signal: o.sygnal,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new BladZapytania(0, "Brak połączenia. Sprawdź internet i spróbuj ponownie.");
  }
  let json: unknown = null;
  try {
    json = await r.json();
  } catch {
    json = null;
  }
  if (!r.ok) {
    const b = json as { blad?: string; pola?: Record<string, string> } | null;
    throw new BladZapytania(r.status, b?.blad || "Coś poszło nie tak. Spróbuj jeszcze raz.", b?.pola);
  }
  return json as T;
}

/**
 * Zdarzenie statystyk (bez ciasteczek, bez identyfikatora osoby). Nie blokuje strony i nie zgłasza błędów.
 * zdarzenie("oprawka", { oprawkaId: "kocie" })
 */
export function zdarzenie(
  typ: string,
  dane: { sekcja?: string; oprawkaId?: string; salon?: string; wartosc?: string; jezyk?: string } = {},
) {
  if (typeof window === "undefined") return;
  const cialo = JSON.stringify({ typ, sciezka: location.pathname, referer: document.referrer || undefined, ...dane });
  try {
    if (navigator.sendBeacon) {
      navigator.sendBeacon("/api/zdarzenia", new Blob([cialo], { type: "application/json" }));
      return;
    }
  } catch {
    /* zapasowo fetch niżej */
  }
  void fetch("/api/zdarzenia", { method: "POST", body: cialo, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
}
