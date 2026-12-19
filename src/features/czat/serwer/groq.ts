import "server-only";
import { z } from "zod";
import { BladApi } from "@/server/api";
import type { OdpowiedzCzatu, OpisNarzedzia, WiadomoscCzatu, WywolanieNarzedzia } from "../wspolne";

/*
 * Groq (API zgodne z OpenAI). Przeniesione z serwer/api/czat.py:
 * - model wybieramy z listy GET /models według preferencji (najpierw modele, które pewnie wołają narzędzia i dobrze
 *   piszą po polsku), lista pamiętana 6 godzin, z karą dla modelu, który zwrócił limit albo błąd narzędzi,
 * - kolejka zapasowych modeli, łączny czas najwyżej ~40 s (przeglądarka czeka 45 s),
 * - wywołania narzędzi pisane tekstem ("[pokaz_oprawki ids=...]") zamieniamy na prawdziwe tool_calls,
 * - w dzienniku tylko tryb, model, czas i rodzaj odpowiedzi. Nigdy treść wiadomości ani klucz.
 * Klucz GROQ_API_KEY czytamy tylko tu, z process.env (wczytuje go next.config.ts z F:\OKULISTA\.env).
 */
const API = "https://api.groq.com/openai/v1";
const PREF = [
  /kimi-k2/,
  /gpt-oss-120b/,
  /qwen\d?[.\d]*-\d{2,3}b/,
  /llama-3\.3-70b/,
  /llama-4-maverick/,
  /gpt-oss-20b/,
  /llama-4-scout/,
  /8b-instant/,
];
const PREF_STALE = ["openai/gpt-oss-120b", "moonshotai/kimi-k2-instruct-0905", "llama-3.3-70b-versatile", "openai/gpt-oss-20b"];
const ZAKAZ = /whisper|tts|guard|playai|orpheus|distil|compound|allam|embed|vision|audio|saba|safeguard/i;
const CZAS_LISTY = 6 * 3600_000;
const CZAS_CALOSCI = 40_000;

type StanModeli = {
  model: string | null;
  lista: string[];
  wszystkie: string[];
  kiedy: number;
  kara: Map<string, number>;
  trwa: Promise<string[]> | null;
};
const gl = globalThis as typeof globalThis & { __dobnerGroq?: StanModeli };
const stan: StanModeli = (gl.__dobnerGroq ??= { model: null, lista: [], wszystkie: [], kiedy: 0, kara: new Map(), trwa: null });

export function maKlucz(): boolean {
  return !!process.env.GROQ_API_KEY?.trim();
}

function log(...a: (string | number)[]) {
  console.log("[czat]", new Date().toLocaleTimeString("pl-PL", { timeZone: "Europe/Warsaw" }), ...a);
}

/* ---------- odpowiedzi Groq (zawsze przez zod) ---------- */
const ListaModeli = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      active: z.boolean().optional(),
      context_window: z.number().nullable().optional(),
    }),
  ),
});
const OdpowiedzGroq = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullable().optional(),
          tool_calls: z
            .array(
              z.object({
                id: z.string().optional(),
                function: z.object({ name: z.string(), arguments: z.string().nullable().optional() }),
              }),
            )
            .nullable()
            .optional(),
        }),
      }),
    )
    .min(1),
});
const BladGroq = z.object({ error: z.object({ code: z.string().nullable().optional() }).optional() });

class BladHttp extends Error {
  constructor(
    public status: number,
    public kod: string,
    public ponowZa: number,
  ) {
    super(`HTTP ${status}`);
  }
}

