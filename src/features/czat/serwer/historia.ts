import "server-only";
import { z } from "zod";
import { LIMITY, czyDaneZdrowia, wytnijDaneZdrowia, wytnijLinieZdrowia, type OpisNarzedzia, type WiadomoscCzatu } from "../wspolne";

/*
 * Ciało POST /api/czat (zod) i czyszczenie historii z przeglądarki: tylko znane role, przycięte długości,
 * bez osieroconych wyników narzędzi, a dane o zdrowiu wycięte z każdej treści, zanim cokolwiek pójdzie do Groq.
 */
const NazwaNarzedzia = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

const Wiadomosc = z.object({
  role: z.enum(["user", "assistant", "tool", "system"]),
  content: z.string().nullable().optional(),
  tool_calls: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        type: z.literal("function").optional(),
        function: z.object({ name: z.string().max(64), arguments: z.string().nullable().optional() }),
      }),
    )
    .max(8)
    .optional(),
  tool_call_id: z.string().max(80).optional(),
});

const Schemat = z.object({
  type: z.literal("object"),
  properties: z.record(z.string(), z.unknown()),
  required: z.array(z.string()).optional(),
});

export const CialoCzatu = z.object({
  tryb: z.enum(["strona", "panel"]).default("strona"),
  jezyk: z.enum(["pl", "en", "it"]).default("pl"),
  kontekst: z.string().max(LIMITY.kontekst + 2000).optional(),
  wiadomosci: z.array(Wiadomosc).min(1, "Nie widzę żadnej wiadomości.").max(120),
  narzedzia: z
    .array(z.object({ name: NazwaNarzedzia, description: z.string().max(900).default(""), parameters: Schemat.optional() }))
    .max(32)
    .default([]),
});
export type CialoCzatu = z.infer<typeof CialoCzatu>;

export class ZaDluga extends Error {}

/** Opisy narzędzi: schemat nie większy niż 5000 znaków (inaczej narzędzie odpada). */
export function narzedzia(lista: CialoCzatu["narzedzia"]): OpisNarzedzia[] {
  return lista
    .map((n) => ({ name: n.name, description: n.description.slice(0, 900), parameters: n.parameters ?? { type: "object" as const, properties: {} } }))
    .filter((n) => JSON.stringify(n.parameters).length <= 5000);
}

/**
 * Historia do Groq: ostatnie LIMITY.historia wiadomości, od pierwszej wiadomości klienta, wynik narzędzia tylko po swoim
 * wywołaniu i każde wywołanie z wynikiem. Rzuca ZaDluga, gdy wiadomość klienta przekracza limit.
 */
export function historia(lista: CialoCzatu["wiadomosci"]): WiadomoscCzatu[] {
  const out: WiadomoscCzatu[] = [];
  for (const w of lista.slice(-LIMITY.historia)) {
    const tresc = w.content ?? "";
    if (w.role === "user") {
      if (tresc.length > LIMITY.wiadomosc) throw new ZaDluga();
      out.push({ role: "user", content: wytnijDaneZdrowia(tresc) });
    } else if (w.role === "assistant") {
      const tc = (w.tool_calls ?? [])
        .filter((c) => NazwaNarzedzia.safeParse(c.function.name).success)
        .map((c) => ({ id: c.id, type: "function" as const, function: { name: c.function.name, arguments: (c.function.arguments || "{}").slice(0, 4000) } }));
      out.push({ role: "assistant", content: wytnijLinieZdrowia(tresc.slice(0, 4000)), ...(tc.length ? { tool_calls: tc } : {}) });
    } else if (w.role === "tool" && w.tool_call_id) {
      out.push({ role: "tool", tool_call_id: w.tool_call_id, content: wytnijLinieZdrowia(tresc.slice(0, LIMITY.wynikNarzedzia + 500)) });
    }
    /* role "system" z przeglądarki pomijamy: instrukcje układa tylko serwer */
  }
  while (out.length && out[0].role !== "user") out.shift();

  /* wynik narzędzia musi mieć swoje wywołanie przed sobą */
  const ok: WiadomoscCzatu[] = [];
  let wolane = new Set<string>();
  for (const m of out) {
    if (m.role === "assistant") wolane = new Set((m.tool_calls ?? []).map((c) => c.id));
    else if (m.role === "tool" && !wolane.has(m.tool_call_id)) continue;
    else if (m.role === "user") wolane = new Set();
    ok.push(m);
  }
  /* każde wywołanie musi mieć wynik tuż po sobie, inaczej Groq odrzuci całą rozmowę */
  for (let i = 0; i < ok.length; i++) {
    const m = ok[i];
    if (m.role !== "assistant" || !m.tool_calls?.length) continue;
    const wyniki = new Set<string>();
    for (let j = i + 1; j < ok.length; j++) {
      const n = ok[j];
      if (n.role !== "tool") break;
      wyniki.add(n.tool_call_id);
    }
    if (m.tool_calls.some((c) => !wyniki.has(c.id))) {
      ok[i] = { role: "assistant", content: m.content || "(przerwane)" };
      for (let j = ok.length - 1; j > i; j--) {
        const n = ok[j];
        if (n.role === "tool" && wyniki.has(n.tool_call_id)) ok.splice(j, 1);
      }
    }
  }
  return ok;
}

/** Czy ostatnia wiadomość to wiadomość klienta z danymi o zdrowiu (wtedy Groq nie dostaje nic). */
export function ostatniaZdrowie(lista: CialoCzatu["wiadomosci"]): boolean {
  const o = lista[lista.length - 1];
  return !!o && o.role === "user" && czyDaneZdrowia(o.content ?? "");
}
