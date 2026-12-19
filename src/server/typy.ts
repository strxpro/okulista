import { z } from "zod";
import { KOLEKCJE, OBSZARY, ROLE, SALONY, TEMATY_NEWSLETTERA, USLUGI, type Kolekcja } from "@/lib/typy-wspolne";

/*
 * Schematy wszystkich danych (zod). Jedno źródło prawdy dla magazynu (src/server/baza.ts), API i panelu.
 * Plik jest czysty (bez Node), więc komponent klienta może brać z niego typy: import type { Oprawka } from "@/server/typy".
 *
 * ZMIANY SCHEMATU: nowe pole dodawaj z .default(...) albo .optional(), żeby istniejące pliki dane/*.json dalej
 * się wczytywały. Jeśli plik przestanie pasować, baza odłoży go jako dane/<kolekcja>.json.zly-<czas> i wczyta seed.
 */

/* ---------- klocki ---------- */
export const Trojka = z.object({ pl: z.string(), en: z.string(), it: z.string() });
export const Data = z.iso.date(); /* YYYY-MM-DD w strefie Europe/Warsaw */
export const Czas = z.iso.datetime({ offset: true }); /* ISO 8601, np. 2026-12-15T08:00:00.000Z */
export const Godzina = z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, "Godzina w formacie GG:MM");
export const Id = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9][a-z0-9_-]*$/, "Identyfikator: małe litery, cyfry i myślniki");
export const Telefon = z
  .string()
  .trim()
  .min(6, "Podaj numer telefonu")
  .max(30)
  .regex(/^\+?[\d\s-]{6,}$/, "Numer telefonu może mieć tylko cyfry, spacje i myślniki");
export const Email = z.email("Sprawdź adres e-mail").max(200);
export const SalonIdS = z.enum(SALONY);
export const UslugaIdS = z.enum(USLUGI);
export const JezykS = z.enum(["pl", "en", "it"]);
export const ObszarS = z.enum(OBSZARY);
export const RolaS = z.enum(ROLE);
export const PoziomS = z.union([z.literal(0), z.literal(1), z.literal(2)]);
export const StanSalonow = z.object({ skoczow: z.number().int().min(0), wapienica: z.number().int().min(0) });

/* ---------- oprawki ---------- */
export const Kolor = z.object({
  /** fragment nazwy pliku w galerii: "rozowe-zloto" */
  slug: Id,
  nazwa: Trojka,
  hex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});
export const Oprawka = z.object({
  id: Id,
  nazwa: z.string().min(1),
  /** linia / krótki podpis pod nazwą (w rozpisce pole m) */
  linia: z.string(),
  /** cena w złotych, bez groszy */
  cena: z.number().int().min(0),
  typ: z.enum(["korekcyjne", "przeciwsloneczne"]),
  dla: z.enum(["unisex", "damskie", "meskie"]),
  material: z.enum(["acetat", "metal"]),
  materialOpis: Trojka,
  opis: Trojka,
  /** jak na zauszniku: "49□21 145" (szkło, mostek, zausznik w mm) */
  wymiar: z.string(),
  /** gramy */
  waga: z.number().int().min(1),
  kolory: z.array(Kolor).min(1),
  /** sztuki na półce w każdym salonie */
  stan: StanSalonow,
  nowosc: z.boolean(),
  /** względna popularność do sortowania i przykładowych statystyk (1 = przeciętnie) */
  popularnosc: z.number().min(0),
  /** słowa do wyszukiwarki (lupa, czat), po polsku */
  slowa: z.string(),
  aktywna: z.boolean().default(true),
  dodano: Data,
  /**
   * zdjęcia dodane przez bota Telegram (src/server/zdjecia.ts): nazwy plików z haszem, bez rozszerzenia, pierwsze = kafel.
   * Pliki: /api/zdjecia/<plik>.webp (1080 x 810), <plik>-540.webp, <plik>-1600.webp. Brak pola = zdjęcia z public/ jak dotąd.
   */
  foto: z.object({ pliki: z.array(z.string().regex(/^(?=.{14,72}$)[a-z0-9]+(?:-[a-z0-9]+)*-[0-9a-f]{12}$/)).min(1).max(4) }).optional(),
});
export type Oprawka = z.infer<typeof Oprawka>;

