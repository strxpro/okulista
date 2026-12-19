import { bezOgonkow } from "@/lib/utils";
import { godzinyWDniu, najblizszaSobota } from "@/lib/godziny";
import { NAZWY_USLUG, USLUGI_NA_STRONIE, type SalonId, type UslugaId } from "@/lib/typy-wspolne";
import type { FiltrGalerii } from "@/lib/szyna";
import type { DzienWolny, Salon } from "@/server/typy";
import type { Jezyk } from "@/i18n/jezyki";
import type { Ksztalt, Trojka } from "@/i18n/slownik";
import type { slowaPowloki } from "@/i18n/powloka";
import type { slowaWspolne } from "@/i18n/wspolne";
import { godzinyOpis } from "./godziny-opis";

/*
 * Wyszukiwanie lupy (demos.js, LUPA): oprawki (nazwa, kolor, materiał, rodzaj, słowa ceny), soczewki (producent, nazwa,
 * na jak długo, astygmatyzm, bliż i dal; czego nie ma na liście, o to można zapytać), sekcje, usługi, salony,
 * strony prawne i krótkie odpowiedzi na częste pytania. Litery bez ogonków, literówki wybacza odległość Levenshteina.
 * Czysta funkcja: dane przychodzą z lupy, wynik to lista do narysowania. Nigdy "nie ma": zawsze propozycja sprowadzenia.
 */
export type OprawkaLupy = {
  id: string;
  nazwa: string;
  linia: string;
  cena: number;
  typ: "korekcyjne" | "przeciwsloneczne";
  dla: "unisex" | "damskie" | "meskie";
  material: "acetat" | "metal";
  materialOpis: Trojka;
  kolory: { slug: string; nazwa: Trojka }[];
  stan: { skoczow: number; wapienica: number };
  nowosc: boolean;
  slowa: string;
  zdjecie: string;
};

export type SoczewkaLupy = {
  id: string;
  nazwa: string;
  /** id producenta z katalogu soczewek i jego marka */
  firma: string;
  marka: string;
  barwa: string;
  konstrukcja: "sfera" | "toryk" | "multi";
  okres: "jednodniowe" | "dwutygodniowe" | "miesieczne";
  slowa: string;
  /** najtańsze opakowanie w zł; null, gdy cennik się nie wczytał */
  cena: number | null;
};

export type Akcja =
  | { rodzaj: "tel"; numer: string; etykieta: string; salon: SalonId }
  | { rodzaj: "mapa"; href: string; etykieta: string; salon: SalonId }
  | { rodzaj: "wizyta"; etykieta: string; salon?: SalonId; usluga?: UslugaId }
  | { rodzaj: "strona"; sciezka: string; etykieta: string }
  | { rodzaj: "sekcja"; id: string; etykieta: string };

export type Wynik =
  | { rodzaj: "odp"; klucz: string; tekst: string[]; akcje: Akcja[] }
  /** czegoś takiego nie ma na stronie; oOprawkach: pytanie było o okulary, więc bez propozycji soczewek */
  | { rodzaj: "sprowadz"; oOprawkach: boolean }
  | { rodzaj: "oprawka"; o: OprawkaLupy }
  | { rodzaj: "wszystkie"; filtr: FiltrGalerii; ile: number }
  | { rodzaj: "soczewka"; so: SoczewkaLupy }
  | { rodzaj: "firma"; firma: string; marka: string; barwa: string; ile: number }
  | { rodzaj: "wszystkieSoczewki"; q: string; ile: number }
  /** pytanie o soczewki spoza listy; karta: nic innego nie pasuje, więc to jest główna odpowiedź */
  | { rodzaj: "inne"; q: string; karta: boolean }
  | { rodzaj: "sekcja"; id: string; nazwa: string; opis: string }
  | { rodzaj: "usluga"; usluga: UslugaId; nazwa: string; opis: string }
  | { rodzaj: "strona"; sciezka: string; nazwa: string; opis: string }
  | { rodzaj: "zapytaj"; pytanie: string };

type SlowaP = Ksztalt<(typeof slowaPowloki)["pl"]>;
type SlowaW = Ksztalt<(typeof slowaWspolne)["pl"]>;

export type DaneSzukania = {
  q: string;
  jezyk: Jezyk;
  s: SlowaP;
  w: SlowaW;
  oprawki: readonly OprawkaLupy[];
  soczewki: readonly SoczewkaLupy[];
  salony: readonly Salon[];
  wolne: readonly DzienWolny[];
  ustawienia: { sobotaSkoczow: boolean };
  /** sekcje, do których można przejść (id, nazwa, opis) */
  sekcje: readonly { id: string; nazwa: string; opis: string }[];
  /** czy jest czat (wynik "Zapytaj asystenta") */
  czat: boolean;
  /** czy jest galeria na tej stronie (wynik "Pokaż wszystkie pasujące") */
  galeria: boolean;
};

/* ---------- dopasowanie słów (punkt() z rozpiski) ---------- */
export const slowa = (s: string) => bezOgonkow(s).split(/[^a-z0-9]+/).filter(Boolean);

