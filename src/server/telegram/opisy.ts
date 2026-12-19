import "server-only";
import type { Oprawka } from "@/server/typy";
import { slug } from "@/lib/utils";
import { plasko } from "./wspolne";

/*
 * Opisy nowych oprawek bez sieci: nazwy kolorów pl/en/it z hex, opis materiału, dwa krótkie zdania opisu w tonie
 * katalogu ("Ciepły szylkret i lekko uniesione kąciki, które otwierają spojrzenie.") i słowa do wyszukiwarki.
 * Gdy Groq odpowiada, opis pisze model (rozpoznanie.ts), a te szablony zostają zapasem i dla "Inny opis" bez sieci.
 */
type T3 = { pl: string; en: string; it: string };
export type Ksztalt = "okragle" | "prostokatne" | "kwadratowe" | "kocie" | "pilotki" | "panto" | "geometryczne" | "owalne";
export const KSZTALTY: Ksztalt[] = ["okragle", "prostokatne", "kwadratowe", "kocie", "pilotki", "panto", "geometryczne", "owalne"];

/** kolory z katalogu (seed) i kilka częstych; Groq dostaje tę listę, żeby nazywał kolory tak samo jak reszta strony */
export const PALETA: { pl: string; en: string; it: string; hex: string; przym: string }[] = [
  { pl: "Czarny", en: "Black", it: "Nero", hex: "#141414", przym: "czarne" },
  { pl: "Srebrny", en: "Silver", it: "Argento", hex: "#c7c8c6", przym: "srebrne" },
  { pl: "Grafit", en: "Graphite", it: "Grafite", hex: "#4b4b49", przym: "grafitowe" },
  { pl: "Złoty", en: "Gold", it: "Oro", hex: "#c9a45a", przym: "złote" },
  { pl: "Różowe złoto", en: "Rose gold", it: "Oro rosa", hex: "#c99a7e", przym: "różowozłote" },
  { pl: "Szampan", en: "Champagne", it: "Champagne", hex: "#e6d3b3", przym: "szampańskie" },
  { pl: "Brąz", en: "Brown", it: "Marrone", hex: "#5a4535", przym: "brązowe" },
  { pl: "Szylkret", en: "Tortoiseshell", it: "Tartaruga", hex: "#8a4a1e", przym: "szylkretowe" },
  { pl: "Havana", en: "Havana", it: "Havana", hex: "#7a4320", przym: "havana" },
  { pl: "Miód", en: "Honey", it: "Miele", hex: "#b8742f", przym: "miodowe" },
  { pl: "Kryształ", en: "Crystal", it: "Cristallo", hex: "#dde0dc", przym: "przezroczyste" },
  { pl: "Dym", en: "Smoke", it: "Fumé", hex: "#6f6b66", przym: "dymne" },
  { pl: "Czerwony", en: "Red", it: "Rosso", hex: "#b3241c", przym: "czerwone" },
  { pl: "Bordo", en: "Burgundy", it: "Bordeaux", hex: "#5a1622", przym: "bordowe" },
  { pl: "Granatowy", en: "Navy", it: "Blu navy", hex: "#1f2a44", przym: "granatowe" },
  { pl: "Szaroniebieski", en: "Grey blue", it: "Grigio azzurro", hex: "#5d6f80", przym: "szaroniebieskie" },
  { pl: "Zielony", en: "Green", it: "Verde", hex: "#3d5a40", przym: "zielone" },
  { pl: "Beżowy", en: "Beige", it: "Beige", hex: "#cbb79a", przym: "beżowe" },
  { pl: "Biały", en: "White", it: "Bianco", hex: "#ecebe7", przym: "białe" },
];

