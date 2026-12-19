import type { Klient, Magazyn, Oprawka, Wizyta, Zamowienie, ZamowienieHurt, Zapytanie, Zdarzenie } from "@/server/typy";
import type { SalonId, UslugaId } from "@/lib/typy-wspolne";
import { dodajDni, dzienTygodnia } from "@/lib/czas";
import { pozycjeKatalogu, WERSJA_KATALOGU } from "@/features/soczewki/pozycje";

/*
 * Przykładowa działalność salonów, spójna z rozpiską (demos.js DB, panel.js seedKlienci, telegram.py).
 * Daty liczone od dnia pierwszego uruchomienia (dzis), więc demo zawsze ma "dzisiejsze" wizyty.
 * Wszystkie osoby i numery są zmyślone.
 */
const T0 = (data: string, godz = "08:00") => new Date(`${data}T${godz.padStart(5, "0")}:00+01:00`).toISOString();

/** następny dzień roboczy (pn-pt) od daty, łącznie z nią */
function roboczy(data: string): string {
  let d = data;
  while (dzienTygodnia(d) > 5) d = dodajDni(d, 1);
  return d;
}

export function seedWizyty(dzis: string): Wizyta[] {
  const d0 = roboczy(dzis);
  const W: [string, string, UslugaId, SalonId, string, string, Wizyta["status"]][] = [
    [d0, "9:00", "badanie", "skoczow", "Anna K.", "601 204 118", "potwierdzona"],
    [d0, "9:45", "odbior", "skoczow", "Piotr W.", "602 377 410", "potwierdzona"],
    [d0, "10:30", "soczewki", "wapienica", "Marta S.", "693 118 205", "potwierdzona"],
    [d0, "12:00", "badanie", "wapienica", "Jan B.", "512 660 731", "nowa"],
    [d0, "14:15", "badanie", "skoczow", "Ewa L.", "788 230 554", "nowa"],
    [d0, "15:45", "regulacja", "skoczow", "Tomasz R.", "605 912 007", "potwierdzona"],
    [roboczy(dodajDni(d0, 1)), "9:45", "przymiarka", "skoczow", "Agnieszka M.", "784 019 663", "nowa"],
    [roboczy(dodajDni(d0, 1)), "11:15", "badanie", "wapienica", "Barbara D.", "665 120 938", "nowa"],
    [roboczy(dodajDni(d0, 2)), "10:30", "soczewki", "skoczow", "Łukasz S.", "609 450 812", "nowa"],
    [roboczy(dodajDni(d0, 3)), "13:30", "badanie", "skoczow", "Katarzyna N.", "697 405 662", "nowa"],
  ];
  return W.map(([data, godzina, usluga, salon, imie, telefon, status], i) => ({
    id: `w-seed-${i + 1}`,
    salon,
    data,
    godzina,
    usluga,
    imie,
    telefon,
    oprawkaId: usluga === "przymiarka" ? "panto-havana" : undefined,
    notatka: "",
    zgodaKontakt: true,
    status,
    zrodlo: i % 3 === 0 ? "telefon" : "strona",
    jezyk: "pl",
    utworzono: T0(dodajDni(data, -3), "10:12"),
    zmieniono: T0(dodajDni(data, -3), "10:12"),
  }));
}

export function seedZapytania(dzis: string): Zapytanie[] {
  return [
    {
      id: "z-seed-1",
      salon: "skoczow",
      oprawki: [{ id: "kocie", kolor: "szylkret" }],
      imie: "Ola",
      telefon: "600 112 334",
      wiadomosc: "Czy Kocie oko jest jeszcze w Skoczowie? Chciałabym przymierzyć w sobotę.",
      zgodaKontakt: true,
      status: "nowe",
      zrodlo: "strona",
      jezyk: "pl",
      utworzono: T0(dzis, "07:41"),
      zmieniono: T0(dzis, "07:41"),
    },
    {
      id: "z-seed-2",
      salon: null,
      oprawki: [{ id: "duze-dymne", kolor: "dym" }],
      imie: "Marek",
      email: "marek@example.com",
      wiadomosc: "Interesują mnie Dymne XL. Kiedy będą dostępne?",
      zgodaKontakt: true,
      status: "w-toku",
      zrodlo: "strona",
      jezyk: "pl",
      utworzono: T0(dodajDni(dzis, -1), "18:20"),
      zmieniono: T0(dodajDni(dzis, -1), "19:02"),
    },
  ];
}

