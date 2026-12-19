/*
 * Katalog soczewek kontaktowych do wyszukiwarki na stronie i do sprawdzania zamówień na serwerze (czysty plik, bez Node).
 * Parametry (moce, krzywizna, średnica, cylindry, osie, dodatki) przepisane 2026-12-16 ze stron producentów:
 *   Johnson & Johnson: jnjvisionpro.com (en-gb, en-dk), Alcon: myalcon.com (professional),
 *   CooperVision: "Product specifications" UK&I 2024 (CVGP8241060-1), Bausch + Lomb: ecp.bauschcontactlenses.com/products/parameters.
 * NIEPOTWIERDZONE (pole `niepewne`): wielkości niektórych opakowań w Polsce i skrajne moce jednej soczewki. Salon musi to sprawdzić u hurtownika.
 * CENY SĄ PRZYKŁADOWE, jak w całej stronie. Cenę, stan i widoczność zmienia się w magazynie (pozycje "so-...").
 * Nazwy handlowe są własnością producentów. Nie używamy ich logotypów, wzorów pudełek ani zdjęć; barwy niżej są nasze.
 */
export const PRODUCENCI = [
  { id: "acuvue", nazwa: "Acuvue", firma: "Johnson & Johnson", barwa: "#4a6c8c", ciemna: "#2f4a63" },
  { id: "alcon", nazwa: "Alcon", firma: "Alcon", barwa: "#4f8480", ciemna: "#315b58" },
  { id: "cooper", nazwa: "CooperVision", firma: "CooperVision", barwa: "#84688f", ciemna: "#5b4664" },
  { id: "bausch", nazwa: "Bausch + Lomb", firma: "Bausch + Lomb", barwa: "#a97b4c", ciemna: "#775331" },
] as const;
export type ProducentId = (typeof PRODUCENCI)[number]["id"];
export type Producent = (typeof PRODUCENCI)[number];
export const producent = (id: ProducentId): Producent => PRODUCENCI.find((p) => p.id === id) ?? PRODUCENCI[0];

export const CELE = ["krotko", "daleko", "astygmatyzm", "staro"] as const;
/** do czego: krótkowzroczność, dalekowzroczność, astygmatyzm, starczowzroczność */
export type Cel = (typeof CELE)[number];
export const OKRESY = ["jednodniowe", "dwutygodniowe", "miesieczne"] as const;
export type Okres = (typeof OKRESY)[number];
export const DODATKI = ["LOW", "MED", "HIGH"] as const;
export type Dodatek = (typeof DODATKI)[number];
/** sfera: jedna moc, toryk: cylinder i oś, multi: dodatek do bliży */
export type Konstrukcja = "sfera" | "toryk" | "multi";

type Zakres = readonly [od: number, do_: number, krok: number];
export type Opakowanie = { sztuk: number; cena: number; stan: { skoczow: number; wapienica: number } };
export type Soczewka = {
  id: string;
  nazwa: string;
  producent: ProducentId;
  konstrukcja: Konstrukcja;
  okres: Okres;
  /** krzywizny bazowe w mm (BC); gdy są dwie, klient wybiera tę z pudełka */
  bc: readonly number[];
  /** średnica w mm (DIA) */
  srednica: number;
  sfery: readonly Zakres[];
  cylindry?: readonly number[];
  /** osie w stopniach: od, do, krok */
  osie?: Zakres;
  dodatki?: readonly Dodatek[];
  opakowania: readonly Opakowanie[];
  /** dodatkowe słowa do wyszukiwarki */
  slowa?: string;
  /** czego nie udało się potwierdzić u producenta (po polsku, dla salonu) */
  niepewne?: string;
};

const CYL4 = [-0.75, -1.25, -1.75, -2.25] as const;
const CYL5 = [-0.75, -1.25, -1.75, -2.25, -2.75] as const;
const CO_10: Zakres = [10, 180, 10];
const st = (skoczow: number, wapienica: number) => ({ skoczow, wapienica });