function lev(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const q = [i];
    for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0));
    p = q;
  }
  return p[b.length];
}

/** odległość od początku słowa tej samej długości albo o literę dłuższego (w "kontkt" jednej litery brakuje) */
const literowka = (t: string, x: string) => Math.min(lev(t, x.slice(0, Math.max(t.length, 4))), lev(t, x.slice(0, t.length + 1)));

export function punkt(t: string, w: readonly string[]): number {
  let m = 0;
  for (const x of w) {
    if (x === t) return 4;
    if (x.startsWith(t)) m = Math.max(m, 3);
    else if (t.length > 4 && x.length > 4 && x.slice(0, 5) === t.slice(0, 5)) m = Math.max(m, 2.4);
    else if (t.length > 3 && x.length > 3 && literowka(t, x) <= (t.length > 6 ? 2 : 1)) m = Math.max(m, 1.6);
  }
  return m;
}

const STOP = new Set(
  (
    "czy macie jest sa w we na do i a o z ze jak jakie jaki jaka ktore ktory moge mozna chce chcialbym chcialabym szukam pokaz pokazcie dla mi sie to ten ta te " +
    "prosze poprosze jakies cos oraz lub and or " +
    "the is are do does you have a an i want show me for with of in on what which any some can please " +
    "avete ce ci sono un una il lo la le gli per con di da in mi voglio cerco mostra mostrami quali che e"
  ).split(" "),
);
const CENA_DO = /(?:do|ponizej|tansze niz|max|maks|maksymalnie|under|below|up to|less than|fino a|sotto|meno di)\s*(\d{2,5})/;
const CENA_OD = /(?:powyzej|drozsze niz|od|over|above|from|more than|oltre|sopra|piu di|da)\s*(\d{2,5})/;
const CENY = /(?:do|ponizej|tansze niz|max|maks|maksymalnie|under|below|up to|less than|fino a|sotto|meno di|powyzej|drozsze niz|od|over|above|from|more than|oltre|sopra|piu di|da)\s*\d{2,5}/g;

/* ---------- słowa do oprawek, sekcji, usług ---------- */
const OGOLNE = "oprawki oprawka okulary frames frame glasses eyewear montature montatura occhiali";
const TYP = {
  korekcyjne: "korekcyjne korekcyjnych optyczne do czytania eyeglasses optical prescription vista correttivi",
  przeciwsloneczne: "przeciwsloneczne przeciwsloneczny sloneczne slonce sun sunglasses sole solari",
};
const DLA = {
  damskie: "damskie damski damska kobiece kobiet women womens woman ladies donna donne femminili",
  meskie: "meskie meski meska mezczyzn men mens man uomo uomini maschili",
  unisex: "unisex uniseks",
};
const MATERIAL = {
  acetat: "acetat acetatowe plastik plastikowe acetate plastic acetato plastica",
  metal: "metal metalowe metalowa metallic metallo metalliche druciane",
};
const NOWOSC = "nowosc nowosci nowe nowy nowa new latest nuovo nuova nuove novita";
/* słowa kształtu i cech z danych (po polsku) z odpowiednikami en/it: "round", "cat eye", "aviator" trafiają tak samo */
const ODPOWIEDNIKI: Record<string, string> = {
  okragle: "okragly okragla round rounded rotondi rotonde tondi",
  kocie: "kot cat eye cateye gatto",
  pilotki: "pilotka aviator aviators pilot pilota lotnicze",
  prostokatne: "prostokatny rectangular rectangle rettangolari",
  kwadratowe: "kwadratowy square quadrati quadrate",
  geometryczne: "geometryczny geometric geometrici",
  szesciokatne: "szesciokat hexagonal hexagon esagonali esagono",
  duze: "duzy large big oversize oversized grandi",
  cienkie: "cienki thin slim sottili",
  lekkie: "lekki light lightweight leggeri",
  grube: "gruby thick bold spessi",
  przezroczyste: "przezroczysty clear transparent trasparenti",
  szylkret: "szylkretowe tortoise tortoiseshell tartaruga",
  szylkretowe: "szylkret tortoise tortoiseshell tartaruga",
  slonce: "sun sole",
  tytan: "tytanowe titanium titanio",
  octan: "acetate acetato",
  jasne: "light chiari",
  ciemne: "dark scuri",
  kolorowe: "colourful colorful colorati",
  dymne: "dymiony smoky smoked fume",
};