export type KolorOprawki = Oprawka["kolory"][number];
export const kolorZPalety = (p: (typeof PALETA)[number]): KolorOprawki => ({ slug: slug(p.pl), nazwa: { pl: p.pl, en: p.en, it: p.it }, hex: p.hex });

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** najbliższy kolor palety (odległość w RGB z wagami jasności) */
export function najblizszyKolor(hex: string): (typeof PALETA)[number] {
  const [r, g, b] = rgb(hex);
  let naj = PALETA[0],
    min = Infinity;
  for (const p of PALETA) {
    if (p.pl === "Havana" || p.pl === "Miód") continue; /* szylkret i brąz wystarczą przy zgadywaniu */
    const [r2, g2, b2] = rgb(p.hex);
    const d = 0.3 * (r - r2) ** 2 + 0.59 * (g - g2) ** 2 + 0.11 * (b - b2) ** 2;
    if (d < min) {
      min = d;
      naj = p;
    }
  }
  return naj;
}

/** nazwa koloru z tekstu (Groq, podpis) -> wpis palety, jeśli to jeden z naszych */
export function kolorZNazwy(nazwa: string): (typeof PALETA)[number] | null {
  const n = plasko(nazwa);
  return PALETA.find((p) => [p.pl, p.en, p.it].some((x) => plasko(x) === n) || plasko(p.przym) === n) ?? null;
}

const rodzina = (kolor: string | undefined) => {
  const k = plasko(kolor ?? "");
  if (/szylkret|havana|miod|tortoise|tartaruga/.test(k)) return "szylkret";
  if (/krysztal|przezrocz|crystal|cristal|szampan/.test(k)) return "krysztal";
  if (/dym|smoke|fume|grafit/.test(k)) return "dym";
  if (/zlot|gold|oro/.test(k)) return "zloto";
  if (/srebr|silver|argent/.test(k)) return "srebro";
  if (/czarn|black|nero/.test(k)) return "czern";
  return "kolor";
};

/** opis materiału jak w katalogu: "Złoty metal", "Acetat w szylkret", "Tytan" */
export function opisMaterialu(material: Oprawka["material"], kolor: string | undefined, tytan = false): T3 {
  if (material === "metal") {
    const r = rodzina(kolor);
    if (tytan) return r === "zloto" ? { pl: "Złoty tytan", en: "Gold titanium", it: "Titanio dorato" } : { pl: "Tytan", en: "Titanium", it: "Titanio" };
    if (r === "zloto") return { pl: "Złoty metal", en: "Gold metal", it: "Metallo dorato" };
    if (r === "srebro") return { pl: "Srebrny metal", en: "Silver metal", it: "Metallo argentato" };
    if (r === "czern" || r === "dym") return { pl: "Ciemny metal", en: "Dark metal", it: "Metallo scuro" };
    return { pl: "Metal", en: "Metal", it: "Metallo" };
  }
  const r = rodzina(kolor);
  if (r === "szylkret") return { pl: "Acetat w szylkret", en: "Tortoiseshell acetate", it: "Acetato tartaruga" };
  if (r === "krysztal") return { pl: "Przezroczysty acetat", en: "Clear acetate", it: "Acetato trasparente" };
  if (r === "dym") return { pl: "Przydymiony acetat", en: "Smoked acetate", it: "Acetato fumé" };
  if (r === "czern") return { pl: "Czarny acetat", en: "Black acetate", it: "Acetato nero" };
  return { pl: "Acetat", en: "Acetate", it: "Acetato" };
}