export const SOCZEWKI: readonly Soczewka[] = [
  /* ---------- Johnson & Johnson ---------- */
  {
    id: "acuvue-oasys-1day",
    nazwa: "Acuvue Oasys 1-Day",
    producent: "acuvue",
    konstrukcja: "sfera",
    okres: "jednodniowe",
    bc: [8.5, 9.0],
    srednica: 14.3,
    sfery: [[-12, -6.5, 0.5], [-6, -0.5, 0.25], [0.5, 6, 0.25], [6.5, 8, 0.5]],
    opakowania: [{ sztuk: 30, cena: 129, stan: st(8, 6) }, { sztuk: 90, cena: 339, stan: st(6, 5) }],
    slowa: "hydraluxe johnson",
  },
  {
    id: "acuvue-oasys-2week",
    nazwa: "Acuvue Oasys",
    producent: "acuvue",
    konstrukcja: "sfera",
    okres: "dwutygodniowe",
    bc: [8.4, 8.8],
    srednica: 14.0,
    sfery: [[-12, -6.5, 0.5], [-6, -0.5, 0.25], [0, 0, 0.25], [0.5, 6, 0.25], [6.5, 8, 0.5]],
    opakowania: [{ sztuk: 6, cena: 109, stan: st(7, 5) }],
    slowa: "hydraclear plus johnson",
  },
  {
    id: "acuvue-oasys-astig",
    nazwa: "Acuvue Oasys for Astigmatism",
    producent: "acuvue",
    konstrukcja: "toryk",
    okres: "dwutygodniowe",
    bc: [8.6],
    srednica: 14.5,
    sfery: [[-9, -6.5, 0.5], [-6, 0, 0.25], [0.25, 6, 0.25]],
    cylindry: CYL5,
    osie: CO_10,
    opakowania: [{ sztuk: 6, cena: 139, stan: st(5, 4) }],
    slowa: "johnson toryczne toric",
  },
  /* ---------- Alcon ---------- */
  {
    id: "dailies-total1",
    nazwa: "Dailies Total1",
    producent: "alcon",
    konstrukcja: "sfera",
    okres: "jednodniowe",
    bc: [8.5],
    srednica: 14.1,
    sfery: [[-12, -6.5, 0.5], [-6, -0.5, 0.25], [0.5, 6, 0.25]],
    opakowania: [{ sztuk: 30, cena: 145, stan: st(6, 5) }, { sztuk: 90, cena: 379, stan: st(5, 4) }],
    slowa: "total 1",
  },
  {
    id: "dailies-total1-multifocal",
    nazwa: "Dailies Total1 Multifocal",
    producent: "alcon",
    konstrukcja: "multi",
    okres: "jednodniowe",
    bc: [8.5],
    srednica: 14.1,
    sfery: [[-10, 6, 0.25]],
    dodatki: ["LOW", "MED", "HIGH"],
    opakowania: [{ sztuk: 30, cena: 199, stan: st(4, 4) }, { sztuk: 90, cena: 529, stan: st(4, 3) }],
    slowa: "total 1 multifokalne progresywne",
  },
  {
    id: "air-optix-hydraglyde",
    nazwa: "Air Optix plus HydraGlyde",
    producent: "alcon",
    konstrukcja: "sfera",
    okres: "miesieczne",
    bc: [8.6],
    srednica: 14.2,
    sfery: [[-12, -8.5, 0.5], [-8, -0.25, 0.25], [0.25, 6, 0.25], [6.5, 8, 0.5]],
    opakowania: [{ sztuk: 6, cena: 149, stan: st(7, 6) }],
    niepewne: "Wielkość opakowania (6 sztuk): strona Alcona podaje ją tylko przy wersji for Astigmatism.",
  },
  {
    id: "air-optix-hydraglyde-astig",
    nazwa: "Air Optix plus HydraGlyde for Astigmatism",
    producent: "alcon",
    konstrukcja: "toryk",
    okres: "miesieczne",
    bc: [8.7],
    srednica: 14.5,
    /* strona Alcona podaje jeszcze zakres co 0,50 do 10,00, ale znak jest tam niejasny: zostaje tylko pewna część */
    sfery: [[-6, 6, 0.25]],
    cylindry: CYL4,
    osie: CO_10,
    opakowania: [{ sztuk: 6, cena: 189, stan: st(4, 4) }],
    slowa: "toryczne toric",
    niepewne: "Moce mocniejsze niż 6,00: na stronie producenta znak zakresu jest niejasny, więc ich nie pokazujemy.",
  },
  /* ---------- CooperVision ---------- */
  {
    id: "biofinity",
    nazwa: "Biofinity",
    producent: "cooper",
    konstrukcja: "sfera",
    okres: "miesieczne",
    bc: [8.6],
    srednica: 14.0,
    sfery: [[-12, -6.5, 0.5], [-6, -0.25, 0.25], [0.25, 6, 0.25], [6.5, 8, 0.5]],
    opakowania: [{ sztuk: 6, cena: 139, stan: st(9, 7) }],
    slowa: "cooper vision",
    niepewne: "Opakowanie 6 sztuk potwierdzone w dokumentach na USA; w Wielkiej Brytanii producent podaje też 3 sztuki.",
  },
  {
    id: "biofinity-toric",
    nazwa: "Biofinity toric",
    producent: "cooper",
    konstrukcja: "toryk",
    okres: "miesieczne",
    bc: [8.7],
    srednica: 14.5,
    sfery: [[-10, -6.5, 0.5], [-6, 0, 0.25], [0.25, 6, 0.25], [6.5, 8, 0.5]],
    cylindry: CYL4,
    osie: CO_10,
    opakowania: [{ sztuk: 6, cena: 179, stan: st(5, 4) }],
    slowa: "cooper vision toryczne",
    niepewne: "Wielkość opakowania (6 sztuk) przyjęta jak w wersji Biofinity.",
  },
  {
    id: "myday",
    nazwa: "MyDay",
    producent: "cooper",
    konstrukcja: "sfera",
    okres: "jednodniowe",
    bc: [8.4],
    srednica: 14.2,
    sfery: [[-12, -6.5, 0.5], [-6, -0.25, 0.25], [0.25, 5, 0.25], [5.5, 8, 0.5]],
    opakowania: [{ sztuk: 30, cena: 119, stan: st(6, 6) }, { sztuk: 90, cena: 319, stan: st(5, 5) }],
    slowa: "cooper vision my day",
  },
  {
    id: "myday-toric",
    nazwa: "MyDay toric",
    producent: "cooper",
    konstrukcja: "toryk",
    okres: "jednodniowe",
    bc: [8.6],
    srednica: 14.5,
    sfery: [[-10, -6.5, 0.5], [-6, 0, 0.25], [0.25, 6, 0.25], [6.5, 8, 0.5]],
    cylindry: CYL4,
    osie: CO_10,
    opakowania: [{ sztuk: 30, cena: 149, stan: st(4, 4) }, { sztuk: 90, cena: 399, stan: st(4, 3) }],
    slowa: "cooper vision my day toryczne",
    niepewne: "Wielkości opakowań (30 i 90 sztuk) przyjęte jak w wersji MyDay.",
  },
  /* ---------- Bausch + Lomb ---------- */
  {
    id: "biotrue-oneday",
    nazwa: "Biotrue ONEday",
    producent: "bausch",
    konstrukcja: "sfera",
    okres: "jednodniowe",
    bc: [8.6],
    srednica: 14.2,
    sfery: [[-12, -6.5, 0.5], [-6, -0.25, 0.25], [0.25, 6, 0.25]],
    opakowania: [{ sztuk: 30, cena: 109, stan: st(7, 5) }, { sztuk: 90, cena: 289, stan: st(6, 4) }],
    slowa: "bausch lomb one day",
  },
  {
    id: "ultra",
    nazwa: "Ultra",
    producent: "bausch",
    konstrukcja: "sfera",
    okres: "miesieczne",
    bc: [8.5],
    srednica: 14.2,
    sfery: [[-12, -6.5, 0.5], [-6, -0.25, 0.25], [0.25, 6, 0.25]],
    opakowania: [{ sztuk: 6, cena: 159, stan: st(5, 4) }],
    slowa: "bausch lomb",
  },
  {
    id: "ultra-presbyopia",
    nazwa: "Ultra for Presbyopia",
    producent: "bausch",
    konstrukcja: "multi",
    okres: "miesieczne",
    bc: [8.5],
    srednica: 14.2,
    sfery: [[-10, 6, 0.25]],
    dodatki: ["LOW", "HIGH"],
    opakowania: [{ sztuk: 6, cena: 219, stan: st(4, 3) }],
    slowa: "bausch lomb multifokalne progresywne multifocal",
    niepewne: "Wielkość opakowania (6 sztuk) przyjęta jak w wersji Ultra.",
  },
];