/* ---------- soczewki kontaktowe ---------- */
const SOCZEWKI_OGOLNE = slowa("soczewki soczewka soczewke soczewek soczewkami soczewkach lenses lens lenti lente");
/* słowa, które w pytaniu o soczewki niczego nie zawężają */
const SOCZEWKI_BEZ_ZNACZENIA = new Set(
  slowa(
    "kontaktowe kontaktowych kontaktowa contact contacts contatto ile kosztuje kosztuja koszt cena ceny cennik price prices cost much quanto costano prezzo " +
      "sztuk sztuki szt opakowanie pudelko box pack scatola moc moce dioptrie power zamow zamowic kupic kupie order buy ordinare comprare oko oczy wada eye eyes occhi marka firma brand marca",
  ),
);
const SLOWA_OKRESU: Record<SoczewkaLupy["okres"], string> = {
  jednodniowe: "jednodniowe jednodniowa jednodniowych jednodniowki jednorazowe dzienne codzienne daily dailies disposable giornaliere giornaliera monouso",
  dwutygodniowe: "dwutygodniowe dwutygodniowa dwutygodniowych dwutygodniowki tygodniowe biweekly weekly week weeks fortnightly quindicinali bisettimanali settimanali",
  miesieczne: "miesieczne miesieczna miesiecznych miesiac miesiace monthly month months mensili mensile mese",
};
const SLOWA_KONSTRUKCJI: Record<SoczewkaLupy["konstrukcja"], string> = {
  sfera:
    "krotkowzrocznosc krotkowidz krotkowidza krotkowidzow minus minusy minusowe dalekowzrocznosc dalekowidz dalekowidza nadwzrocznosc plus plusy plusowe sferyczne " +
    "myopia myopic nearsighted shortsighted short sight hyperopia farsighted longsighted long spherical miopia miope ipermetropia sferiche",
  toryk: "astygmatyzm astygmatyzmem astygmatyczne toryczne cylinder cylindryczne astigmatism toric astigmatismo toriche astigmatico",
  multi:
    "progresywne multifokalne wieloogniskowe dwuogniskowe starczowzrocznosc prezbiopia dal dali daleko daleka bliz blizy bliska blisko czytania czytanie dodatek " +
    "multifocal progressive bifocal varifocal presbyopia near far distance reading multifocali progressivi bifocali presbiopia vicino lontano lettura",
};
const SLOWA_FIRM: Record<string, string> = {
  acuvue: "acuvue akuvue akuwue akuwju johnson",
  alcon: "alcon alkon",
  cooper: "coopervision cooper vision kuper",
  bausch: "bausch lomb bausz baush bauschlomb",
};
/* jak ludzie zapisują te nazwy */
const PISOWNIA: Record<string, string> = {
  acuvue: "akuvue akuwue akuwju",
  oasys: "oasis oazys",
  dailies: "dejlis dejlies dailis",
  optix: "optics optiks airoptix",
  hydraglyde: "hydraglide",
  biofinity: "biofiniti bajofiniti",
  myday: "majdej mydaily",
  biotrue: "bajotru bajotrue",
  day: "1day",
  oneday: "1day",
};
/* znane soczewki spoza listy: sama nazwa wystarczy, żeby zaproponować sprowadzenie */
const SOCZEWKI_SPOZA_LISTY = slowa(
  "moist trueye precision1 freshlook soflens purevision proclear clariti aquacomfort avaira frequency everclear menicon miru horien gelflex biomedics ortokorekcja ortokeratologia orthokeratology",
);

/* płyn, pojemnik i dobór soczewek to nie prośba o konkretne soczewki: odpowiada sekcja albo usługa */
const OBOK_SOCZEWEK = slowa(
  "plyn plyny plynu roztwor krople pojemnik solution liquid drops case liquido soluzione gocce dobor doboru dobrac dopasowanie przymiarka badanie wizyta umow fitting exam visit appointment applicazione visita",
);

/* po angielsku i włosku "contact" to i kontakt, i soczewki: najpierw formularz, zaraz za nim soczewki */
const KONTAKT = slowa("kontakt contact contatto contatti contattaci contattare");

export function slowaSoczewki(x: SoczewkaLupy): string[] {
  const nazwa = slowa(`${x.nazwa} ${x.marka} ${x.slowa}`);
  return slowa([...nazwa, ...nazwa.map((n) => PISOWNIA[n] ?? ""), SLOWA_FIRM[x.firma] ?? "", SLOWA_OKRESU[x.okres], SLOWA_KONSTRUKCJI[x.konstrukcja]].join(" "));
}
const indeksS = new WeakMap<SoczewkaLupy, string[]>();
const slowaS = (x: SoczewkaLupy) => {
  let w = indeksS.get(x);
  if (!w) indeksS.set(x, (w = slowaSoczewki(x)));
  return w;
};
/** najwięcej soczewek w podpowiedziach: tyle jest dziś najliczniejszego rodzaju (na krótko i dalekowzroczność) */
const ILE_SOCZEWEK = 8;

