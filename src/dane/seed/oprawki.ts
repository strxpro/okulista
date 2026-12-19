import type { Oprawka } from "@/server/typy";
import { slug } from "@/lib/utils";

/*
 * 16 modeli z rozpiski (grid.js OPRAWKI), z tłumaczeniami z galeria.js (PRZEKLAD).
 * s = stan razem, sk = część stanu w Skoczowie (reszta w Bielsku-Białej, salon Optyka Wapienica).
 * Zdjęcia: public/oprawki/<id>.webp (kafel) i public/galeria/<id>/<kolor>-<kąt>.webp (podgląd, manifest galeria.json).
 */
type T3 = [string, string, string];
const KOLORY: Record<string, T3> = {
  Czarny: ["Czarny", "Black", "Nero"],
  Srebrny: ["Srebrny", "Silver", "Argento"],
  Grafit: ["Grafit", "Graphite", "Grafite"],
  Złoty: ["Złoty", "Gold", "Oro"],
  Brąz: ["Brąz", "Brown", "Marrone"],
  Szylkret: ["Szylkret", "Tortoiseshell", "Tartaruga"],
  Kryształ: ["Kryształ", "Crystal", "Cristallo"],
  Dym: ["Dym", "Smoke", "Fumé"],
  Czerwony: ["Czerwony", "Red", "Rosso"],
  Havana: ["Havana", "Havana", "Havana"],
  Miód: ["Miód", "Honey", "Miele"],
  Bordo: ["Bordo", "Burgundy", "Bordeaux"],
  "Różowe złoto": ["Różowe złoto", "Rose gold", "Oro rosa"],
  Szaroniebieski: ["Szaroniebieski", "Grey blue", "Grigio azzurro"],
  Szampan: ["Szampan", "Champagne", "Champagne"],
};
const MATERIAL: Record<string, T3> = {
  "Gruby acetat": ["Gruby acetat", "Thick acetate", "Acetato spesso"],
  Tytan: ["Tytan", "Titanium", "Titanio"],
  "Złoty metal": ["Złoty metal", "Gold metal", "Metallo dorato"],
  "Acetat w szylkret": ["Acetat w szylkret", "Tortoiseshell acetate", "Acetato tartaruga"],
  "Przezroczysty acetat": ["Przezroczysty acetat", "Clear acetate", "Acetato trasparente"],
  "Ciemny metal": ["Ciemny metal", "Dark metal", "Metallo scuro"],
  Acetat: ["Acetat", "Acetate", "Acetato"],
  "Cienki acetat": ["Cienki acetat", "Thin acetate", "Acetato sottile"],
  "Czarny acetat": ["Czarny acetat", "Black acetate", "Acetato nero"],
  "Przydymiony acetat": ["Przydymiony acetat", "Smoked acetate", "Acetato fumé"],
  "Złoty tytan": ["Złoty tytan", "Gold titanium", "Titanio dorato"],
  "Srebrny metal": ["Srebrny metal", "Silver metal", "Metallo argentato"],
};
const t3 = ([pl, en, it]: T3) => ({ pl, en, it });

type Surowa = {
  id: string;
  n: string;
  m: string;
  p: number;
  s: number;
  c: string;
  typ: Oprawka["typ"];
  dla: Oprawka["dla"];
  material: Oprawka["material"];
  mat: string;
  nowosc: boolean;
  opis: T3;
  wymiar: string;
  waga: number;
  kolory: [string, string][];
  sk: number;
};