export function seedZamowienia(dzis: string): Zamowienie[] {
  return [
    {
      id: "r-seed-1",
      numer: "R-" + dzis.slice(2, 4) + dzis.slice(5, 7) + "-001",
      salon: "wapienica",
      pozycje: [{ rodzaj: "oprawka", produktId: "okragle-zlote", kolor: "zloty", nazwa: "Tytan Round Złoty", ilosc: 1, cena: 1150 }],
      imie: "Natalia W.",
      telefon: "698 330 210",
      zgodaKontakt: true,
      zgodaZdrowie: false,
      status: "nowe",
      wazneDo: dodajDni(dzis, 7),
      uwagi: "",
      zrodlo: "strona",
      jezyk: "pl",
      utworzono: T0(dzis, "08:05"),
      zmieniono: T0(dzis, "08:05"),
    },
    {
      id: "r-seed-2",
      numer: "R-" + dzis.slice(2, 4) + dzis.slice(5, 7) + "-002",
      salon: "skoczow",
      pozycje: [{ rodzaj: "soczewki", produktId: "soczewki-miesieczne", nazwa: "Soczewki miesięczne", ilosc: 2, cena: 120 }],
      imie: "Grażyna P.",
      telefon: "691 552 380",
      zgodaKontakt: true,
      zgodaZdrowie: true,
      moce: { prawe: "-1,25", lewe: "-1,50" },
      status: "gotowe",
      wazneDo: dodajDni(dzis, 5),
      uwagi: "",
      zrodlo: "strona",
      jezyk: "pl",
      utworzono: T0(dodajDni(dzis, -2), "12:30"),
      zmieniono: T0(dodajDni(dzis, -1), "09:15"),
    },
  ];
}

export function seedMagazyn(): Magazyn {
  return {
    automat: { wlaczony: true, prog: 2, ilosc: 3, zatwierdzanie: true },
    katalogSoczewek: WERSJA_KATALOGU,
    pozycje: [
      ...pozycjeKatalogu(),
      {
        id: "soczewki-jednodniowe",
        rodzaj: "soczewki",
        nazwa: { pl: "Soczewki jednodniowe", en: "Daily contact lenses", it: "Lenti giornaliere" },
        opis: { pl: "Nowa para każdego dnia, bez płynu i pojemnika.", en: "A fresh pair every day, no solution or case needed.", it: "Un paio nuovo ogni giorno, senza liquido né astuccio." },
        producent: "Dostawca soczewek",
        opakowanie: "90 sztuk",
        okres: "jednodniowe",
        cena: 180,
        stan: { skoczow: 6, wapienica: 4 },
        dostawca: "Dostawca soczewek",
        naStronie: false,
      },
      {
        id: "soczewki-dwutygodniowe",
        rodzaj: "soczewki",
        nazwa: { pl: "Soczewki dwutygodniowe", en: "Two-weekly contact lenses", it: "Lenti quindicinali" },
        opis: { pl: "Para na dwa tygodnie, na noc do pojemnika z płynem.", en: "One pair for two weeks, stored overnight in solution.", it: "Un paio per due settimane, di notte nel liquido." },
        producent: "Dostawca soczewek",
        opakowanie: "6 sztuk",
        okres: "dwutygodniowe",
        cena: 95,
        stan: { skoczow: 3, wapienica: 2 },
        dostawca: "Dostawca soczewek",
        naStronie: false,
      },
      {
        id: "soczewki-miesieczne",
        rodzaj: "soczewki",
        nazwa: { pl: "Soczewki miesięczne", en: "Monthly contact lenses", it: "Lenti mensili" },
        opis: { pl: "Para na miesiąc. Najtańsze w noszeniu na co dzień.", en: "One pair for a month. The most economical for daily wear.", it: "Un paio al mese. Le più convenienti per ogni giorno." },
        producent: "Dostawca soczewek",
        opakowanie: "6 sztuk",
        okres: "miesieczne",
        cena: 120,
        stan: { skoczow: 1, wapienica: 0 },
        dostawca: "Dostawca soczewek",
        naStronie: false,
      },
      {
        id: "plyn-360",
        rodzaj: "plyn",
        nazwa: { pl: "Płyn do soczewek", en: "Contact lens solution", it: "Soluzione per lenti" },
        producent: "Dostawca soczewek",
        opakowanie: "360 ml",
        cena: 35,
        stan: { skoczow: 9, wapienica: 7 },
        dostawca: "Dostawca soczewek",
        naStronie: true,
      },
      {
        id: "etui",
        rodzaj: "akcesoria",
        nazwa: { pl: "Etui na okulary", en: "Glasses case", it: "Astuccio per occhiali" },
        producent: "Dostawca oprawek",
        opakowanie: "1 sztuka",
        cena: 40,
        stan: { skoczow: 12, wapienica: 8 },
        dostawca: "Dostawca oprawek",
        naStronie: false,
      },
    ],
  };
}