/** manifest zdjęć z Blendera: public/galeria/galeria.json */
export const ManifestGalerii = z.object({
  katy: z.array(z.string()),
  oprawki: z.record(z.string(), z.record(z.string(), z.object({ katy: z.array(z.string()), glebia: z.array(z.string()), v: z.number().optional() }))),
});
export type ManifestGalerii = z.infer<typeof ManifestGalerii>;

/* ---------- salony i dni wolne ---------- */
const Przedzial = z.object({ od: Godzina, do: Godzina });
export const Salon = z.object({
  id: SalonIdS,
  /** nazwa na szyldzie: "Optyka Dobner", "Optyka Wapienica" */
  nazwa: z.string(),
  miasto: z.string(),
  /** forma "w ...": "w Skoczowie", "w Bielsku-Białej" */
  miastoMiejscownik: Trojka,
  ulica: z.string(),
  kod: z.string(),
  telefon: z.string(),
  email: z.string().optional(),
  /** 7 pozycji od poniedziałku; null = zamknięte */
  godziny: z.array(Przedzial.nullable()).length(7),
  /** link do mapy (wyszukiwanie po adresie, bez współrzędnych) */
  mapa: z.url(),
  kolejnosc: z.number().int(),
});
export type Salon = z.infer<typeof Salon>;

export const DzienWolny = z.object({
  id: Id,
  data: Data,
  salon: z.union([SalonIdS, z.literal("oba")]),
  nazwa: Trojka,
  rodzaj: z.enum(["swieto", "zamkniete", "krotsze"]),
  /** tylko dla rodzaj "krotsze" */
  godziny: Przedzial.optional(),
});
export type DzienWolny = z.infer<typeof DzienWolny>;

/* ---------- wizyty, zapytania, rezerwacje ---------- */
const Zrodlo = z.enum(["strona", "panel", "czat", "telefon", "telegram"]);
export const Wizyta = z.object({
  id: Id,
  salon: SalonIdS,
  data: Data,
  godzina: Godzina,
  usluga: UslugaIdS,
  /** imię i nazwisko albo samo imię, tak jak klient wpisał */
  imie: z.string().min(1).max(120),
  telefon: Telefon,
  email: Email.optional(),
  /** oprawka do przymiarki */
  oprawkaId: Id.optional(),
  klientId: Id.optional(),
  /** notatka salonu. NIE na dane o zdrowiu (te tylko w karcie klienta, za zgodą) */
  notatka: z.string().max(500).default(""),
  zgodaKontakt: z.boolean(),
  status: z.enum(["nowa", "potwierdzona", "odbyta", "odwolana", "nieobecnosc"]),
  zrodlo: Zrodlo,
  jezyk: JezykS.default("pl"),
  utworzono: Czas,
  zmieniono: Czas,
});
export type Wizyta = z.infer<typeof Wizyta>;

/** moc szkła, np. "-1,25" albo "+0,50" (dane o zdrowiu: tylko za wyraźną zgodą) */
const Moc = z.string().regex(/^[+\-−]?\d{1,2}([.,]\d{2})?$/, "Moc w formacie -1,25");

export const Zapytanie = z
  .object({
    id: Id,
    /** "soczewki" = pytanie o soczewki na zamówienie; bez pola: zwykłe pytanie (oprawki, kontakt) */
    rodzaj: z.literal("soczewki").optional(),
    salon: SalonIdS.nullable(),
    oprawki: z.array(z.object({ id: Id, kolor: z.string().optional() })).default([]),
    imie: z.string().min(1).max(120),
    telefon: Telefon.optional(),
    email: Email.optional(),
    wiadomosc: z.string().max(2000).default(""),
    zgodaKontakt: z.literal(true),
    /** moce z pytania o soczewki (dane o zdrowiu: tylko za wyraźną zgodą, w panelu tylko dla roli z prawem "wzrok") */
    moce: z.object({ prawe: Moc, lewe: Moc }).optional(),
    zgodaZdrowie: z.boolean().optional(),
    status: z.enum(["nowe", "w-toku", "zalatwione"]),
    odpowiedz: z.string().max(2000).optional(),
    zrodlo: Zrodlo,
    jezyk: JezykS.default("pl"),
    utworzono: Czas,
    zmieniono: Czas,
  })
  .refine((q) => !q.moce || q.zgodaZdrowie, { error: "Moce zapisujemy tylko za zgodą na dane o zdrowiu.", path: ["zgodaZdrowie"] });