const SUROWE: Surowa[] = [
  { id: "dobner-panto", n: "Panto czarny", m: "Grube octany", p: 890, s: 4, c: "czarne okrągłe grube octan", typ: "korekcyjne", dla: "unisex", material: "acetat", mat: "Gruby acetat", nowosc: false, opis: ["Gruby, lśniący acetat i okrągłe szkła. Klasyk, który dodaje twarzy wyrazu.", "Thick, glossy acetate and round lenses. A classic that gives a face character.", "Acetato spesso e lucido, lenti tonde. Un classico che dà carattere al viso."], wymiar: "49□21 145", waga: 27, kolory: [["Czarny", "#141414"]], sk: 0.5 },
  { id: "tytan-round", n: "Tytan okrągły", m: "Drut tytanowy", p: 1190, s: 2, c: "srebrne okrągłe cienkie lekkie tytan metal", typ: "korekcyjne", dla: "meskie", material: "metal", mat: "Tytan", nowosc: false, opis: ["Drut tytanowy cienki jak kreska. Na nosie prawie ich nie czuć.", "Titanium wire as thin as a pencil line. You barely feel them on your nose.", "Filo di titanio sottile come un tratto di matita. Sul naso quasi non si sentono."], wymiar: "48□20 145", waga: 12, kolory: [["Srebrny", "#c7c8c6"], ["Grafit", "#4b4b49"]], sk: 0.5 },
  { id: "lotnicze", n: "Lotnicze złote", m: "Przeciwsłoneczne", p: 1450, s: 6, c: "złote słońce przeciwsłoneczne pilotki metal", typ: "przeciwsloneczne", dla: "unisex", material: "metal", mat: "Złoty metal", nowosc: false, opis: ["Złoty metal i brązowe szkła z gradientem. Pilotki pasują do niemal każdej twarzy.", "Gold metal and brown gradient lenses. Aviators suit almost every face.", "Metallo dorato e lenti marroni sfumate. Gli aviator stanno bene a quasi tutti i visi."], wymiar: "59□14 140", waga: 24, kolory: [["Złoty", "#c9a45a"], ["Brąz", "#5a4535"]], sk: 0.5 },
  { id: "kocie", n: "Kocie oko", m: "Szylkret", p: 1090, s: 1, c: "damskie szylkretowe brązowe kocie octan", typ: "korekcyjne", dla: "damskie", material: "acetat", mat: "Acetat w szylkret", nowosc: false, opis: ["Ciepły szylkret i lekko uniesione kąciki, które otwierają spojrzenie.", "Warm tortoiseshell and slightly lifted corners that open up the eyes.", "Tartaruga calda e angoli leggermente sollevati che aprono lo sguardo."], wymiar: "53□17 140", waga: 25, kolory: [["Szylkret", "#8a4a1e"]], sk: 1 },
  { id: "krysztal", n: "Kryształ", m: "Przezroczysty octan", p: 790, s: 5, c: "przezroczyste prostokątne octan jasne", typ: "korekcyjne", dla: "unisex", material: "acetat", mat: "Przezroczysty acetat", nowosc: false, opis: ["Przezroczysty prostokąt. Wyraźny kształt, który nie przytłacza twarzy.", "A clear rectangle. A defined shape that never overpowers the face.", "Un rettangolo trasparente. Una forma decisa che non appesantisce il viso."], wymiar: "52□18 145", waga: 21, kolory: [["Kryształ", "#dde0dc"]], sk: 0.6 },
  { id: "szesciokat", n: "Sześciokąt", m: "Ciemny metal", p: 840, s: 3, c: "geometryczne metal cienkie lekkie ciemne", typ: "korekcyjne", dla: "meskie", material: "metal", mat: "Ciemny metal", nowosc: false, opis: ["Sześć krawędzi z cienkiego, ciemnego drutu. Geometria bez ciężaru.", "Six edges of thin, dark wire. Geometry without the weight.", "Sei lati di filo sottile e scuro. Geometria senza peso."], wymiar: "50□20 145", waga: 12, kolory: [["Grafit", "#3d3d3b"]], sk: 0.67 },
  { id: "duze-dymne", n: "Dymne XL", m: "Przeciwsłoneczne", p: 1320, s: 0, c: "duże słońce przeciwsłoneczne szare kwadratowe", typ: "przeciwsloneczne", dla: "damskie", material: "acetat", mat: "Acetat", nowosc: false, opis: ["Duży kwadrat i szare szkła. Głęboki cień i spokój w ostrym słońcu.", "A large square with grey lenses. Deep shade and calm in harsh sun.", "Un quadrato grande con lenti grigie. Ombra profonda e calma sotto il sole forte."], wymiar: "56□18 140", waga: 32, kolory: [["Dym", "#5e5b57"]], sk: 0.5 },
  { id: "czerwone", n: "Czerwone", m: "Cienki octan", p: 760, s: 7, c: "czerwone okrągłe kolorowe octan", typ: "korekcyjne", dla: "unisex", material: "acetat", mat: "Cienki acetat", nowosc: false, opis: ["Cienki acetat w głębokiej czerwieni. Okrągłe szkła dla odważnych.", "Thin acetate in deep red. Round lenses for the bold.", "Acetato sottile rosso intenso. Lenti tonde per chi osa."], wymiar: "47□20 145", waga: 19, kolory: [["Czerwony", "#b3241c"]], sk: 0.57 },
  { id: "panto-havana", n: "Panto Havana", m: "Szylkretowy acetat", p: 920, s: 3, c: "szylkret havana brązowe okrągłe panto octan acetat nity złote", typ: "korekcyjne", dla: "unisex", material: "acetat", mat: "Acetat w szylkret", nowosc: true, opis: ["Ciepły szylkret i złote nity przy zawiasach. Okrągłe szkła łagodzą ostre rysy.", "Warm tortoiseshell with gold rivets at the hinges. Round lenses soften sharp features.", "Tartaruga calda e rivetti dorati sulle cerniere. Le lenti tonde addolciscono i lineamenti decisi."], wymiar: "50□21 145", waga: 26, kolory: [["Havana", "#7a4320"], ["Miód", "#b8742f"]], sk: 0.67 },
  { id: "kocie-czarne", n: "Kocie Noir", m: "Czarny acetat", p: 860, s: 2, c: "kocie oko czarne damskie octan acetat noir", typ: "korekcyjne", dla: "damskie", material: "acetat", mat: "Czarny acetat", nowosc: true, opis: ["Głęboka czerń i wysoki połysk. Uniesione kąciki unoszą całe spojrzenie.", "Deep black with a high shine. Lifted corners lift the whole look.", "Nero profondo e lucido. Gli angoli sollevati alzano tutto lo sguardo."], wymiar: "52□17 140", waga: 24, kolory: [["Czarny", "#121212"], ["Bordo", "#5a1622"]], sk: 0 },
  { id: "krysztal-dymny", n: "Kryształ Dym", m: "Dymiony acetat", p: 780, s: 4, c: "dymne szare przezroczyste prostokątne octan acetat kryształ", typ: "korekcyjne", dla: "meskie", material: "acetat", mat: "Przydymiony acetat", nowosc: false, opis: ["Przezroczysty acetat z lekkim dymem. Prostokąt, który nie dominuje twarzy.", "Clear acetate with a hint of smoke. A rectangle that never dominates the face.", "Acetato trasparente leggermente fumé. Un rettangolo che non domina il viso."], wymiar: "53□18 145", waga: 22, kolory: [["Dym", "#6f6b66"], ["Kryształ", "#d9dcd8"]], sk: 0.5 },
  { id: "okragle-zlote", n: "Tytan Round Złoty", m: "Złoty drut tytanowy", p: 1150, s: 2, c: "złote okrągłe cienkie lekkie tytan metal", typ: "korekcyjne", dla: "unisex", material: "metal", mat: "Złoty tytan", nowosc: true, opis: ["Złoty tytan cienki jak kreska. Lekkie na cały dzień, noski regulujemy na miejscu.", "Gold titanium as thin as a pencil line. Light enough for all day, and we adjust the nose pads in the shop.", "Titanio dorato sottile come un tratto di matita. Leggeri per tutto il giorno, i naselli li regoliamo in negozio."], wymiar: "47□21 145", waga: 11, kolory: [["Złoty", "#c9a45a"], ["Różowe złoto", "#c99a7e"]], sk: 0.5 },
  { id: "lotnicze-srebrne", n: "Lotnicze Srebrne", m: "Przeciwsłoneczne", p: 1290, s: 3, c: "srebrne słońce przeciwsłoneczne pilotki metal niebieskie", typ: "przeciwsloneczne", dla: "meskie", material: "metal", mat: "Srebrny metal", nowosc: false, opis: ["Srebrny metal i szaroniebieskie szkła. Chłodne barwy w ostrym słońcu.", "Silver metal and grey blue lenses. Cool tones in harsh sun.", "Metallo argentato e lenti grigio azzurre. Toni freddi sotto il sole forte."], wymiar: "58□14 140", waga: 25, kolory: [["Srebrny", "#c4c6c8"], ["Szaroniebieski", "#5d6f80"]], sk: 0.34 },
  { id: "szesciokat-zloty", n: "Sześciokąt Złoty", m: "Złoty drut", p: 990, s: 3, c: "złote geometryczne sześciokątne metal cienkie lekkie", typ: "korekcyjne", dla: "unisex", material: "metal", mat: "Złoty metal", nowosc: true, opis: ["Sześć krawędzi z cienkiego złotego drutu. Geometria, która porządkuje okrągłą twarz.", "Six edges of thin gold wire. Geometry that gives structure to a round face.", "Sei lati di sottile filo dorato. Una geometria che dà struttura al viso tondo."], wymiar: "50□20 145", waga: 13, kolory: [["Złoty", "#c9a45a"], ["Grafit", "#3d3d3b"]], sk: 0.34 },
  { id: "duze-havana", n: "Duże Havana", m: "Szylkretowy acetat", p: 840, s: 1, c: "duże kwadratowe szylkret havana brązowe damskie octan acetat", typ: "korekcyjne", dla: "damskie", material: "acetat", mat: "Acetat w szylkret", nowosc: false, opis: ["Duży kwadrat w ciepłym szylkrecie. Wyraźne oprawki na co dzień.", "A large square in warm tortoiseshell. Bold frames for every day.", "Un quadrato grande in tartaruga calda. Montatura decisa per tutti i giorni."], wymiar: "54□17 140", waga: 30, kolory: [["Havana", "#7a4320"]], sk: 0 },
  { id: "okragle-krysztal", n: "Okrągłe Kryształ", m: "Przezroczysty acetat", p: 690, s: 5, c: "przezroczyste okrągłe jasne octan acetat kryształ", typ: "korekcyjne", dla: "unisex", material: "acetat", mat: "Przezroczysty acetat", nowosc: false, opis: ["Przezroczysty acetat prawie znika na twarzy. Okrągłe szkła i lekkość na co dzień.", "Clear acetate that almost disappears on the face. Round lenses, light for every day.", "Acetato trasparente che quasi scompare sul viso. Lenti tonde e leggerezza ogni giorno."], wymiar: "48□20 145", waga: 20, kolory: [["Kryształ", "#dfe2df"], ["Szampan", "#e6d3b3"]], sk: 0.6 },
];