type WynikSoczewek = { wyniki: Wynik[]; pewne: boolean; temat: boolean };
/** Soczewki do zapytania; temat: pytanie jest o soczewki, choćby nic z listy nie pasowało. */
function szukajSoczewek(d: DaneSzukania, t: readonly string[]): WynikSoczewek {
  const nic: WynikSoczewek = { wyniki: [], pewne: false, temat: false };
  if (!d.sekcje.some((x) => x.id === "soczewki")) return nic;
  const wazne = t.filter((x) => x.length > 1 && !SOCZEWKI_BEZ_ZNACZENIA.has(x) && !/^\d+$/.test(x)),
    ogolne = wazne.filter((x) => x.length > 2 && punkt(x, SOCZEWKI_OGOLNE) >= 2.4),
    reszta = wazne.filter((x) => !ogolne.includes(x)),
    q = d.q.trim();
  if (reszta.some((x) => punkt(x, OBOK_SOCZEWEK) >= 3)) return nic;
  const firma = (id: string): Wynik[] => {
    const jej = d.soczewki.filter((x) => x.firma === id);
    return jej.length ? [{ rodzaj: "firma", firma: id, marka: jej[0].marka, barwa: jej[0].barwa, ile: jej.length }] : [];
  };
  const inne = (karta: boolean): Wynik => ({ rodzaj: "inne", q, karta });

  if (!reszta.length) {
    /* samo "soczewki": do wyboru producenci */
    if (!ogolne.length) return nic;
    const firmy = [...new Set(d.soczewki.map((x) => x.firma))];
    return { wyniki: [...firmy.flatMap(firma), inne(false)], pewne: true, temat: true };
  }
  const oceny = d.soczewki.map((x) => {
    const p = reszta.map((y) => punkt(y, slowaS(x)));
    const wNazwie = slowa(`${x.nazwa} ${x.marka}`);
    /* "dailies" to i nazwa, i jednodniowe: trafienie w nazwę waży dwa razy */
    return { x, suma: p.reduce((a, b) => a + b, 0) + reszta.reduce((a, y) => a + punkt(y, wNazwie), 0), trafione: p.filter((v) => v >= 2.4).length, min: Math.min(...p) };
  });
  /* najpierw całe słowa, potem początki słów, na końcu literówki */
  const wszystkie = oceny.filter((o) => o.min > 0),
    dokladne = wszystkie.filter((o) => o.min >= 2.4),
    cale = dokladne.filter((o) => o.min === 4);
  const lista = (cale.length ? cale : dokladne.length ? dokladne : wszystkie).sort((a, b) => b.suma - a.suma);
  if (lista.length) {
    const producenci = Object.keys(SLOWA_FIRM).filter((id) => reszta.every((x) => punkt(x, slowa(SLOWA_FIRM[id])) >= 2.4));
    return {
      wyniki: [
        ...producenci.flatMap(firma),
        ...lista.slice(0, ILE_SOCZEWEK).map(({ x }): Wynik => ({ rodzaj: "soczewka", so: x })),
        ...(lista.length > ILE_SOCZEWEK ? [{ rodzaj: "wszystkieSoczewki", q, ile: lista.length } as const] : []),
        inne(false),
      ],
      pewne: dokladne.length > 0,
      temat: true,
    };
  }
  /* pytanie o soczewki, których nie ma na liście: propozycja sprowadzenia, a pod nią najbliższe z listy */
  const poNazwie = oceny.filter((o) => reszta.some((y) => y.length > 3 && punkt(y, slowa(`${o.x.nazwa} ${o.x.marka} ${SLOWA_FIRM[o.x.firma] ?? ""}`)) >= 3));
  if (!ogolne.length && !poNazwie.length && !reszta.some((x) => punkt(x, SOCZEWKI_SPOZA_LISTY) >= 2.4)) return nic;
  const blisko = (poNazwie.length ? poNazwie : oceny.filter((o) => o.trafione > 0)).sort((a, b) => b.suma - a.suma).slice(0, 3);
  return { wyniki: [inne(true), ...blisko.map(({ x }): Wynik => ({ rodzaj: "soczewka", so: x }))], pewne: poNazwie.length > 0 || ogolne.length > 0, temat: true };
}

const SLOWA_SEKCJI: Record<string, string> = {
  nowosci: "nowosci nowe najnowsze dojechaly new arrivals latest novita nuove arrivi",
  litery: "tablica litery znaki test wzrok sprawdz chart letters eye test tabella lettere",
  oprawki: "oprawki okulary galeria wszystkie modele katalog frames glasses gallery catalogue montature occhiali galleria",
  wizyta: "umow umowic zapisac zapisz badanie termin wizyta wizyte rezerwacja kalendarz book booking visit appointment exam prenota prenotare visita appuntamento esame",
  soczewki: "soczewki soczewka kontaktowe zamow zamowic moc dioptrie plyn lenses lens contact solution lenti lente contatto liquido",
  salony: "salony salon sklep adres godziny mapa dojazd shops shop store address hours map negozi negozio indirizzo orari mappa",
  kontakt: "kontakt zapytaj pytanie napisz wiadomosc formularz contact ask question message write form contatto contatti chiedi domanda messaggio",
  newsletter: "newsletter biuletyn mailing subskrypcja subscribe subscription iscrizione iscriviti",
};
const SLOWA_USLUG: Record<string, string> = {
  /* "okulista" itp. prowadzi do badania wzroku (nazwa usługi zostaje neutralna) */
  badanie:
    "badanie badania wzroku oczu sprawdzic wzrok refrakcja okulista okulisty okuliste lekarz lekarza optometrysta exam eye test sight optometrist ophthalmologist oculist doctor esame vista controllo oculista optometrista medico",
  soczewki: "dobor dobrac soczewek kontaktowych soczewki fitting contact lens lenses applicazione lenti contatto",
  przymiarka: "przymiarka przymierzyc przymierz przymierzenie fitting try on frames prova provare montature",
};
const SLOWA_STRON = {
  polityka: "polityka prywatnosci prywatnosc ciasteczka cookies rodo dane privacy policy gdpr data informativa riservatezza",
  regulamin: "regulamin zasady warunki rezerwacja odbior terms conditions rules termini condizioni regolamento",
};
const SLOWA_SALONOW: Record<SalonId, string> = {
  skoczow: "skoczow skoczowa skoczowie skoczowem dobner",
  wapienica: "bielsko bielska bielsku biala bialej wapienica wapienicy wapienicka",
};