export const soczewka = (id: string): Soczewka | undefined => SOCZEWKI.find((s) => s.id === id);
/** id pozycji w magazynie: "so-biofinity-6" */
export const idPozycji = (s: Pick<Soczewka, "id">, sztuk: number) => `so-${s.id}-${sztuk}`;

const KONSTRUKCJA_CELU: Record<Cel, Konstrukcja> = { krotko: "sfera", daleko: "sfera", astygmatyzm: "toryk", staro: "multi" };
export const pasuje = (s: Soczewka, cel: Cel) => s.konstrukcja === KONSTRUKCJA_CELU[cel];
export function celSoczewki(s: Soczewka, obecny: Cel): Cel {
  if (pasuje(s, obecny)) return obecny;
  return s.konstrukcja === "toryk" ? "astygmatyzm" : s.konstrukcja === "multi" ? "staro" : "krotko";
}

const ciag = ([od, do_, krok]: Zakres) => Array.from({ length: Math.round((do_ - od) / krok) + 1 }, (_, i) => Math.round((od + i * krok) * 100) / 100);
const pamiec = new Map<string, number[]>();
/** wszystkie moce, w których robi się tę soczewkę, od najmocniejszego minusa do najmocniejszego plusa */
export function listaMocy(s: Soczewka): number[] {
  let l = pamiec.get(s.id);
  if (!l) pamiec.set(s.id, (l = s.sfery.flatMap(ciag)));
  return l;
}
export const listaOsi = (s: Soczewka): number[] => (s.osie ? ciag(s.osie) : []);