/* ---------- opis z szablonów: zdanie o materiale + zdanie o kształcie, kilka wariantów ---------- */
const MATERIAL_ZDANIA: Record<string, T3[]> = {
  "metal-zloto": [
    { pl: "Złoty metal, cienki i lekki.", en: "Gold metal, thin and light.", it: "Metallo dorato, sottile e leggero." },
    { pl: "Ciepłe złoto w cienkiej linii.", en: "Warm gold in a fine line.", it: "Oro caldo in una linea sottile." },
  ],
  "metal-srebro": [
    { pl: "Srebrny metal, cienki i lekki.", en: "Silver metal, thin and light.", it: "Metallo argentato, sottile e leggero." },
    { pl: "Chłodne srebro w cienkiej linii.", en: "Cool silver in a fine line.", it: "Argento freddo in una linea sottile." },
  ],
  metal: [
    { pl: "Cienki metal, który prawie nie waży.", en: "Thin metal that weighs almost nothing.", it: "Metallo sottile che quasi non pesa." },
    { pl: "Lekki metal i spokojna linia.", en: "Light metal and a calm line.", it: "Metallo leggero e una linea calma." },
  ],
  "acetat-szylkret": [
    { pl: "Ciepły szylkret w lśniącym acetacie.", en: "Warm tortoiseshell in glossy acetate.", it: "Tartaruga calda in acetato lucido." },
    { pl: "Szylkret o głębokim, ciepłym rysunku.", en: "Tortoiseshell with a deep, warm pattern.", it: "Tartaruga dal disegno profondo e caldo." },
  ],
  "acetat-krysztal": [
    { pl: "Przezroczysty acetat prawie znika na twarzy.", en: "Clear acetate that almost disappears on the face.", it: "Acetato trasparente che quasi scompare sul viso." },
    { pl: "Jasny, przejrzysty acetat.", en: "Light, see-through acetate.", it: "Acetato chiaro e trasparente." },
  ],
  "acetat-czern": [
    { pl: "Głęboka czerń i wysoki połysk.", en: "Deep black with a high shine.", it: "Nero profondo e lucido." },
    { pl: "Czarny acetat o wyraźnej krawędzi.", en: "Black acetate with a defined edge.", it: "Acetato nero dal bordo deciso." },
  ],
  "acetat-dym": [
    { pl: "Acetat z lekkim dymem.", en: "Acetate with a hint of smoke.", it: "Acetato leggermente fumé." },
    { pl: "Przydymiony acetat w spokojnym tonie.", en: "Smoked acetate in a calm tone.", it: "Acetato fumé dal tono calmo." },
  ],
  acetat: [
    { pl: "Gładki acetat o wyraźnym kolorze.", en: "Smooth acetate in a clear colour.", it: "Acetato liscio dal colore deciso." },
    { pl: "Lśniący acetat, przyjemny w dotyku.", en: "Glossy acetate, pleasant to the touch.", it: "Acetato lucido, piacevole al tatto." },
  ],
};
const KSZTALT_ZDANIA: Record<Ksztalt, T3[]> = {
  okragle: [
    { pl: "Okrągłe szkła łagodzą ostre rysy.", en: "Round lenses soften sharp features.", it: "Le lenti tonde addolciscono i lineamenti decisi." },
    { pl: "Okrągły kształt, klasyk na każdy dzień.", en: "A round shape, a classic for every day.", it: "Una forma tonda, un classico per ogni giorno." },
  ],
  owalne: [
    { pl: "Miękki owal, który pasuje do wielu twarzy.", en: "A soft oval that suits many faces.", it: "Un ovale morbido che sta bene a molti visi." },
    { pl: "Owalne szkła i spokojna, lekka forma.", en: "Oval lenses and a calm, light form.", it: "Lenti ovali e una forma calma e leggera." },
  ],
  prostokatne: [
    { pl: "Prostokąt, który porządkuje rysy i nie przytłacza twarzy.", en: "A rectangle that gives structure without overpowering the face.", it: "Un rettangolo che dà struttura senza appesantire il viso." },
    { pl: "Wyraźny prostokąt na co dzień.", en: "A defined rectangle for every day.", it: "Un rettangolo deciso per tutti i giorni." },
  ],
  kwadratowe: [
    { pl: "Kwadratowy kształt i wyraźna linia brwi.", en: "A square shape with a defined brow line.", it: "Una forma quadrata con una linea delle sopracciglia decisa." },
    { pl: "Mocny kwadrat, który dodaje twarzy wyrazu.", en: "A bold square that gives a face character.", it: "Un quadrato deciso che dà carattere al viso." },
  ],
  kocie: [
    { pl: "Lekko uniesione kąciki otwierają spojrzenie.", en: "Slightly lifted corners open up the eyes.", it: "Gli angoli leggermente sollevati aprono lo sguardo." },
    { pl: "Kocie oko, które unosi całe spojrzenie.", en: "A cat eye that lifts the whole look.", it: "Un occhio di gatto che alza tutto lo sguardo." },
  ],
  pilotki: [
    { pl: "Pilotki pasują do niemal każdej twarzy.", en: "Aviators suit almost every face.", it: "Gli aviator stanno bene a quasi tutti i visi." },
    { pl: "Klasyczny kształt pilotek z podwójnym mostkiem.", en: "The classic aviator shape with a double bridge.", it: "La classica forma aviator con doppio ponte." },
  ],
  panto: [
    { pl: "Panto: okrągły dół i prostsza linia u góry.", en: "Panto: a round bottom and a straighter top line.", it: "Panto: parte bassa tonda e linea superiore più dritta." },
    { pl: "Kształt panto, klasyk, który dodaje twarzy wyrazu.", en: "A panto shape, a classic that gives a face character.", it: "Forma panto, un classico che dà carattere al viso." },
  ],
  geometryczne: [
    { pl: "Geometria bez ciężaru.", en: "Geometry without the weight.", it: "Geometria senza peso." },
    { pl: "Geometryczny kształt, który porządkuje okrągłą twarz.", en: "A geometric shape that gives structure to a round face.", it: "Una forma geometrica che dà struttura al viso tondo." },
  ],
};
/* kształt albo materiał nieznany (bez rozpoznania): zdania, które niczego nie zmyślają */
const NIEZNANY_KSZTALT: T3[] = [
  { pl: "Oprawka do obejrzenia i przymierzenia w salonie.", en: "A frame to see and try on in store.", it: "Una montatura da vedere e provare in negozio." },
  { pl: "Przymierz ją w salonie i zobacz, jak leży na twarzy.", en: "Try it on in store and see how it sits on your face.", it: "Provala in negozio e guarda come sta sul viso." },
];
const NIEZNANY_MATERIAL: T3[] = [
  { pl: "Wyraźny kolor i staranne wykończenie.", en: "A clear colour and a careful finish.", it: "Un colore deciso e una finitura curata." },
  { pl: "Spokojna oprawka na co dzień.", en: "A calm frame for every day.", it: "Una montatura tranquilla per tutti i giorni." },
];

