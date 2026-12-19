import "server-only";
import { z } from "zod";
import { log, sen } from "./wspolne";

/*
 * Groq dla bota: zamiana zdania właściciela ("kryształ za 690, w sobotę zamknięte") na listę zmian w JSON.
 * Klucz GROQ_API_KEY tylko z process.env, nigdy w logach. Do Groq idzie wyłącznie tekst właściciela (wcześniej
 * sprawdzony: bez danych o zdrowiu) i katalog nazw produktów. Żadnych danych klientów.
 * Wynik zawsze sprawdza zod w zmiany.ts; Groq tylko proponuje, zapis robi kod po "Zatwierdź".
 */
const API_GROQ = "https://api.groq.com/openai/v1";
/**
 * Testy na komputerze: GROQ_API_ADRES=http://127.0.0.1:<port> kieruje Groq do lokalnej atrapy (np. limit 429 na
 * życzenie). Na Vercelu zmienna jest pomijana; inny adres niż własny komputer też (klucz nie wyjdzie na cudzy serwer).
 */
function api(): string {
  const a = process.env.GROQ_API_ADRES?.trim();
  if (!a || process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) return API_GROQ;
  return /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(a) ? a : API_GROQ;
}
const MODELE = ["openai/gpt-oss-120b", "llama-3.3-70b-versatile", "moonshotai/kimi-k2-instruct-0905", "openai/gpt-oss-20b"];
const gl = globalThis as typeof globalThis & {
  __dobnerTgGroq?: { kara: Map<string, number> };
  __dobnerTgWizja?: { model: { id: string; rozumuje: boolean } | null; kiedy: number; kolejka?: Promise<unknown>; limitDo?: number };
};
const stan = (gl.__dobnerTgGroq ??= { kara: new Map() });

/** Klucz Groq ustawiony (po obcięciu spacji: " " w ustawieniach Vercela to brak klucza). Ta sama funkcja w /api/zdrowie. */
export const kluczGroq = () => process.env.GROQ_API_KEY?.trim() ?? "";
export const maKluczGroq = () => !!kluczGroq();

const Odp = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string().nullable().optional() }) })).min(1) });

/** Zwraca obiekt JSON z odpowiedzi modelu albo null (brak klucza, limit, błąd sieci, zły JSON). */
export async function groqJson(system: string, tekst: string, ms = 20_000): Promise<unknown> {
  if (!maKluczGroq()) return null;
  const koniec = Date.now() + ms;
  const t = Date.now();
  const kolejka = MODELE.filter((m) => (stan.kara.get(m) ?? 0) < t);
  for (const model of kolejka.length ? kolejka : MODELE.slice(0, 1)) {
    const zostalo = koniec - Date.now();
    if (zostalo < 3000) break;
    const cialo: Record<string, unknown> = {
      model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: tekst.slice(0, 1200) },
      ],
      temperature: 0,
      max_completion_tokens: 700,
      response_format: { type: "json_object" },
    };
    if (model.includes("gpt-oss")) cialo.reasoning_effort = "low";
    const t0 = Date.now();
    try {
      const r = await fetch(`${api()}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${kluczGroq()}`,
          "Content-Type": "application/json",
          "User-Agent": "dobner-strona/1.0",
        },
        body: JSON.stringify(cialo),
        signal: AbortSignal.timeout(Math.min(15_000, zostalo)),
        cache: "no-store",
      });
      if (!r.ok) {
        log("groq", model, "HTTP", r.status);
        if (r.status === 401 || r.status === 403) return null;
        stan.kara.set(model, Date.now() + (r.status === 429 ? 30_000 : r.status === 404 ? 6 * 3600_000 : 20_000));
        continue;
      }
      const tresc = Odp.parse(await r.json()).choices[0].message.content ?? "";
      const json = tresc.slice(tresc.indexOf("{"), tresc.lastIndexOf("}") + 1);
      const wynik: unknown = JSON.parse(json);
      log("groq", model, `${Date.now() - t0}ms`);
      return wynik;
    } catch (e) {
      log("groq", model, e instanceof Error ? e.name : "?");
      stan.kara.set(model, Date.now() + 15_000);
    }
  }
  return null;
}