export type Oko = { sfera: number; cylinder?: number; os?: number; dodatek?: Dodatek };
export type Oczy = [prawe: Oko, lewe: Oko];

/** Co się nie zgadza z tym, co producent robi: nazwa pola albo null. */
export function bladOka(s: Soczewka, o: Oko): keyof Oko | null {
  if (!listaMocy(s).includes(o.sfera)) return "sfera";
  if (s.konstrukcja === "toryk") {
    if (o.cylinder === undefined || !s.cylindry?.includes(o.cylinder)) return "cylinder";
    if (o.os === undefined || !listaOsi(s).includes(o.os)) return "os";
  } else if (o.cylinder !== undefined) return "cylinder";
  else if (o.os !== undefined) return "os";
  if (s.konstrukcja === "multi") {
    if (!o.dodatek || !s.dodatki?.includes(o.dodatek)) return "dodatek";
  } else if (o.dodatek !== undefined) return "dodatek";
  return null;
}

/** Najbliższe dozwolone parametry: po zmianie soczewki moce zostają, jeśli się da. */
export function dopasujOko(s: Soczewka, o: Oko): Oko {
  const sfera = listaMocy(s).reduce((a, b) => (Math.abs(b - o.sfera) < Math.abs(a - o.sfera) ? b : a));
  const w: Oko = { sfera };
  if (s.konstrukcja === "toryk" && s.cylindry) {
    w.cylinder = o.cylinder !== undefined && s.cylindry.includes(o.cylinder) ? o.cylinder : s.cylindry[0];
    w.os = o.os !== undefined && listaOsi(s).includes(o.os) ? o.os : 180;
  }
  if (s.konstrukcja === "multi" && s.dodatki) w.dodatek = o.dodatek && s.dodatki.includes(o.dodatek) ? o.dodatek : s.dodatki[0];
  return w;
}
export const takieSame = ([a, b]: Oczy) => a.sfera === b.sfera && a.cylinder === b.cylinder && a.os === b.os && a.dodatek === b.dodatek;