/** musi: każda grupa słów musi mieć trafienie (np. cena: słowo o koszcie i słowo o badaniu) */
type Faq = { klucz: string; slowa: string; musi?: string | string[] };
const FAQ: Faq[] = [
  { klucz: "sobota", slowa: "sobota sobote soboty sobotnie weekend weekendy saturday saturdays sabato sabati" },
  { klucz: "godziny", slowa: "godziny godzina otwarte otwarci otwarty otwieracie czynne czynny zamkniete kiedy hours open opening closed orari orario aperto aperti chiuso quando" },
  { klucz: "adres", slowa: "gdzie adres dojazd dojechac ulica trafic jestescie where address directions located dove indirizzo arrivare via" },
  { klucz: "telefon", slowa: "telefon telefonu numer zadzwonic dzwonic zadzwon phone call number telephone telefono chiamare numero" },
  { klucz: "ai", slowa: "czlowiek czlowiekiem robot sztuczna inteligencja ai bot konsultant human person real umano persona artificiale" },
  {
    klucz: "wzrok",
    slowa: "widze niewyraznie rozmazane rozmazany bola boli bol oczy oko glowa mety mroczki blurry blurred blur pain hurts headache floaters sfocato sfocata dolore dolori fanno dolgono vedo occhio occhi",
    /* samo "oko" to też "kocie oko" (a "male" to też "małe"): odpowiedź o wzroku tylko przy objawie */
    musi: "widze niewyraznie rozmazane rozmazany bola boli bol mety mroczki blurry blurred blur pain hurts headache floaters sfocato sfocata dolore dolori fanno dolgono",
  },
  { klucz: "twarz", slowa: "twarz twarzy pasuja pasowac ksztalt okragla pociagla face shape suit suits round long viso forma", musi: "twarz twarzy face viso" },
  { klucz: "komputer", slowa: "komputer komputerem komputera komputerze monitor ekran ekranem biuro biurze laptop screen computer office schermo ufficio pc" },
  {
    klucz: "cena",
    slowa: "ile kosztuje koszt kosztuja cena cennik badanie badania price cost costs much exam esame prezzo costo quanto",
    musi: ["ile kosztuje koszt kosztuja cena cennik price cost costs much prezzo costo quanto", "badanie badania exam esame cennik"],
  },
  { klucz: "platnosc", slowa: "platnosc platnosci placic zaplacic zaplata online karta karte blik przelew payment pay paying card pagamento pagare carta" },
  { klucz: "prywatnosc", slowa: "ciasteczka ciasteczek cookies cookie prywatnosc prywatnosci rodo privacy gdpr riservatezza" },
];

export function slowaOprawki(o: OprawkaLupy): string[] {
  const dla = o.dla === "unisex" ? `${DLA.unisex} ${DLA.damskie} ${DLA.meskie}` : DLA[o.dla];
  const wlasne = slowa(`${o.nazwa} ${o.linia} ${o.slowa}`);
  return slowa(
    [
      ...wlasne.map((x) => ODPOWIEDNIKI[x] ?? ""),
      o.nazwa,
      o.linia,
      ...o.kolory.flatMap((k) => [k.nazwa.pl, k.nazwa.en, k.nazwa.it]),
      o.materialOpis.pl,
      o.materialOpis.en,
      o.materialOpis.it,
      TYP[o.typ],
      dla,
      MATERIAL[o.material],
      o.slowa,
      o.nowosc ? NOWOSC : "",
      OGOLNE,
    ].join(" "),
  );
}

const indeks = new WeakMap<OprawkaLupy, string[]>();
const slowaO = (o: OprawkaLupy) => {
  let w = indeks.get(o);
  if (!w) {
    w = slowaOprawki(o);
    indeks.set(o, w);
  }
  return w;
};

/** Kategoria zapytania do statystyk (bez treści zapytania). */
export function kategoria(w: Wynik): string {
  switch (w.rodzaj) {
    case "odp":
      return `odp:${w.klucz}`;
    case "oprawka":
    case "wszystkie":
      return "oprawki";
    case "soczewka":
    case "firma":
    case "wszystkieSoczewki":
    case "inne":
      return "soczewki";
    default:
      return w.rodzaj;
  }
}