/** kształt z nazwy właściciela ("Kocie oko havana", "Panto złote"), gdy model go nie podał */
export function ksztaltZNazwy(nazwa: string): Ksztalt | null {
  const n = nazwa.toLowerCase();
  const reguly: [RegExp, Ksztalt][] = [
    [/kocie|cat.?eye/, "kocie"],
    [/pilotk|aviator|lotnicz/, "pilotki"],
    [/panto/, "panto"],
    [/okrągł|okragl|round/, "okragle"],
    [/owal/, "owalne"],
    [/prostok/, "prostokatne"],
    [/kwadrat/, "kwadratowe"],
    [/sześcio|szescio|ośmio|osmio|geometr|heksag/, "geometryczne"],
  ];
  return reguly.find(([r]) => r.test(n))?.[1] ?? null;
}

const SLONCE: T3[] = [
  { pl: "Przyciemniane szkła na jasne dni.", en: "Tinted lenses for bright days.", it: "Lenti scure per le giornate luminose." },
  { pl: "Spokój dla oczu w ostrym słońcu.", en: "Calm for the eyes in harsh sun.", it: "Calma per gli occhi sotto il sole forte." },
];

export type Cechy = { material: Oprawka["material"] | null; kolor?: string; ksztalt: Ksztalt | null; typ: Oprawka["typ"] | null };

/** Opis z szablonów; wariant przesuwa się przy "Inny opis". */
export function opisZSzablonu(c: Cechy, wariant: number): T3 {
  const r = rodzina(c.kolor);
  const kluczM = c.material ? (MATERIAL_ZDANIA[`${c.material}-${r}`] ? `${c.material}-${r}` : c.material) : "acetat";
  const zdM = c.material ? (MATERIAL_ZDANIA[kluczM] ?? MATERIAL_ZDANIA.acetat) : NIEZNANY_MATERIAL;
  const zdK = c.typ === "przeciwsloneczne" && wariant % 3 === 2 ? SLONCE : c.ksztalt ? KSZTALT_ZDANIA[c.ksztalt] : NIEZNANY_KSZTALT;
  const a = zdM[wariant % zdM.length],
    b = zdK[Math.floor(wariant / zdM.length) % zdK.length];
  return { pl: `${a.pl} ${b.pl}`, en: `${a.en} ${b.en}`, it: `${a.it} ${b.it}` };
}