export type Zapytanie = z.infer<typeof Zapytanie>;

const SzczegolyOka = z.object({ cylinder: Moc.optional(), os: z.number().int().min(0).max(180).optional(), dodatek: z.enum(["LOW", "MED", "HIGH"]).optional() });
export const Zamowienie = z
  .object({
    id: Id,
    /** numer dla klienta, np. "R-2612-014" */
    numer: z.string(),
    salon: SalonIdS,
    pozycje: z
      .array(
        z.object({
          rodzaj: z.enum(["oprawka", "soczewki", "inne"]),
          produktId: Id,
          kolor: z.string().optional(),
          nazwa: z.string(),
          ilosc: z.number().int().min(1).max(20),
          cena: z.number().int().min(0),
        }),
      )
      .min(1),
    imie: z.string().min(1).max(120),
    telefon: Telefon,
    email: Email.optional(),
    zgodaKontakt: z.boolean(),
    /** wyraźna zgoda na przechowanie danych o wzroku (moce soczewek) */
    zgodaZdrowie: z.boolean().default(false),
    moce: z
      .object({
        prawe: Moc.optional(),
        lewe: Moc.optional(),
        /** cylinder i oś (astygmatyzm) albo dodatek do bliży, osobno dla oka */
        szczegoly: z.object({ prawe: SzczegolyOka, lewe: SzczegolyOka }).optional(),
      })
      .optional(),
    /** soczewki z katalogu: krzywizna, średnica i na jak długo (bez mocy, te są w polu moce) */
    soczewki: z
      .object({
        soczewka: Id,
        bc: z.number(),
        srednica: z.number(),
        miesiace: z.number().int().min(1).max(24),
        dni: z.number().int().min(1).max(800),
        /** dzień zamówienia + dni */
        koniec: Data,
      })
      .optional(),
    status: z.enum(["nowe", "potwierdzone", "gotowe", "odebrane", "anulowane"]),
    /** do kiedy salon trzyma rezerwację */
    wazneDo: Data,
    uwagi: z.string().max(500).default(""),
    zrodlo: Zrodlo,
    jezyk: JezykS.default("pl"),
    utworzono: Czas,
    zmieniono: Czas,
  })
  .refine((z) => !z.moce || z.zgodaZdrowie, { message: "Moce soczewek zapisujemy tylko za zgodą na dane o wzroku", path: ["moce"] });
export type Zamowienie = z.infer<typeof Zamowienie>;

/* ---------- magazyn i zamówienia u dostawców ---------- */
export const PozycjaMagazynu = z.object({
  id: Id,
  rodzaj: z.enum(["soczewki", "plyn", "akcesoria"]),
  nazwa: Trojka,
  opis: Trojka.optional(),
  producent: z.string(),
  /** np. "6 sztuk", "360 ml" */
  opakowanie: z.string(),
  okres: z.enum(["jednodniowe", "dwutygodniowe", "miesieczne"]).optional(),
  cena: z.number().int().min(0),
  stan: StanSalonow,
  dostawca: z.string(),
  /** pokazywana na stronie (sekcja Soczewki, ponowne zamówienie) */
  naStronie: z.boolean(),
  /** własne zdjęcie salonu zamiast pudełka rysowanego na stronie, np. "/soczewki/biofinity-6.webp" (plik w public/soczewki) */
  zdjecie: z
    .string()
    .regex(/^\/soczewki\/[a-z0-9-]+\.(webp|avif|jpg|png)$/)
    .optional(),
});
export type PozycjaMagazynu = z.infer<typeof PozycjaMagazynu>;

export const Automat = z.object({
  /** automatyczne zamówienia u dostawcy, gdy stan spadnie do progu */
  wlaczony: z.boolean(),
  /** "kończy się" = tyle sztuk lub mniej w salonie */
  prog: z.number().int().min(0).max(50),
  /** ile sztuk domówić */
  ilosc: z.number().int().min(1).max(100),
  /** zamówienie z automatu czeka na zatwierdzenie w panelu (true) albo idzie od razu (false) */
  zatwierdzanie: z.boolean().default(true),
});
export const Magazyn = z.object({
  pozycje: z.array(PozycjaMagazynu),
  automat: Automat,
  /** która wersja katalogu soczewek jest już dopisana (src/features/soczewki/serwer.ts) */
  katalogSoczewek: z.number().int().optional(),
});
export type Magazyn = z.infer<typeof Magazyn>;