/* ---------- model wizyjny (zdjęcia oprawek) ---------- */
/*
 * Lista modeli Groq zmienia się (stare znikają), więc model do zdjęć wybieramy z GET /models: aktywny i z "image" w
 * input_modalities. Wynik pamiętamy 6 h (brak modelu albo błąd: 5 min). Brak klucza albo modelu = bez rozpoznania,
 * karta pyta wtedy przyciskami. Do modelu idzie wyłącznie zdjęcie oprawki i podpis właściciela.
 */
const ModelGroq = z.object({
  id: z.string(),
  active: z.boolean().optional(),
  input_modalities: z.array(z.string()).optional(),
  supported_features: z.array(z.string()).optional(),
});
const ListaModeli = z.object({ data: z.array(ModelGroq) });
const PREFEROWANE = [/llama-4-maverick/, /llama-4-scout/, /qwen/, /vision|vl\b/];
type ModelWizyjny = { id: string; rozumuje: boolean };
const wizja = (gl.__dobnerTgWizja ??= { model: null, kiedy: 0 });

export async function modelWizyjny(): Promise<ModelWizyjny | null> {
  if (!maKluczGroq()) return null;
  if (Date.now() - wizja.kiedy < (wizja.model ? 6 * 3600_000 : 5 * 60_000)) return wizja.model;
  let model: ModelWizyjny | null = null;
  try {
    const r = await fetch(`${api()}/models`, {
      headers: { Authorization: `Bearer ${kluczGroq()}`, "User-Agent": "dobner-strona/1.0" },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    if (r.ok) {
      const lista = ListaModeli.parse(await r.json()).data.filter((m) => m.active !== false && m.input_modalities?.includes("image"));
      const ocena = (id: string) => {
        const i = PREFEROWANE.findIndex((p) => p.test(id));
        return i < 0 ? PREFEROWANE.length : i;
      };
      const naj = lista.sort((a, b) => ocena(a.id) - ocena(b.id))[0];
      if (naj) model = { id: naj.id, rozumuje: !!naj.supported_features?.includes("reasoning") };
    } else log("groq models HTTP", r.status);
  } catch (e) {
    log("groq models", e instanceof Error ? e.name : "?");
  }
  wizja.model = model;
  wizja.kiedy = Date.now();
  if (model) log("groq wizja", model.id);
  return model;
}

/**
 * Wynik modelu wizyjnego: JSON albo powód braku. "limit" = Groq kazał zwolnić (429) albo kolejka była za długa; sek =
 * po ilu sekundach warto spróbować jeszcze raz (karta powstaje bez rozpoznania i ponawia raz w tle).
 */
export type WynikWizji = { json: unknown } | { brak: "limit"; sek: number } | { brak: "inne" };

/**
 * Zdjęcie (JPEG) + tekst -> JSON od modelu wizyjnego. Wywołania idą PO KOLEI (kolejka w procesie): kilka zdjęć
 * wysłanych co parę sekund nie trafia naraz w limit tokenów na minutę. Po 429 z długim retry-after kolejne zdjęcia
 * do tej chwili nie pytają Groq wcale (od razu "limit"), więc nie przedłużają kary.
 */
export async function groqObraz(system: string, tekst: string, jpeg: Uint8Array, ms = 25_000): Promise<WynikWizji> {
  const start = Date.now();
  const poprzednia = wizja.kolejka ?? Promise.resolve();
  let zwolnij!: () => void;
  const moja = new Promise<void>((r) => (zwolnij = r));
  wizja.kolejka = poprzednia.then(() => moja);
  try {
    /* czekamy na poprzednie zdjęcie najwyżej połowę czasu; dłużej = traktujemy jak limit (ponowienie w tle) */
    const naCzas = await Promise.race([poprzednia.then(() => true), sen(Math.min(ms / 2, 15_000)).then(() => false)]);
    if (!naCzas) return { brak: "limit", sek: 8 };
    return await obrazTeraz(system, tekst, jpeg, ms - (Date.now() - start));
  } finally {
    zwolnij();
  }
}

async function obrazTeraz(system: string, tekst: string, jpeg: Uint8Array, ms: number): Promise<WynikWizji> {
  const kara = (wizja.limitDo ?? 0) - Date.now();
  if (kara > 0) return { brak: "limit", sek: Math.ceil(kara / 1000) };
  const m = await modelWizyjny();
  if (!m) return { brak: "inne" };
  const koniec = Date.now() + ms;
  /* próby: z krótkim myśleniem, bez parametru (400), po limicie minutowym (429 z krótkim retry-after) jeszcze raz */
  const proby: boolean[] = m.rozumuje ? [true, false] : [false];
  let poLimicie = false;
  for (let i = 0; i < proby.length; i++) {
    const zRozumowaniem = proby[i];
    const zostalo = koniec - Date.now();
    if (zostalo < 3000) break;
    const cialo: Record<string, unknown> = {
      model: m.id,
      messages: [
        { role: "system", content: system },
        {
          role: "user",
          content: [
            { type: "text", text: tekst.slice(0, 1200) },
            { type: "image_url", image_url: { url: `data:image/jpeg;base64,${Buffer.from(jpeg).toString("base64")}` } },
          ],
        },
      ],
      temperature: 0.2,
      /* JSON karty mieści się w ~400 tokenach; mniejszy zapas = mniej rezerwowanych tokenów w limicie na minutę */
      max_completion_tokens: 700,
      response_format: { type: "json_object" },
    };
    /* bez długiego myślenia: odpowiedź w 1-3 s; gdy model nie zna parametru (400), druga próba bez niego */
    if (zRozumowaniem) cialo.reasoning_effort = m.id.includes("gpt-oss") ? "low" : "none";
    const t0 = Date.now();
    try {
      const r = await fetch(`${api()}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${kluczGroq()}`, "Content-Type": "application/json", "User-Agent": "dobner-strona/1.0" },
        body: JSON.stringify(cialo),
        signal: AbortSignal.timeout(Math.min(20_000, zostalo)),
        cache: "no-store",
      });
      if (!r.ok) {
        const czekaj = Number(r.headers.get("retry-after") ?? "");
        log("groq wizja", m.id, "HTTP", r.status, ...(r.status === 429 ? [`retry-after ${Number.isFinite(czekaj) ? czekaj : "?"}`] : []));
        if (r.status === 400 && zRozumowaniem) continue;
        if (r.status === 429) {
          const sek = Number.isFinite(czekaj) && czekaj > 0 ? Math.min(120, Math.ceil(czekaj)) : 10;
          if (!poLimicie && sek <= 8 && koniec - Date.now() > sek * 1000 + 4000) {
            poLimicie = true;
            await sen(sek * 1000);
            proby.splice(i + 1, 0, zRozumowaniem);
            continue;
          }
          wizja.limitDo = Date.now() + sek * 1000;
          return { brak: "limit", sek };
        }
        if (r.status === 404) wizja.kiedy = 0; /* model zniknął: następnym razem lista od nowa */
        return { brak: "inne" };
      }
      const tresc = Odp.parse(await r.json()).choices[0].message.content ?? "";
      const wynik: unknown = JSON.parse(tresc.slice(tresc.indexOf("{"), tresc.lastIndexOf("}") + 1));
      log("groq wizja", m.id, `${Date.now() - t0}ms`);
      return { json: wynik };
    } catch (e) {
      log("groq wizja", m.id, e instanceof Error ? e.name : "?");
      return { brak: "inne" };
    }
  }
  return { brak: "inne" };
}
