import "server-only";
import { z } from "zod";
import { groqJson, groqObraz } from "./groq";
import { KSZTALTY, PALETA, type Ksztalt } from "./opisy";
import type { Ramka } from "./obrobka";

/*
 * Rozpoznanie oprawki ze zdjęcia właściciela (model wizyjny Groq) i teksty pisane przez Groq (inny opis, tłumaczenie
 * opisu właściciela na en/it, rozbiór odpowiedzi na kartę). Do modelu idzie WYŁĄCZNIE zdjęcie oprawki i to, co napisał
 * właściciel (wcześniej sprawdzone: bez danych o zdrowiu). Nie pobieramy zdjęć ani cen z internetu.
 * Wynik zawsze przez zod; każde pole osobno (.catch), więc jedno złe pole nie psuje reszty. Gdy model nie jest pewny,
 * pole zostaje puste i karta pyta przyciskami.
 */
const T3 = z.object({ pl: z.string().trim().min(2).max(400), en: z.string().trim().min(2).max(400), it: z.string().trim().min(2).max(400) });
const N = z.number().min(0).max(1);
const Rozpoznanie = z.object({
  czyOprawka: z.boolean().catch(true).default(true),
  nazwa: z.string().trim().max(60).nullish().catch(null),
  marka: z.string().trim().max(40).nullish().catch(null),
  typ: z.enum(["korekcyjne", "przeciwsloneczne"]).nullish().catch(null),
  dla: z.enum(["damskie", "meskie", "unisex"]).nullish().catch(null),
  material: z.enum(["metal", "acetat"]).nullish().catch(null),
  tytan: z.boolean().nullish().catch(null),
  ksztalt: z.enum(KSZTALTY as [Ksztalt, ...Ksztalt[]]).nullish().catch(null),
  kolory: z
    .array(z.object({ pl: z.string().trim().min(2).max(30), en: z.string().trim().min(2).max(30), it: z.string().trim().min(2).max(30), hex: z.string().regex(/^#[0-9a-fA-F]{6}$/) }))
    .max(3)
    .catch([])
    .default([]),
  opis: T3.nullish().catch(null),
  materialOpis: z.object({ pl: z.string().trim().min(2).max(60), en: z.string().trim().min(2).max(60), it: z.string().trim().min(2).max(60) }).nullish().catch(null),
  slowa: z.string().max(300).nullish().catch(null),
  /* prostokąt oprawki: modele Qwen podają go po swojemu jako bbox_2d [x1,y1,x2,y2] (piksele zdjęcia albo skala 0-1000) */
  bbox_2d: z.array(z.number()).length(4).nullish().catch(null),
  ramka: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }).nullish().catch(null),
  pewnosc: z.object({ typ: N, dla: N, material: N, ksztalt: N }).partial().nullish().catch(null),
});
export type Rozpoznanie = z.infer<typeof Rozpoznanie>;

const PRZYKLADY = [
  "Ciepły szylkret i lekko uniesione kąciki, które otwierają spojrzenie.",
  "Drut tytanowy cienki jak kreska. Na nosie prawie ich nie czuć.",
  "Przezroczysty prostokąt. Wyraźny kształt, który nie przytłacza twarzy.",
  "Złoty metal i brązowe szkła z gradientem. Pilotki pasują do niemal każdej twarzy.",
];

const SYSTEM_ZDJECIE = [
  "Opisujesz oprawki okularowe ze zdjęcia dla katalogu salonu optycznego w Polsce. Zdjęcie zrobił właściciel salonu.",
  "Opisujesz wyłącznie oprawki. Jeśli na zdjęciu jest osoba, nie opisuj jej, nie zgaduj niczego o niej i o jej zdrowiu.",
  "Nie wymyślaj marki ani modelu. Markę podaj tylko wtedy, gdy napis jest czytelny na zdjęciu albo w podpisie właściciela.",
  "Gdy nie jesteś pewny pola (typ, dla kogo, materiał, kształt), wpisz null i niską pewność; właściciel wybierze sam.",
  "Przeciwsłoneczne tylko wtedy, gdy szkła są wyraźnie przyciemnione. Dla kogo: unisex, chyba że kształt jest wyraźnie damski albo męski.",
  "Odpowiadasz wyłącznie obiektem JSON:",
  '{"czyOprawka":true,"nazwa":"opisowa nazwa po polsku, 1-3 słowa, np. Panto złote, Kocie oko szylkret; z marką: Marka Model","marka":null,',
  '"typ":"korekcyjne"|"przeciwsloneczne"|null,"dla":"damskie"|"meskie"|"unisex"|null,"material":"metal"|"acetat"|null,"tytan":false,',
  `"ksztalt":${KSZTALTY.map((k) => `"${k}"`).join("|")}|null,`,
  '"kolory":[{"pl":"","en":"","it":"","hex":"#rrggbb"}] (1-2 kolory oprawki, najpierw główny),',
  '"opis":{"pl":"","en":"","it":""},"materialOpis":{"pl":"","en":"","it":""},"slowa":"słowa do wyszukiwarki po polsku",',
  '"bbox_2d":[x1,y1,x2,y2] (prostokąt całej oprawki z zausznikami, w pikselach tego zdjęcia; wymiary zdjęcia są w wiadomości),',
  '"pewnosc":{"typ":0..1,"dla":0..1,"material":0..1,"ksztalt":0..1}}',
  `Nazwy kolorów bierz z tej listy, gdy pasują: ${PALETA.map((p) => `${p.pl}/${p.en}/${p.it} ${p.hex}`).join(", ")}.`,
  "Opis: jedno albo dwa krótkie zdania, rzeczowo: materiał, kształt i co daje twarzy. Bez słów typu elegancki, idealny, wyjątkowy, bez wykrzykników, bez ceny.",
  `Ton jak w katalogu salonu: ${PRZYKLADY.map((p) => `„${p}”`).join(" ")} To tylko przykłady tonu: napisz własny opis tej oprawki, nie przepisuj ich.`,
  "Kolor nazwany w podpisie właściciela jest prawdziwy: użyj go jako pierwszego koloru.",
  "materialOpis: 1-3 słowa, np. Acetat w szylkret, Złoty metal, Tytan, Przezroczysty acetat. Angielski i włoski to wierne tłumaczenia polskiego.",
].join("\n");

/** Rozpoznanie albo null; limitSek = Groq kazał zwolnić (karta ponowi raz w tle po tylu sekundach). */
export type WynikRozpoznania = { r: Rozpoznanie | null; limitSek?: number };

export async function rozpoznaj(zdj: { jpeg: Uint8Array; w: number; h: number }, podpis: string, ms?: number): Promise<WynikRozpoznania> {
  const wynik = await groqObraz(SYSTEM_ZDJECIE, `Zdjęcie ma ${zdj.w} x ${zdj.h} px.\nPodpis właściciela: ${podpis.trim() || "(brak)"}`, zdj.jpeg, ms);
  if ("brak" in wynik) return wynik.brak === "limit" ? { r: null, limitSek: wynik.sek } : { r: null };
  const w = Rozpoznanie.safeParse(wynik.json);
  if (!w.success) return { r: null };
  const r = w.data;
  /* niepewne pola puste: karta zapyta */
  const p = r.pewnosc ?? {};
  if ((p.typ ?? 1) < 0.6) r.typ = null;
  if ((p.dla ?? 1) < 0.6) r.dla = null;
  if ((p.material ?? 1) < 0.6) r.material = null;
  if ((p.ksztalt ?? 1) < 0.5) r.ksztalt = null;
  /* model przepisał przykład tonu zamiast opisać oprawkę: wtedy szablon (właściciel może kliknąć "Inny opis") */
  if (r.opis && PRZYKLADY.some((x) => r.opis?.pl.includes(x.slice(0, 30)))) r.opis = null;
  return { r };
}

/**
 * Prostokąt oprawki jako ułamki zdjęcia. bbox_2d: wartości do 1,5 = ułamki; wychodzące poza wymiary zdjęcia = skala
 * 0-1000 (Qwen3); inaczej piksele zdjęcia, które dostał model (Qwen2.5 i ten, który jest teraz na Groq).
 */
export function ramkaZRozpoznania(r: Rozpoznanie | null, w: number, h: number): Ramka | null {
  const b = r?.bbox_2d;
  if (b) {
    const [x1, y1, x2, y2] = b;
    const [sx, sy] = Math.max(...b) <= 1.5 ? [1, 1] : x2 > w * 1.02 || y2 > h * 1.02 ? [1000, 1000] : [w, h];
    if (x2 > x1 && y2 > y1) return { x: x1 / sx, y: y1 / sy, w: (x2 - x1) / sx, h: (y2 - y1) / sy };
  }
  return r?.ramka ? { x: r.ramka.x, y: r.ramka.y, w: r.ramka.w, h: r.ramka.h } : null;
}

/* ---------- teksty od Groq (tylko dane oprawki, bez zdjęcia) ---------- */
const Opis3 = z.object({ pl: z.string().trim().min(10).max(400), en: z.string().trim().min(10).max(400), it: z.string().trim().min(10).max(400) });

export type DaneOpisu = { nazwa: string; typ: string | null; dla: string | null; material: string | null; materialOpis: string; kolory: string[]; ksztalt: string | null };

/** Nowy opis pl/en/it, inny niż poprzednie. null = Groq nie odpowiedział (wtedy szablon). */
export async function innyOpis(d: DaneOpisu, poprzednie: string[]): Promise<{ pl: string; en: string; it: string } | null> {
  const system = [
    "Piszesz krótki opis oprawek okularowych do katalogu salonu optycznego: jedno albo dwa krótkie zdania po polsku i wierne tłumaczenia na angielski i włoski.",
    "Rzeczowo: materiał, kształt i co daje twarzy. Bez słów typu elegancki, idealny, wyjątkowy, bez wykrzykników, bez ceny, bez marek spoza nazwy.",
    `Ton jak w katalogu: ${PRZYKLADY.map((p) => `„${p}”`).join(" ")}`,
    'Odpowiadasz wyłącznie JSON: {"pl":"","en":"","it":""}. Opis ma być wyraźnie inny niż poprzednie.',
  ].join("\n");
  const tekst = [
    `Oprawka: ${d.nazwa}`,
    `typ: ${d.typ ?? "?"}, dla: ${d.dla ?? "?"}, materiał: ${d.materialOpis || d.material || "?"}, kolor: ${d.kolory.join(", ") || "?"}, kształt: ${d.ksztalt ?? "?"}`,
    `Poprzednie opisy: ${poprzednie.slice(-4).map((p) => `„${p}”`).join(" ") || "brak"}`,
  ].join("\n");
  const w = Opis3.safeParse(await groqJson(system, tekst, 15_000));
  return w.success ? w.data : null;
}

/** Opis napisany przez właściciela po polsku -> en i it. null = Groq nie odpowiedział. */
export async function przetlumacz(pl: string): Promise<{ en: string; it: string } | null> {
  const system =
    'Tłumaczysz krótki opis oprawek okularowych z katalogu salonu optycznego z polskiego na angielski (brytyjski) i włoski. Wiernie, tym samym tonem, bez dodawania treści. Odpowiadasz wyłącznie JSON: {"en":"","it":""}.';
  const w = z.object({ en: z.string().trim().min(2).max(500), it: z.string().trim().min(2).max(500) }).safeParse(await groqJson(system, pl, 15_000));
  return w.success ? w.data : null;
}

/** Odpowiedź na kartę, której prosty rozbiór nie zrozumiał -> pola karty (te same nazwy co w podpis.ts). */
const PolaZTekstu = z.object({
  nazwa: z.string().trim().min(2).max(60).nullish().catch(null),
  cena: z.number().int().min(1).max(200_000).nullish().catch(null),
  skoczow: z.number().int().min(0).max(999).nullish().catch(null),
  wapienica: z.number().int().min(0).max(999).nullish().catch(null),
  naZamowienie: z.boolean().nullish().catch(null),
  wymiar: z.string().regex(/^\d{2}□\d{2} \d{3}$/).nullish().catch(null),
  waga: z.number().int().min(3).max(150).nullish().catch(null),
  typ: z.enum(["korekcyjne", "przeciwsloneczne"]).nullish().catch(null),
  dla: z.enum(["damskie", "meskie", "unisex"]).nullish().catch(null),
  material: z.enum(["metal", "acetat"]).nullish().catch(null),
  nowosc: z.boolean().nullish().catch(null),
  opis: z.string().trim().min(5).max(400).nullish().catch(null),
});
export type PolaZTekstu = z.infer<typeof PolaZTekstu>;

export async function polaZTekstu(tekst: string): Promise<PolaZTekstu | null> {
  const system = [
    "Właściciel salonu optycznego poprawia kartę nowej oprawki jednym zdaniem. Wyciągnij z niego tylko to, co napisał.",
    'Odpowiadasz wyłącznie JSON z polami (pomiń albo null, czego nie ma): {"nazwa":"","cena":0,"skoczow":0,"wapienica":0,"naZamowienie":false,"wymiar":"49□21 145","waga":0,"typ":"korekcyjne"|"przeciwsloneczne","dla":"damskie"|"meskie"|"unisex","material":"metal"|"acetat","nowosc":true,"opis":""}',
    "skoczow i wapienica to sztuki na półce w salonach w Skoczowie i w Bielsku-Białej (Wapienica). cena w złotych. Nie zgaduj.",
  ].join("\n");
  const w = PolaZTekstu.safeParse(await groqJson(system, tekst, 15_000));
  return w.success ? w.data : null;
}