export const ZamowienieHurt = z.object({
  id: Id,
  dostawca: z.string(),
  salon: SalonIdS,
  pozycje: z.array(z.object({ rodzaj: z.enum(["oprawka", "magazyn"]), id: Id, nazwa: z.string(), kolor: z.string().optional(), ilosc: z.number().int().min(1) })).min(1),
  status: z.enum(["czeka", "zatwierdzone", "wyslane", "dostarczone", "odrzucone"]),
  powod: z.enum(["automat", "reczne", "klient"]),
  kto: z.string().optional(),
  utworzono: Czas,
  zmieniono: Czas,
});
export type ZamowienieHurt = z.infer<typeof ZamowienieHurt>;

/* ---------- klienci (dane osobowe; wzrok = dane o zdrowiu) ---------- */
const Oko = z.object({ sfera: Moc, cylinder: Moc.optional(), os: z.number().int().min(0).max(180).optional(), dodatek: Moc.optional() });
export const BadanieWzroku = z.object({ data: Data, prawe: Oko, lewe: Oko, pd: z.number().min(40).max(80).optional(), uwagi: z.string().max(500).default("") });
export const Zgoda = z.object({ zgoda: z.boolean(), data: Data.optional() });
export const Klient = z
  .object({
    id: Id,
    imie: z.string(),
    nazwisko: z.string(),
    telefon: z.string(),
    email: z.string().default(""),
    salon: SalonIdS,
    zgody: z.object({ kontakt: Zgoda, wzrok: Zgoda }),
    wizyty: z.array(z.object({ data: Data, usluga: z.string() })).default([]),
    zakupy: z.array(z.object({ co: z.string(), data: Data, kwota: z.number().int() })).default([]),
    /** wyniki badań: tylko gdy zgody.wzrok.zgoda; widoczne tylko z uprawnieniem "wzrok" */
    wzrok: z.array(BadanieWzroku).default([]),
    notatka: z.string().default(""),
    zrodlo: z.enum(["reczne", "strona", "import"]),
    utworzono: Czas,
  })
  .refine((k) => k.wzrok.length === 0 || k.zgody.wzrok.zgoda, { message: "Wyniki badań tylko za zgodą klienta", path: ["wzrok"] });
export type Klient = z.infer<typeof Klient>;

/* ---------- pracownicy i uprawnienia ---------- */
export const Prawa = z.record(ObszarS, PoziomS);
export const Pracownik = z.object({
  id: Id,
  imie: z.string(),
  nazwisko: z.string(),
  /** login */
  email: z.string(),
  rola: RolaS,
  salony: z.array(SalonIdS).min(1),
  prawa: z.object(Object.fromEntries(OBSZARY.map((o) => [o, PoziomS])) as Record<(typeof OBSZARY)[number], typeof PoziomS>),
  /** scrypt; null dla zaproszonego, który jeszcze nie ustawił hasła */
  haslo: z.object({ sol: z.string(), skrot: z.string() }).nullable(),
  stan: z.enum(["aktywny", "zaproszony", "zablokowany"]),
  zaproszenie: z.object({ kod: z.string(), wazneDo: Czas }).optional(),
  /** podbicie unieważnia wszystkie sesje (wyloguj wszędzie, zmiana hasła) */
  wersjaSesji: z.number().int().min(0),
  /** logowanie dwuetapowe (w demo tylko przełącznik w panelu, bez kodów) */
  dwuetapowe: z.boolean().optional(),
  ostatnieLogowanie: Czas.optional(),
  utworzono: Czas,
});
export type Pracownik = z.infer<typeof Pracownik>;
/** pracownik bez hasła i kodu zaproszenia: tylko to wolno wysłać do przeglądarki */
export type PracownikJawny = Omit<Pracownik, "haslo" | "zaproszenie"> & { maHaslo: boolean };