export function szukaj(d: DaneSzukania): Wynik[] {
  const { s, w, jezyk } = d;
  const q = bezOgonkow(d.q.trim()).replace(/(\d)\s(?=\d{3}\b)/g, "$1");
  if (!q) return [];
  const cenaDo = q.match(CENA_DO),
    cenaOd = q.match(CENA_OD);
  const wszystkieSlowa = slowa(q.replace(CENY, " ").replace(/\b(zl|zlotych|zloty|pln)\b/g, " "));
  const t = wszystkieSlowa.filter((x) => !STOP.has(x));
  /* "o", "w", "do": to na razie sam początek słowa, więc podpowiadamy to, co się tak zaczyna */
  if (!t.length && !cenaDo && !cenaOd) t.push(...wszystkieSlowa.slice(-1));

  /* jedna, dwie litery to dopiero początek słowa: czarna karta z odpowiedzią czeka na całe ("pc", "ai") */
  const trafia = (x: string, ws: readonly string[]) => punkt(x, ws) >= (x.length < 3 ? 4 : 2.4);

  /* salon, o który chodzi (jeśli jeden) */
  const salonyPasujace = d.salony.filter((sa) => t.some((x) => trafia(x, slowa(SLOWA_SALONOW[sa.id]))));
  const salony = salonyPasujace.length === 1 ? salonyPasujace : d.salony;
  const slowaSalonow = new Set(t.filter((x) => d.salony.some((sa) => trafia(x, slowa(SLOWA_SALONOW[sa.id])))));
  const tBez = t.filter((x) => !slowaSalonow.has(x));

  /* częste pytanie: najwięcej trafionych słów */
  let faq: Faq | null = null,
    najFaq = 0;
  for (const f of FAQ) {
    const k = slowa(f.slowa);
    const ile = t.reduce((a, x) => a + (trafia(x, k) ? 1 : 0), 0);
    if (!ile) continue;
    const grupy = f.musi === undefined ? [] : Array.isArray(f.musi) ? f.musi : [f.musi];
    if (grupy.some((g) => !t.some((x) => punkt(x, slowa(g)) >= 2.4))) continue;
    if (ile > najFaq) {
      najFaq = ile;
      faq = f;
    }
  }

  const suma = (ws: readonly string[], luz: boolean, tt: readonly string[]) => {
    let wynik = 0;
    for (const x of tt) {
      const v = punkt(x, ws);
      if (!v) {
        if (luz) continue;
        return 0;
      }
      wynik += v;
    }
    return wynik;
  };

  /* każde trafione słowo pasuje dokładnie albo początkiem (nie tylko literówką) */
  const pewne = (ws: readonly string[], luz: boolean, tt: readonly string[]) =>
    tt.every((x) => {
      const v = punkt(x, ws);
      return v ? v >= 2.4 : luz;
    });
  const liczOprawki = (luz: boolean) => {
    const lista = d.oprawki
      .map((o) => ({ o, p: tBez.length ? suma(slowaO(o), luz, tBez) : cenaDo || cenaOd ? 1 : 0, dokladna: pewne(slowaO(o), luz, tBez) }))
      .filter((x) => x.p > 0 && (!cenaDo || x.o.cena <= +cenaDo[1]) && (!cenaOd || x.o.cena >= +cenaOd[1]));
    /* literówki liczą się tylko wtedy, gdy nic nie pasuje dokładnie ("kocie" nie łapie "kobiece") */
    const dokladne = lista.filter((x) => x.dokladna);
    /* najpierw ta, która ma to w nazwie albo kolorze: "złote" to złota oprawka, nie złote nity w szylkrecie */
    const wprost = (o: OprawkaLupy) => {
      const ws = slowa([o.nazwa, ...o.kolory.flatMap((k) => [k.nazwa.pl, k.nazwa.en, k.nazwa.it]), o.materialOpis.pl, o.materialOpis.en, o.materialOpis.it].join(" "));
      return tBez.filter((x) => punkt(x, ws) >= 2.4).length;
    };
    return (dokladne.length ? dokladne : lista).map((x) => ({ ...x, n: wprost(x.o) })).sort((a, b) => b.n - a.n || b.p - a.p || a.o.cena - b.o.cena);
  };
  const liczSekcje = (luz: boolean) =>
    t.length
      ? d.sekcje
          .map((x) => ({ x, p: suma(slowa(`${SLOWA_SEKCJI[x.id] ?? ""} ${x.nazwa} ${x.opis}`), luz, t) }))
          .filter((x) => x.p > 0)
          .sort((a, b) => b.p - a.p)
          .slice(0, 3)
      : [];
  const liczUslugi = (luz: boolean) =>
    t.length
      ? USLUGI_NA_STRONIE.map((u) => ({ u, p: suma(slowa(`${SLOWA_USLUG[u]} ${NAZWY_USLUG[u].pl} ${NAZWY_USLUG[u].en} ${NAZWY_USLUG[u].it}`), luz, t) }))
          .filter((x) => x.p > 0)
          .sort((a, b) => b.p - a.p)
          .slice(0, 2)
      : [];
  const liczStrony = (luz: boolean) =>
    t.length
      ? (["polityka", "regulamin"] as const)
          .map((k) => ({ k, p: suma(slowa(SLOWA_STRON[k]), luz, t) }))
          .filter((x) => x.p > 0)
          .sort((a, b) => b.p - a.p)
      : [];

  const soczewki = szukajSoczewek(d, tBez);
  let oprawki = liczOprawki(false),
    sekcje = liczSekcje(false),
    uslugi = liczUslugi(false),
    strony = liczStrony(false),
    luz = false;
  if (t.length > 1 && !soczewki.temat && !oprawki.length && !sekcje.length && !uslugi.length && !strony.length && !faq && !salonyPasujace.length) {
    oprawki = liczOprawki(true);
    sekcje = liczSekcje(true);
    uslugi = liczUslugi(true);
    strony = liczStrony(true);
    luz = true;
  }
  /* oprawki i soczewki: literówka po jednej stronie przegrywa z dokładnym trafieniem po drugiej */
  if (soczewki.pewne && !oprawki[0]?.dokladna) oprawki = [];
  else if (oprawki[0]?.dokladna && !soczewki.pewne) soczewki.wyniki = [];
  /* pytanie o kontakt: trafienia tylko z literówki ustępują formularzowi */
  const oKontakt =
    !faq &&
    !soczewki.pewne &&
    d.sekcje.some((x) => x.id === "kontakt") &&
    t.some((x) => x.length > 3 && !x.startsWith("kontaktow") && punkt(x, KONTAKT) > 0) &&
    !t.some((x) => punkt(x, SOCZEWKI_OGOLNE) >= 2.4 || punkt(x, OBOK_SOCZEWEK) >= 3);
  if (oKontakt) {
    soczewki.wyniki = [];
    if (!oprawki[0]?.dokladna) oprawki = [];
  }
  /* oprawki tylko, gdy pytanie naprawdę o nie: inaczej "telefon" nie pokazuje wszystkich oprawek przez słowo ogólne */
  if (faq && !cenaDo && !cenaOd && oprawki.length && oprawki[0].p < 2.4 * Math.max(1, tBez.length)) oprawki = [];

  const wyniki: Wynik[] = [];
  const dniNazwy = s.dni;
  const opisGodzin = (sa: Salon) =>
    godzinyOpis(sa, dniNazwy)
      .map((r) => `${r.dni} ${r.godziny ?? s.zamkniete}`)
      .join(", ");
  const akcjeTel = (lista: readonly Salon[]): Akcja[] =>
    lista.map((sa) => ({ rodzaj: "tel", numer: sa.telefon, etykieta: `${s.lupa.zadzwon}: ${sa.miasto}`, salon: sa.id }));
  const akcjeMapa = (lista: readonly Salon[]): Akcja[] =>
    lista.map((sa) => ({ rodzaj: "mapa", href: sa.mapa, etykieta: lista.length > 1 ? `${s.lupa.mapa}: ${sa.miasto}` : s.lupa.mapa, salon: sa.id }));
  const gdzie = (sa: Salon) => sa.miastoMiejscownik[jezyk] || sa.miastoMiejscownik.pl;

  if (faq) {
    const o = s.odpowiedzi;
    let tekst: string[] = [];
    let akcje: Akcja[] = [];
    switch (faq.klucz) {
      case "sobota": {
        const sob = najblizszaSobota();
        tekst = salony.map((sa) => {
          const zwykle = sa.godziny[5];
          if (!zwykle) return o.sobotaZamkniete(gdzie(sa));
          const g = godzinyWDniu(sa, sob, d.wolne, d.ustawienia);
          if (!g.godziny) return o.sobotaWyjatek(gdzie(sa));
          return o.sobotaOtwarte(gdzie(sa), g.godziny.od.replace(/^0/, ""), g.godziny.do.replace(/^0/, ""));
        });
        akcje = akcjeTel(salony.filter((sa) => sa.godziny[5]));
        break;
      }
      case "godziny":
        tekst = salony.map((sa) => o.godziny(sa.miasto, opisGodzin(sa)));
        akcje = [{ rodzaj: "sekcja", id: "salony", etykieta: w.sekcje.salony }];
        break;
      case "adres":
        tekst = salony.map((sa) => o.adres(sa.miasto, `${sa.ulica}, ${sa.kod} ${sa.miasto}`));
        akcje = akcjeMapa(salony);
        break;
      case "telefon":
        tekst = salony.map((sa) => o.telefon(sa.miasto, sa.telefon));
        akcje = akcjeTel(salony);
        break;
      case "ai":
        tekst = [o.ai(salony[0]?.telefon ?? "")];
        akcje = akcjeTel(salony.slice(0, 1));
        break;
      case "wzrok":
        tekst = [o.wzrok];
        akcje = [{ rodzaj: "wizyta", etykieta: NAZWY_USLUG.badanie[jezyk], usluga: "badanie" }];
        break;
      case "twarz":
        tekst = [o.twarz];
        akcje = [
          { rodzaj: "wizyta", etykieta: NAZWY_USLUG.przymiarka[jezyk], usluga: "przymiarka" },
          { rodzaj: "sekcja", id: "oprawki", etykieta: w.sekcje.oprawki },
        ];
        break;
      case "komputer":
        tekst = [o.komputer];
        akcje = [{ rodzaj: "wizyta", etykieta: NAZWY_USLUG.badanie[jezyk], usluga: "badanie" }];
        break;
      case "cena":
        tekst = [o.cena];
        akcje = akcjeTel(salony);
        break;
      case "platnosc":
        tekst = [o.platnosc];
        akcje = [{ rodzaj: "strona", sciezka: "/regulamin", etykieta: s.lupa.regulamin }];
        break;
      case "prywatnosc":
        tekst = [o.prywatnosc];
        akcje = [{ rodzaj: "strona", sciezka: "/polityka-prywatnosci", etykieta: s.lupa.polityka }];
        break;
    }
    if (tekst.length) wyniki.push({ rodzaj: "odp", klucz: faq.klucz, tekst, akcje });
  } else if (salonyPasujace.length === 1 && !oprawki.length) {
    /* sama nazwa miasta: karta salonu */
    const sa = salonyPasujace[0];
    wyniki.push({
      rodzaj: "odp",
      klucz: "salon",
      tekst: [`${sa.nazwa}, ${sa.ulica}, ${sa.kod} ${sa.miasto}`, opisGodzin(sa), sa.telefon],
      akcje: [...akcjeTel([sa]), ...akcjeMapa([sa]), { rodzaj: "wizyta", etykieta: s.lupa.umow, salon: sa.id }],
    });
  }

  const pytanieOOprawki = !!(cenaDo || cenaOd) || tBez.some((x) => punkt(x, slowa(`${OGOLNE} ${TYP.korekcyjne} ${TYP.przeciwsloneczne}`)) >= (x.length > 3 ? 3 : 4));
  /* "occhi" (oczy) zaczyna się jak "occhiali": przy pytaniu o objawy nie proponujemy sprowadzenia oprawek */
  const oObjawach = wyniki.some((w) => w.rodzaj === "odp" && w.klucz === "wzrok");
  if (!oprawki.length && !oObjawach && !soczewki.temat && !uslugi.length && (pytanieOOprawki || (luz && sekcje[0]?.x.id === "oprawki")))
    wyniki.push({ rodzaj: "sprowadz", oOprawkach: true });

  for (const { o } of oprawki.slice(0, 5)) wyniki.push({ rodzaj: "oprawka", o });
  if (d.galeria && (oprawki.length > 5 || ((cenaDo || cenaOd) && oprawki.length > 1))) {
    wyniki.push({
      rodzaj: "wszystkie",
      ile: oprawki.length,
      filtr: {
        ...(tBez.length ? { szukaj: tBez.join(" ") } : {}),
        ...(cenaOd ? { cenaOd: +cenaOd[1] } : {}),
        ...(cenaDo ? { cenaDo: +cenaDo[1] } : {}),
      },
    });
  }
  wyniki.push(...soczewki.wyniki);
  if (oKontakt) {
    const pierwsze = ["kontakt", "soczewki"].flatMap((id) => d.sekcje.filter((x) => x.id === id));
    for (const x of pierwsze) wyniki.push({ rodzaj: "sekcja", id: x.id, nazwa: x.nazwa, opis: x.opis });
    sekcje = sekcje.filter(({ x }) => !pierwsze.includes(x));
  } else if (sekcje[0] && uslugi[0] && sekcje[0].p > uslugi[0].p) {
    /* sekcja trafiona lepiej niż usługa stoi pierwsza */
    const { x } = sekcje[0];
    wyniki.push({ rodzaj: "sekcja", id: x.id, nazwa: x.nazwa, opis: x.opis });
    sekcje = sekcje.slice(1);
  }
  for (const { u } of uslugi) wyniki.push({ rodzaj: "usluga", usluga: u, nazwa: NAZWY_USLUG[u][jezyk], opis: s.lupa.umow });
  for (const { x } of sekcje) wyniki.push({ rodzaj: "sekcja", id: x.id, nazwa: x.nazwa, opis: x.opis });
  for (const { k } of strony)
    wyniki.push({
      rodzaj: "strona",
      sciezka: k === "polityka" ? "/polityka-prywatnosci" : "/regulamin",
      nazwa: k === "polityka" ? s.lupa.polityka : s.lupa.regulamin,
      opis: s.lupa.naStronie,
    });

  if (!wyniki.length) wyniki.push({ rodzaj: "sprowadz", oOprawkach: !d.sekcje.some((x) => x.id === "soczewki") });
  if (d.czat) wyniki.push({ rodzaj: "zapytaj", pytanie: d.q.trim() });
  return wyniki;
}