export function seedZamowieniaHurt(dzis: string): ZamowienieHurt[] {
  return [
    {
      id: "zh-seed-1",
      dostawca: "Dostawca soczewek",
      salon: "skoczow",
      pozycje: [{ rodzaj: "magazyn", id: "soczewki-miesieczne", nazwa: "Soczewki miesięczne", ilosc: 12 }],
      status: "czeka",
      powod: "automat",
      utworzono: T0(dzis, "06:00"),
      zmieniono: T0(dzis, "06:00"),
    },
    {
      id: "zh-seed-2",
      dostawca: "Dostawca oprawek",
      salon: "skoczow",
      pozycje: [{ rodzaj: "oprawka", id: "duze-dymne", nazwa: "Dymne XL", kolor: "dym", ilosc: 3 }],
      status: "czeka",
      powod: "automat",
      utworzono: T0(dzis, "06:00"),
      zmieniono: T0(dzis, "06:00"),
    },
  ];
}

type KlientSurowy = [string, string, string, string, 0 | 1, 0 | 1, 0 | 1, [number, string][], [string, number, number][], string];
const KLIENCI: KlientSurowy[] = [
  ["Anna", "Kowalczyk", "601 204 118", "anna.kowalczyk@example.com", 0, 1, 1, [[400, "Badanie wzroku"]], [["Panto czarny", 210, 890]], "Woli terminy rano."],
  ["Piotr", "Wójcik", "602 377 410", "", 0, 1, 1, [[12, "Badanie wzroku"]], [["Tytan okrągły", 12, 1190]], "Dziś odbiera okulary."],
  ["Marta", "Sikora", "693 118 205", "marta.sikora@example.com", 1, 1, 1, [[380, "Dobór soczewek"]], [["Soczewki miesięczne, 6 sztuk", 95, 240]], ""],
  ["Jan", "Baran", "512 660 731", "", 1, 0, 1, [[420, "Badanie wzroku"]], [], ""],
  ["Ewa", "Lis", "788 230 554", "ewa.lis@example.com", 0, 1, 0, [[31, "Przymiarka oprawek"]], [["Kocie oko", 30, 1090]], ""],
  ["Tomasz", "Rybka", "605 912 007", "", 0, 1, 0, [[160, "Regulacja oprawek"]], [], "Ma u nas oprawki z 2023."],
  ["Katarzyna", "Nowak", "697 405 662", "k.nowak@example.com", 1, 1, 1, [[44, "Badanie wzroku"]], [["Lotnicze złote", 44, 1450]], ""],
  ["Zofia", "Kubica", "608 774 120", "", 0, 1, 1, [[7, "Badanie wzroku"]], [["Okulary do czytania", 7, 420]], ""],
  ["Henryk", "Cieślar", "503 228 901", "", 0, 0, 0, [[610, "Badanie wzroku"]], [], "Dzwonić po 16."],
  ["Grażyna", "Pilch", "691 552 380", "g.pilch@example.com", 0, 1, 1, [[88, "Dobór soczewek"]], [["Soczewki jednodniowe, 90 sztuk", 88, 360]], ""],
  ["Wojciech", "Sztwiertnia", "600 341 276", "", 0, 1, 0, [[230, "Badanie wzroku"]], [["Sześciokąt", 229, 840]], ""],
  ["Agnieszka", "Mazur", "784 019 663", "agnieszka.mazur@example.com", 1, 1, 1, [[19, "Przymiarka oprawek"]], [], ""],
  ["Krzysztof", "Pawlak", "516 802 447", "", 1, 0, 0, [[540, "Badanie wzroku"]], [], ""],
  ["Barbara", "Dudek", "665 120 938", "barbara.dudek@example.com", 1, 1, 1, [[64, "Badanie wzroku"]], [["Kryształ", 64, 790]], ""],
  ["Łukasz", "Szymański", "609 450 812", "lukasz.s@example.com", 1, 1, 0, [[3, "Dobór soczewek"]], [["Soczewki miesięczne, 6 sztuk", 3, 240]], ""],
];