/* ---------- ustawienia ---------- */
export const UstawieniaTelegrama = z.object({
  raporty: z.boolean(),
  /** 1 = poniedziałek ... 7 = niedziela */
  dni: z.array(z.number().int().min(1).max(7)),
  godziny: z.array(Godzina).min(1).max(6),
  statystyki: z.boolean(),
  mile: z.boolean(),
  /** język raportu (panel: Ustawienia, "Język raportu") */
  jezyk: z.enum(["pl", "en", "it"]).default("pl"),
  /** krótka wiadomość o nowej wizycie, zapytaniu, rezerwacji, soczewkach (bez imion); brak pola = wyłączone (funkcja telegram) */
  powiadomienia: z.boolean().optional(),
});
export const Ustawienia = z.object({
  /** false = najbliższa sobota w Skoczowie zamknięta (przełącznik "Sobota w Skoczowie") */
  sobotaSkoczow: z.boolean(),
  motywPanelu: z.enum(["jasny", "ciemny"]),
  /** ile dni salon trzyma rezerwację z odbiorem */
  dniRezerwacji: z.number().int().min(1).max(30),
  /** z ilu miesięcy naprzód można rezerwować wizyty (koniec 3. miesiąca po bieżącym) */
  miesiaceWizyt: z.number().int().min(1).max(6),
  czatWlaczony: z.boolean(),
  telegram: UstawieniaTelegrama,
});
export type Ustawienia = z.infer<typeof Ustawienia>;

/* ---------- statystyki bez ciasteczek ---------- */
export const TypZdarzenia = z.enum([
  "odslona",
  "sekcja",
  "oprawka",
  "szukaj",
  "wizyta",
  "zapytanie",
  "rezerwacja",
  "czat",
  "czat-salon",
  "jezyk",
  "telefon",
  "mapa",
  "wejscie-pominiete",
]);
export const Zdarzenie = z.object({
  t: Czas,
  typ: TypZdarzenia,
  sciezka: z.string().max(200).optional(),
  jezyk: JezykS.optional(),
  sekcja: z.string().max(40).optional(),
  oprawkaId: Id.optional(),
  salon: SalonIdS.optional(),
  /** skąd przyszła wizyta: tylko kategoria, nigdy pełny adres */
  zrodlo: z.enum(["google", "mapy", "wprost", "facebook", "instagram", "inne"]).optional(),
  urzadzenie: z.enum(["telefon", "komputer", "tablet"]).optional(),
  /** krótka wartość bez danych osobowych (np. temat czatu, kategoria wyszukiwania) */
  wartosc: z.string().max(60).optional(),
  /** zdarzenie z danych przykładowych (seed) */
  demo: z.boolean().optional(),
});
export type Zdarzenie = z.infer<typeof Zdarzenie>;

/* ---------- historia zmian (cofanie) ---------- */
export const WpisHistorii = z.object({
  id: Id,
  t: Czas,
  kto: z.object({ id: z.string(), nazwa: z.string() }),
  kolekcja: z.enum(KOLEKCJE),
  rekordId: z.string().optional(),
  akcja: z.enum(["dodaj", "zmien", "usun"]),
  /** po polsku, do listy w panelu i w Telegramie: "Zmiana stanu: Kocie oko, Skoczów 1 -> 0" */
  opis: z.string(),
  przed: z.unknown().optional(),
  po: z.unknown().optional(),
  cofnieto: Czas.optional(),
});
export type WpisHistorii = z.infer<typeof WpisHistorii>;