async function zapytaj(metoda: "GET" | "POST", sciezka: string, cialo: unknown, ms: number, sygnal?: AbortSignal): Promise<unknown> {
  const sygnaly = [AbortSignal.timeout(ms), ...(sygnal ? [sygnal] : [])];
  const r = await fetch(API + sciezka, {
    method: metoda,
    headers: {
      Authorization: `Bearer ${process.env.GROQ_API_KEY?.trim() ?? ""}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": "dobner-strona/1.0",
    },
    body: cialo === undefined ? undefined : JSON.stringify(cialo),
    signal: AbortSignal.any(sygnaly),
    cache: "no-store",
  });
  if (!r.ok) {
    let kod = "";
    try {
      kod = BladGroq.parse(await r.json()).error?.code ?? "";
    } catch {
      kod = "";
    }
    throw new BladHttp(r.status, kod, Number(r.headers.get("retry-after")) || 0);
  }
  return r.json();
}

/* ---------- wybór modelu ---------- */
function ocena(id: string): number {
  for (let i = 0; i < PREF.length; i++) {
    if (PREF[i].test(id)) return 1000 - i * 10 - (!id.includes("instruct") && id.includes("kimi") ? 1 : 0);
  }
  const m = id.match(/(\d+)b\b/);
  return m ? Number(m[1]) : 1;
}

async function pobierzListe(): Promise<string[]> {
  let lista: string[];
  try {
    const d = ListaModeli.parse(await zapytaj("GET", "/models", undefined, 12_000));
    stan.wszystkie = d.data.map((m) => m.id).sort();
    lista = d.data
      .filter((m) => m.active !== false && !ZAKAZ.test(m.id) && (m.context_window ?? 32768) >= 8192)
      .map((m) => m.id)
      .sort((a, b) => ocena(b) - ocena(a))
      .slice(0, 8);
    if (!lista.length) lista = [...PREF_STALE];
  } catch (e) {
    log("lista modeli niedostępna", e instanceof BladHttp ? e.status : e instanceof Error ? e.name : "?");
    lista = [...PREF_STALE];
  }
  stan.lista = lista;
  stan.kiedy = Date.now();
  if (!stan.model || !lista.includes(stan.model)) stan.model = lista[0] ?? null;
  log("modele", lista.slice(0, 5).join(","));
  return lista;
}

export async function odswiezListe(sila = false): Promise<string[]> {
  if (!sila && stan.lista.length && Date.now() - stan.kiedy < CZAS_LISTY) return stan.lista;
  stan.trwa ??= pobierzListe().finally(() => {
    stan.trwa = null;
  });
  return stan.trwa;
}

async function kolejka(): Promise<string[]> {
  const lista = await odswiezListe();
  const t = Date.now();
  const pierwszy = stan.model;
  const porz = [...(pierwszy && lista.includes(pierwszy) ? [pierwszy] : []), ...lista.filter((m) => m !== pierwszy)];
  const wolne = porz.filter((m) => (stan.kara.get(m) ?? 0) < t);
  return wolne.length ? wolne : porz.slice(0, 1);
}

function ukarz(model: string, sekundy: number, usun = false) {
  stan.kara.set(model, Date.now() + sekundy * 1000);
  if (usun) stan.lista = stan.lista.filter((m) => m !== model);
  if (stan.model === model) {
    const reszta = stan.lista.filter((m) => (stan.kara.get(m) ?? 0) < Date.now());
    if (reszta.length) stan.model = reszta[0];
  }
}

export function stanModeli() {
  const t = Date.now();
  return {
    model: stan.model,
    kandydaci: stan.lista,
    kara: Object.fromEntries([...stan.kara].filter(([, k]) => k > t).map(([m, k]) => [m, Math.round((k - t) / 1000)])),
  };
}

/* ---------- wywołania narzędzi pisane tekstem ---------- */
type Wlasciwosci = Record<string, { type?: string }>;

function argumenty(n: OpisNarzedzia, surowe: string): Record<string, unknown> {
  const prop = (n.parameters.properties ?? {}) as Wlasciwosci;
  const wym = n.parameters.required ?? Object.keys(prop);
  const s = surowe.trim();
  if (s.startsWith("{")) {
    try {
      const d: unknown = JSON.parse(s);
      if (d && typeof d === "object" && !Array.isArray(d)) {
        return Object.fromEntries(Object.entries(d).filter(([k]) => k in prop));
      }
      return {};
    } catch {
      /* dalej jak pary klucz="wartość" */
    }
  }
  const args: Record<string, unknown> = {};
  for (const m of s.matchAll(/([A-Za-z_]+)\s*[=:]\s*["'„]([^"'”]*)["'”]/g)) {
    let k = m[1];
    const v = m[2];
    if (!(k in prop) && wym.length === 1) k = wym[0];
    if (!(k in prop)) continue;
    const typ = prop[k]?.type;
    if (typ === "array") args[k] = v.split(/[,;]/).map((q) => q.trim()).filter(Boolean);
    else if (typ === "boolean") args[k] = ["true", "tak", "1", "yes", "si"].includes(v.trim().toLowerCase());
    else if (typ === "integer" || typ === "number") {
      const x = Number(v.replace(",", "."));
      if (Number.isFinite(x)) args[k] = typ === "integer" ? Math.round(x) : x;
    } else args[k] = v.trim();
  }
  return args;
}

const ucieczka = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Model czasem pisze wywołanie tekstem ([pokaz_oprawki ids="a, b"], pokaz_oprawki({...}), <function=...>). */
export function pseudoWywolania(tresc: string, narzedzia: OpisNarzedzia[]): { tresc: string; wolania: WywolanieNarzedzia[] } {
  if (!narzedzia.length || !tresc) return { tresc, wolania: [] };
  const nazwy = new Map(narzedzia.map((n) => [n.name.toLowerCase(), n]));
  const alt = narzedzia.map((n) => ucieczka(n.name)).join("|");
  const obiekt = String.raw`\{(?:[^{}]|\{[^{}]*\})*\}`;
  const wzor = new RegExp(
    String.raw`<function[=\s]*(${alt})[^>]*>\s*(${obiekt})?\s*<\/function>|\[\s*(${alt})\b\s*\(?\s*(${obiekt}|[^\[\]]*?)\s*\)?\s*\]|\b(${alt})\s*\(\s*(${obiekt}|[^()]*)\)`,
    "gi",
  );
  const wolania: WywolanieNarzedzia[] = [];
  const nowa = tresc.replace(wzor, (_c, n1?: string, a1?: string, n2?: string, a2?: string, n3?: string, a3?: string) => {
    const n = nazwy.get(String(n1 || n2 || n3).toLowerCase());
    if (!n) return "";
    wolania.push({
      id: `pseudo${(Date.now() % 1e7).toString(36)}${wolania.length}`,
      type: "function",
      function: { name: n.name, arguments: JSON.stringify(argumenty(n, a1 || a2 || a3 || "")) },
    });
    return "";
  });
  return { tresc: nowa.replace(/[ \t]+\n/g, "\n").trim(), wolania };
}

/* ---------- rozmowa ---------- */
export type BledyCzatu = { limit: string; zajety: string; siec: string; czas: string; inne: string; klucz: string };

function dodatki(model: string): Record<string, unknown> {
  if (model.includes("gpt-oss")) return { reasoning_effort: "low", include_reasoning: false };
  if (model.includes("qwen3")) return { reasoning_effort: "none" };
  return {};
}

const czekaj = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Jedna tura: system + wiadomości -> odpowiedź asystenta (tekst i/lub wywołania narzędzi).
 * Rzuca BladApi z tekstem dla człowieka (w języku rozmowy).
 */
export async function rozmawiaj(o: {
  tryb: string;
  system: string[];
  wiadomosci: WiadomoscCzatu[];
  narzedzia: OpisNarzedzia[];
  bledy: BledyCzatu;
  sygnal?: AbortSignal;
}): Promise<OdpowiedzCzatu> {
  if (!maKlucz()) throw new BladApi(503, o.bledy.klucz);
  const messages = [...o.system.map((s) => ({ role: "system" as const, content: s })), ...o.wiadomosci];
  const tools = o.narzedzia.map((n) => ({ type: "function" as const, function: n }));
  const koniec = Date.now() + CZAS_CALOSCI;
  let ostatni: keyof BledyCzatu = "inne";

  for (const model of (await kolejka()).slice(0, 4)) {
    if (Date.now() > koniec - 6000) {
      if (ostatni === "inne") ostatni = "czas";
      break;
    }
    const payload: Record<string, unknown> = { model, messages, temperature: 0.35, max_completion_tokens: 600 };
    if (tools.length) Object.assign(payload, { tools, tool_choice: "auto", parallel_tool_calls: true });
    const extra = dodatki(model);
    const t0 = Date.now();
    let proba = 0,
      czekal = false;
    while (proba < 2) {
      try {
        const ms = Math.max(6000, Math.min(35_000, koniec - Date.now()));
        const surowe = await zapytaj("POST", "/chat/completions", proba === 0 ? { ...payload, ...extra } : payload, ms, o.sygnal);
        const m = OdpowiedzGroq.parse(surowe).choices[0].message;
        let tc: WywolanieNarzedzia[] = (m.tool_calls ?? []).map((c, i) => ({
          id: c.id || `w${Date.now().toString(36)}${i}`,
          type: "function",
          function: { name: c.function.name, arguments: c.function.arguments || "{}" },
        }));
        const ps = pseudoWywolania((m.content ?? "").trim(), o.narzedzia);
        tc = [...tc, ...ps.wolania];
        if (!ps.tresc && !tc.length) throw new Error("pusta odpowiedź");
        stan.model = model;
        log(o.tryb, model, `${Date.now() - t0}ms`, tc.length ? "narzedzia" : "tekst");
        return { wiadomosc: { role: "assistant", content: ps.tresc, ...(tc.length ? { tool_calls: tc } : {}) }, model };
      } catch (e) {
        if (o.sygnal?.aborted) throw new BladApi(499, o.bledy.czas);
        if (e instanceof BladHttp) {
          log(o.tryb, model, "HTTP", e.status, e.kod);
          if (e.status === 400 && proba === 0 && Object.keys(extra).length && e.kod !== "tool_use_failed") {
            proba++;
            continue; /* model nie zna dodatkowych ustawień: drugi raz bez nich */
          }
          if (e.status === 429) {
            /* limit tokenów na minutę: krótkie czekanie na tym samym modelu, dłuższe to kara i następny model */
            if (e.ponowZa > 0 && e.ponowZa <= 5 && !czekal) {
              czekal = true;
              await czekaj(e.ponowZa * 1000 + 250);
              continue;
            }
            ukarz(model, Math.min(65, Math.max(8, e.ponowZa || 20)));
            ostatni = "zajety";
          } else if (e.status === 404 || ["model_decommissioned", "model_not_found", "model_not_active"].includes(e.kod)) {
            ukarz(model, 6 * 3600, true);
          } else if (e.kod === "tool_use_failed" || e.status >= 500) {
            ukarz(model, 30);
            ostatni = e.status >= 500 ? "zajety" : "inne";
          } else if (e.status === 401 || e.status === 403) {
            throw new BladApi(502, o.bledy.klucz);
          } else ostatni = "inne";
        } else if (e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError")) {
          log(o.tryb, model, e.name);
          ostatni = "czas";
        } else if (e instanceof TypeError) {
          log(o.tryb, model, "siec");
          ostatni = "siec";
        } else {
          log(o.tryb, model, "zla odpowiedz");
          ostatni = "inne";
        }
        break;
      }
    }
  }
  const status = ostatni === "zajety" ? 503 : ostatni === "czas" ? 504 : 502;
  throw new BladApi(status, o.bledy[ostatni]);
}