export function seedKlienci(dzis: string): Klient[] {
  return KLIENCI.map(([imie, nazwisko, telefon, email, salon, zk, zw, wiz, zak, notatka], i) => {
    const badanie = wiz.find(([, co]) => co === "Badanie wzroku");
    return {
      id: `k${i + 1}`,
      imie,
      nazwisko,
      telefon,
      email,
      salon: salon ? "wapienica" : "skoczow",
      zgody: { kontakt: { zgoda: !!zk, data: zk ? dodajDni(dzis, -wiz[0][0]) : undefined }, wzrok: { zgoda: !!zw, data: zw ? dodajDni(dzis, -wiz[0][0]) : undefined } },
      wizyty: wiz.map(([n, usluga]) => ({ data: dodajDni(dzis, -n), usluga })),
      zakupy: zak.map(([co, n, kwota]) => ({ co, data: dodajDni(dzis, -n), kwota })),
      wzrok:
        zw && badanie
          ? [
              {
                data: dodajDni(dzis, -badanie[0]),
                prawe: { sfera: i % 2 ? "-1,25" : "+0,75", cylinder: i % 3 ? "-0,50" : undefined, os: i % 3 ? 90 + i * 5 : undefined },
                lewe: { sfera: i % 2 ? "-1,50" : "+1,00", cylinder: i % 3 ? "-0,25" : undefined, os: i % 3 ? 85 + i * 4 : undefined },
                pd: 60 + (i % 6),
                uwagi: "",
              },
            ]
          : [],
      notatka,
      zrodlo: "reczne",
      utworzono: T0(dodajDni(dzis, -wiz[0][0]), "09:00"),
    };
  });
}

/* ---------- przykładowe statystyki: 90 dni zdarzeń (oznaczone demo: true) ---------- */
function losowe(ziarno: number) {
  let s = ziarno >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedZdarzenia(dzis: string, oprawki: Oprawka[]): Zdarzenie[] {
  const los = losowe(20261215);
  const wybierz = <T,>(lista: readonly (readonly [T, number])[]): T => {
    const suma = lista.reduce((a, [, w]) => a + w, 0);
    let r = los() * suma;
    for (const [v, w] of lista) {
      r -= w;
      if (r <= 0) return v;
    }
    return lista[lista.length - 1][0];
  };
  const ZRODLA = [["google", 46], ["mapy", 22], ["wprost", 18], ["facebook", 8], ["instagram", 4], ["inne", 2]] as const;
  const URZ = [["telefon", 68], ["komputer", 27], ["tablet", 5]] as const;
  const JEZ = [["pl", 94], ["en", 4], ["it", 2]] as const;
  const SEKCJE = [["oprawki", 40], ["wizyta", 24], ["salony", 18], ["kontakt", 10], ["soczewki", 8]] as const;
  const TEMATY = [["godziny", 30], ["oprawki", 26], ["wizyta", 20], ["soczewki", 14], ["ceny", 10]] as const;
  const OPR = oprawki.map((o) => [o.id, o.popularnosc] as [string, number]);
  const wynik: Zdarzenie[] = [];
  for (let n = 90; n >= 1; n--) {
    const data = dodajDni(dzis, -n);
    const dt = dzienTygodnia(data);
    const mnoznik = dt === 7 ? 0.55 : dt === 6 ? 0.8 : 1;
    const odslon = Math.round((26 + los() * 22) * mnoznik);
    const godz = () => `${String(8 + Math.floor(los() * 13)).padStart(2, "0")}:${String(Math.floor(los() * 60)).padStart(2, "0")}`;
    for (let i = 0; i < odslon; i++) {
      const jezyk = wybierz(JEZ);
      const t = T0(data, godz());
      const urzadzenie = wybierz(URZ);
      wynik.push({ t, typ: "odslona", sciezka: jezyk === "pl" ? "/" : `/${jezyk}`, jezyk, zrodlo: wybierz(ZRODLA), urzadzenie, demo: true });
      if (los() < 0.7) wynik.push({ t, typ: "sekcja", sekcja: wybierz(SEKCJE), jezyk, urzadzenie, demo: true });
      if (los() < 0.55) wynik.push({ t, typ: "oprawka", oprawkaId: wybierz(OPR), jezyk, urzadzenie, demo: true });
    }
    const ile = (srednio: number) => Math.max(0, Math.round(srednio * mnoznik + (los() - 0.5) * 2));
    for (let i = 0; i < ile(2.2); i++) wynik.push({ t: T0(data, godz()), typ: "wizyta", salon: los() < 0.6 ? "skoczow" : "wapienica", demo: true });
    for (let i = 0; i < ile(1.4); i++) wynik.push({ t: T0(data, godz()), typ: "zapytanie", oprawkaId: wybierz(OPR), demo: true });
    for (let i = 0; i < ile(0.6); i++) wynik.push({ t: T0(data, godz()), typ: "rezerwacja", oprawkaId: wybierz(OPR), demo: true });
    for (let i = 0; i < ile(3.1); i++) wynik.push({ t: T0(data, godz()), typ: "czat", wartosc: wybierz(TEMATY), demo: true });
    for (let i = 0; i < ile(1.2); i++) wynik.push({ t: T0(data, godz()), typ: "telefon", salon: los() < 0.6 ? "skoczow" : "wapienica", demo: true });
  }
  return wynik.sort((a, b) => a.t.localeCompare(b.t));
}