/** popularność jak w serwerze rozpiski (POPULARNOSC w telegram.py) */
const POPULARNOSC: Record<string, number> = {
  krysztal: 1.5, "dobner-panto": 1.45, "panto-havana": 1.38, lotnicze: 1.3, kocie: 1.2, "okragle-zlote": 1.16,
  "kocie-czarne": 1.1, "tytan-round": 1.05, "okragle-krysztal": 1.04, czerwone: 1.0, "szesciokat-zloty": 0.98,
  "lotnicze-srebrne": 0.95, "krysztal-dymny": 0.9, szesciokat: 0.86, "duze-havana": 0.85, "duze-dymne": 0.8,
};

export function seedOprawki(dzis: string): Oprawka[] {
  return SUROWE.map((o) => {
    const skoczow = Math.round(o.s * o.sk);
    return {
      id: o.id,
      nazwa: o.n,
      linia: o.m,
      cena: o.p,
      typ: o.typ,
      dla: o.dla,
      material: o.material,
      materialOpis: t3(MATERIAL[o.mat] ?? [o.mat, o.mat, o.mat]),
      opis: t3(o.opis),
      wymiar: o.wymiar,
      waga: o.waga,
      kolory: o.kolory.map(([nazwa, hex]) => ({ slug: slug(nazwa), nazwa: t3(KOLORY[nazwa] ?? [nazwa, nazwa, nazwa]), hex })),
      stan: { skoczow, wapienica: o.s - skoczow },
      nowosc: o.nowosc,
      popularnosc: POPULARNOSC[o.id] ?? 1,
      slowa: o.c,
      aktywna: true,
      dodano: o.nowosc ? dzis : "2026-09-01",
    };
  });
}
