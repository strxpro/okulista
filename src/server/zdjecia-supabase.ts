/*
 * Zdjęcia oprawek w Supabase Storage (koszyk "oprawki", publiczny do odczytu). Koszyk zakładamy sami przy pierwszym
 * zapisie w instancji (idempotentnie: "już istnieje" to nie błąd). Klucz serwerowy jest tylko w process.env i w
 * nagłówkach zapytań, nigdy w logach, błędach ani kodzie klienta. Odczyt idzie przez publiczny adres koszyka, a stronie
 * oddaje go nasza trasa /api/zdjecia/<plik> (ta sama domena, długa pamięć podręczna).
 * Plik ma wyłącznie wbudowane API (fetch), więc da się go sprawdzić samym Node na atrapie Storage.
 */
export type MagazynZdjec = {
  zapisz(nazwa: string, dane: Uint8Array, typ: string): Promise<void>;
  czytaj(nazwa: string): Promise<Uint8Array | null>;
  usun(nazwy: string[]): Promise<void>;
  /**
   * Tylko odczyt, do /api/zdrowie: "ok" = koszyk jest, "brakKoszyka" = Storage odpowiada, a koszyka jeszcze nie ma
   * (powstaje przy pierwszym zdjęciu), "blad" = Storage nie odpowiada albo odmawia (zły klucz). Niczego nie zakłada.
   */
  sprawdz(ms?: number): Promise<"ok" | "brakKoszyka" | "blad">;
};

type Opcje = { url: string; klucz: string; koszyk?: string; limitMs?: number };

export function zdjeciaSupabase(o: Opcje): MagazynZdjec {
  const baza = `${o.url.trim().replace(/\/+$/, "")}/storage/v1`;
  const klucz = o.klucz.trim();
  const koszyk = o.koszyk ?? "oprawki";
  const ms = o.limitMs ?? 15_000;
  let gotowy: Promise<void> | null = null;
  const naglowki = (extra: Record<string, string> = {}) => ({ apikey: klucz, Authorization: `Bearer ${klucz}`, ...extra });

  /* tylko status i kod błędu Storage, nigdy adres z kluczem ani treść zapytania */
  async function blad(co: string, r: Response): Promise<Error> {
    let kod = "";
    try {
      const j = (await r.json()) as { error?: unknown; statusCode?: unknown };
      kod = String(j.error ?? j.statusCode ?? "").slice(0, 40);
    } catch {
      /* bez JSON */
    }
    return new Error(`Storage ${co}: ${r.status} ${kod}`.trim());
  }

  async function zalozKoszyk(): Promise<void> {
    const r = await fetch(`${baza}/bucket`, {
      method: "POST",
      headers: naglowki({ "Content-Type": "application/json" }),
      body: JSON.stringify({ id: koszyk, name: koszyk, public: true, file_size_limit: 6 * 1024 * 1024, allowed_mime_types: ["image/webp", "image/jpeg"] }),
      signal: AbortSignal.timeout(ms),
    });
    if (r.ok) return;
    const tekst = await r.text().catch(() => "");
    /* Supabase zwraca 400 albo 409 z "already exists" / "Duplicate", gdy koszyk jest */
    if (r.status === 409 || /already exists|duplicate/i.test(tekst)) return;
    throw new Error(`Storage koszyk: ${r.status}`);
  }

  const zapewnijKoszyk = () => {
    gotowy ??= zalozKoszyk().catch((e) => {
      gotowy = null;
      throw e;
    });
    return gotowy;
  };

  const adres = (nazwa: string) => `${baza}/object/${koszyk}/${encodeURIComponent(nazwa)}`;

  return {
    async zapisz(nazwa, dane, typ) {
      await zapewnijKoszyk();
      for (let proba = 0; ; proba++) {
        const r = await fetch(adres(nazwa), {
          method: "POST",
          headers: naglowki({ "Content-Type": typ, "x-upsert": "true", "cache-control": "max-age=31536000" }),
          body: new Blob([dane as Uint8Array<ArrayBuffer>], { type: typ }),
          signal: AbortSignal.timeout(ms),
        });
        if (r.ok) return;
        /* koszyk mógł zniknąć (ręcznie usunięty): zakładamy jeszcze raz i ponawiamy raz */
        if (proba === 0 && (r.status === 404 || r.status === 400)) {
          gotowy = null;
          await zapewnijKoszyk();
          continue;
        }
        throw await blad("zapis", r);
      }
    },

    async czytaj(nazwa) {
      const r = await fetch(`${baza}/object/public/${koszyk}/${encodeURIComponent(nazwa)}`, { headers: naglowki(), signal: AbortSignal.timeout(ms), cache: "no-store" });
      if (r.status === 404 || r.status === 400) return null;
      if (!r.ok) throw await blad("odczyt", r);
      return new Uint8Array(await r.arrayBuffer());
    },

    async usun(nazwy) {
      if (!nazwy.length) return;
      const r = await fetch(`${baza}/object/${koszyk}`, {
        method: "DELETE",
        headers: naglowki({ "Content-Type": "application/json" }),
        body: JSON.stringify({ prefixes: nazwy }),
        signal: AbortSignal.timeout(ms),
      });
      if (!r.ok && r.status !== 404) throw await blad("usuwanie", r);
    },

    async sprawdz(limit = 3000) {
      try {
        const r = await fetch(`${baza}/bucket/${koszyk}`, { headers: naglowki(), signal: AbortSignal.timeout(limit), cache: "no-store" });
        if (r.ok) return "ok";
        const tekst = await r.text().catch(() => "");
        /* Supabase: 404 albo 400 z "not found", gdy koszyka nie ma */
        return r.status === 404 || (r.status === 400 && /not.?found/i.test(tekst)) ? "brakKoszyka" : "blad";
      } catch {
        return "blad";
      }
    },
  };
}
