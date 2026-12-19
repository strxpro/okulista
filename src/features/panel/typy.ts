import type {
  Automat as AutomatS,
  BadanieWzroku,
  DzienWolny,
  Klient,
  PozycjaMagazynu,
  PracownikJawny,
  Salon,
  Ustawienia,
  Wizyta,
  WpisHistorii,
  Zamowienie,
  ZamowienieHurt,
  Zapytanie,
} from "@/server/typy";
import type { NewsletterPanelu } from "@/features/newsletter/serwer";
import type { SalonId } from "@/lib/typy-wspolne";
import type { z } from "zod";

/*
 * Kształt danych panelu (przeglądarka i serwer). Serwer (src/features/panel/serwer.ts) buduje StanPanelu dla zalogowanego
 * pracownika: tylko obszary, do których ma prawo, tylko jego salony, dane o wzroku tylko z prawem "wzrok".
 * null w polu = brak dostępu do obszaru (UI chowa zakładkę).
 */
export type Automat = z.infer<typeof AutomatS>;
export type StanySalonow = Partial<Record<SalonId, number>>;

/** oprawka w panelu: stan tylko w salonach pracownika */
export type OprawkaPanelu = {
  id: string;
  nazwa: string;
  linia: string;
  cena: number;
  typ: "korekcyjne" | "przeciwsloneczne";
  material: "acetat" | "metal";
  materialOpis: string;
  nowosc: boolean;
  aktywna: boolean;
  kolory: { slug: string; nazwa: string; hex: string }[];
  stan: StanySalonow;
  /** zdjęcie od bota Telegram (zdjecieKafla); brak = zdjęcie z pracowni */
  foto?: { pliki: string[] };
};

export type PozycjaPanelu = Omit<PozycjaMagazynu, "stan" | "nazwa" | "opis"> & { nazwa: string; stan: StanySalonow };

/** rezerwacja klienta: moce soczewek tylko dla osób z prawem "wzrok" */
export type RezerwacjaPanelu = Omit<Zamowienie, "moce"> & { moce?: Zamowienie["moce"]; moceUkryte?: boolean };

/** pytanie ze strony: moce z pytania o soczewki tylko dla osób z prawem "wzrok" */
export type ZapytaniePanelu = Zapytanie & { moceUkryte?: boolean };

/** karta klienta: wzrok tylko z prawem "wzrok" (undefined = ukryte) */
export type Badanie = z.infer<typeof BadanieWzroku>;
export type KlientPanelu = Omit<Klient, "wzrok"> & { wzrok?: Badanie[]; wzrokUkryty?: boolean };

export type PracownikPanelu = PracownikJawny & { zaproszenieKod?: string; zaproszenieDo?: string };

export type WpisPanelu = Pick<WpisHistorii, "id" | "t" | "kto" | "kolekcja" | "akcja" | "opis" | "cofnieto"> & { moznaCofnac: boolean };

/** krótka pozycja katalogu (publiczna): nazwy i zdjęcia w zapytaniach, statystykach, szukaniu */
export type PozycjaKatalogu = { id: string; nazwa: string; cena: number; foto?: { pliki: string[] } };

export type StanPanelu = {
  /** znacznik czasu serwera przy budowie stanu */
  t: number;
  ja: PracownikJawny;
  salony: Salon[];
  wolne: DzienWolny[];
  ustawienia: Ustawienia;
  katalog: PozycjaKatalogu[];
  wizyty: Wizyta[] | null;
  oprawki: OprawkaPanelu[] | null;
  pozycje: PozycjaPanelu[] | null;
  automat: Automat | null;
  hurt: ZamowienieHurt[] | null;
  rezerwacje: RezerwacjaPanelu[] | null;
  zapytania: ZapytaniePanelu[] | null;
  klienci: KlientPanelu[] | null;
  /** zapisani na wiadomości i przypomnienia o soczewkach: to samo prawo co klienci */
  newsletter: NewsletterPanelu | null;
  pracownicy: PracownikPanelu[] | null;
  historia: WpisPanelu[];
};

/** odpowiedź każdej zmiany w API panelu */
export type OdpowiedzZmiany = { stan: StanPanelu; wpis?: { id: string; opis: string } | null };

export const ZAKLADKI = ["pulpit", "wizyty", "magazyn", "zamowienia", "klienci", "newsletter", "pracownicy", "statystyki", "ustawienia"] as const;
export type Zakladka = (typeof ZAKLADKI)[number];
export const NAZWY_ZAKLADEK: Record<Zakladka, string> = {
  pulpit: "Pulpit",
  wizyty: "Wizyty",
  magazyn: "Magazyn",
  zamowienia: "Zamówienia",
  klienci: "Klienci",
  newsletter: "Newsletter",
  pracownicy: "Pracownicy",
  statystyki: "Statystyki",
  ustawienia: "Ustawienia",
};
export const czyZakladka = (v: unknown): v is Zakladka => typeof v === "string" && (ZAKLADKI as readonly string[]).includes(v);