/** Szacunkowa waga, dopóki właściciel nie poda prawdziwej (strona pokazuje ją w szczegółach). */
export const wagaSzacunkowa = (material: Oprawka["material"] | null, typ: Oprawka["typ"] | null) => (material === "metal" ? 14 : 24) + (typ === "przeciwsloneczne" ? 4 : 0);

const SLOWA_KSZTALTU: Record<Ksztalt, string> = {
  okragle: "okrągłe",
  owalne: "owalne",
  prostokatne: "prostokątne",
  kwadratowe: "kwadratowe duże",
  kocie: "kocie oko",
  pilotki: "pilotki",
  panto: "panto okrągłe",
  geometryczne: "geometryczne",
};
/** słowa do lupy i czatu (po polsku), z kształtem, bo z nich strona zgaduje kształt (features/oprawki/dane.ts) */
export function slowaWyszukiwarki(c: { nazwa: string; ksztalt: Ksztalt | null; typ: Oprawka["typ"] | null; dla: Oprawka["dla"] | null; material: Oprawka["material"] | null; kolory: KolorOprawki[]; dodatkowe?: string }): string {
  const czesci = [
    c.ksztalt ? SLOWA_KSZTALTU[c.ksztalt] : "",
    c.typ === "przeciwsloneczne" ? "przeciwsłoneczne słońce" : c.typ === "korekcyjne" ? "korekcyjne" : "",
    c.dla === "damskie" ? "damskie" : c.dla === "meskie" ? "męskie" : c.dla === "unisex" ? "unisex" : "",
    c.material === "acetat" ? "acetat octan" : c.material === "metal" ? "metal" : "",
    ...c.kolory.map((k) => (PALETA.find((p) => p.pl === k.nazwa.pl)?.przym ?? k.nazwa.pl.toLowerCase())),
    c.dodatkowe ?? "",
  ];
  /* słowa modelu nie mogą przeczyć polom karty (model: "unisex", właściciel kliknął "Damskie") */
  const sprzeczne = new Set<string>();
  const dlaSlowo = c.dla === "damskie" ? "damskie" : c.dla === "meskie" ? "męskie" : "unisex";
  if (c.dla) for (const w of ["damskie", "męskie", "meskie", "unisex"]) if (w !== dlaSlowo) sprzeczne.add(w);
  if (c.typ === "korekcyjne") ["przeciwsłoneczne", "przeciwsloneczne", "słońce", "sloneczne"].forEach((w) => sprzeczne.add(w));
  if (c.typ === "przeciwsloneczne") sprzeczne.add("korekcyjne");
  if (c.material === "acetat") sprzeczne.add("metal");
  if (c.material === "metal") ["acetat", "octan"].forEach((w) => sprzeczne.add(w));
  const slowa = [...new Set(czesci.join(" ").toLowerCase().split(/[\s,;.:/|]+/).filter((w) => w.length > 1))].filter((w) => !sprzeczne.has(w));
  return slowa.join(" ").slice(0, 300);
}

/** Nazwa opisowa, gdy nic lepszego nie ma: "Złote panto", "Czarne kocie oko", "Szylkretowe". */
export function nazwaOpisowa(kolor: KolorOprawki | undefined, ksztalt: Ksztalt | null): string {
  const przym = kolor ? (PALETA.find((p) => p.pl === kolor.nazwa.pl)?.przym ?? kolor.nazwa.pl.toLowerCase()) : "";
  const rzecz: Record<Ksztalt, string> = { okragle: "okrągłe", owalne: "owalne", prostokatne: "prostokątne", kwadratowe: "kwadratowe", kocie: "kocie oko", pilotki: "pilotki", panto: "panto", geometryczne: "geometryczne" };
  const n = [przym, ksztalt ? rzecz[ksztalt] : ""].filter(Boolean).join(" ") || "Nowa oprawka";
  return n.charAt(0).toUpperCase() + n.slice(1);
}