/* ---------- Telegram (stan bota; tokena tu NIE ma, leży w .env) ---------- */
export const StanTelegrama = z.object({
  /** sparowany czat właściciela: jedyny, do którego bot pisze */
  czat: z.object({ id: z.number().int(), imie: z.string().optional(), od: Czas }).nullable(),
  kod: z.object({ wartosc: z.string(), wazneDo: Czas }).nullable(),
  /** próby parowania z obcych czatów (limit 6 na godzinę): id czatu -> znaczniki czasu */
  proby: z.record(z.string(), z.array(Czas)).default({}),
  /** czaty, które dostały już jedno zdanie "To bot salonu..." */
  obcy: z.array(z.number().int()).default([]),
  /** offset getUpdates */
  offset: z.number().int().default(0),
  /** klucze wysłanych raportów "YYYY-MM-DD GG:MM", żeby nie wysłać dwa razy */
  raporty: z.array(z.string()).default([]),
  /* pola funkcji telegram (opcjonalne, stare pliki dalej się wczytują; kształt zmian sprawdza src/server/telegram/zmiany.ts) */
  /** propozycje zmian na stronie z wiadomości właściciela, czekające na "Zatwierdź" */
  propozycje: z
    .array(
      z.object({
        id: z.string().max(16),
        t: Czas,
        status: z.enum(["czeka", "zatwierdzona", "odrzucona", "wygasla"]),
        opis: z.string().max(2000),
        zmiany: z.array(z.unknown()).max(10),
        wiadomosc: z.number().int().optional(),
      }),
    )
    .optional(),
  /** wysłane wiadomości z harmonogramu, próby i powiadomienia (do statystyk i limitu), najwyżej 300 ostatnich */
  wyslane: z.array(z.object({ t: Czas, rodzaj: z.enum(["raport", "test", "powiadomienie"]) })).optional(),
  /** od kiedy obowiązują bieżące pory raportów (pora sprzed zmiany ustawień nie wysyła raportu od razu) */
  ustawieniaOd: z.object({ klucz: z.string(), t: Czas }).optional(),
  /** jednorazowe przeniesienie parowania z podglądu rozpiski (serwer/dane/telegram.json) */
  przeniesiono: Czas.optional(),
  /** karty oprawek w bocie (nowa ze zdjęcia albo poprawki istniejącej); kształt sprawdza src/server/telegram/szkice.ts */
  szkice: z.array(z.unknown()).max(12).optional(),
});
export type StanTelegrama = z.infer<typeof StanTelegrama>;

/* ---------- przypomnienia o końcu zapasu soczewek (src/server/przypomnienia.ts) ---------- */
export const StanPrzypomnienia = z.enum(["czeka", "wysylane", "wyslane", "blad", "wypisane"]);
/** Adres e-mail i nazwa soczewek, o które klient sam poprosił. Bez mocy i bez nazwiska. */
export const Przypomnienie = z.object({
  id: Id,
  email: Email,
  /** nazwa soczewek, np. "Acuvue Oasys 1-Day" */
  produkt: z.string().min(1).max(160),
  zamowienieId: Id,
  jezyk: JezykS.default("pl"),
  /** dzień, w którym kończy się zapas */
  koniec: Data,
  /** dzień wysłania: tydzień przed końcem */
  wyslijDnia: Data,
  stan: StanPrzypomnienia.default("czeka"),
  utworzono: Czas,
  zmieniono: Czas,
});
export type Przypomnienie = z.infer<typeof Przypomnienie>;

/* ---------- newsletter "Bądź na bieżąco" (src/features/newsletter) ---------- */
export const TematS = z.enum(TEMATY_NEWSLETTERA);
export const Abonent = z.object({
  id: Id,
  /** małymi literami; jeden wpis na adres */
  email: Email,
  tematy: z.array(TematS).min(1),
  jezyk: JezykS.default("pl"),
  /** kiedy i na jaką wersję zdania zgody */
  zgoda: z.object({ wersja: z.string().max(40), data: Czas }),
  utworzono: Czas,
  zmieniono: Czas,
});
export type Abonent = z.infer<typeof Abonent>;

/* ---------- mapa kolekcji -> zawartość pliku ---------- */
export const SCHEMATY = {
  oprawki: z.array(Oprawka),
  salony: z.array(Salon),
  wolne: z.array(DzienWolny),
  wizyty: z.array(Wizyta),
  zapytania: z.array(Zapytanie),
  zamowienia: z.array(Zamowienie),
  magazyn: Magazyn,
  zamowienia_hurt: z.array(ZamowienieHurt),
  klienci: z.array(Klient),
  pracownicy: z.array(Pracownik),
  ustawienia: Ustawienia,
  zdarzenia: z.array(Zdarzenie),
  historia: z.array(WpisHistorii),
  telegram: StanTelegrama,
  przypomnienia: z.array(Przypomnienie),
  newsletter: z.array(Abonent),
} satisfies Record<Kolekcja, z.ZodType>;

export type DaneKolekcji = { [K in Kolekcja]: z.infer<(typeof SCHEMATY)[K]> };
