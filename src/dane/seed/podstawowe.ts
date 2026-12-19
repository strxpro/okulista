import type { DzienWolny, Salon, StanTelegrama, Ustawienia } from "@/server/typy";
import { swieta } from "@/lib/czas";

const mapa = (zapytanie: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(zapytanie)}`;
const TYDZIEN = { od: "09:00", do: "17:00" };

export function seedSalony(): Salon[] {
  return [
    {
      id: "skoczow",
      nazwa: "Optyka Dobner",
      miasto: "Skoczów",
      miastoMiejscownik: { pl: "w Skoczowie", en: "in Skoczów", it: "a Skoczów" },
      ulica: "ul. Bielska 8",
      kod: "43-430",
      telefon: "512 008 869",
      godziny: [TYDZIEN, TYDZIEN, TYDZIEN, TYDZIEN, TYDZIEN, { od: "09:00", do: "13:00" }, null],
      mapa: mapa("Optyka Dobner, ul. Bielska 8, 43-430 Skoczów"),
      kolejnosc: 1,
    },
    {
      id: "wapienica",
      nazwa: "Optyka Wapienica",
      miasto: "Bielsko-Biała",
      miastoMiejscownik: { pl: "w Bielsku-Białej", en: "in Bielsko-Biała", it: "a Bielsko-Biała" },
      ulica: "ul. Tadeusza Regera 2",
      kod: "43-382",
      telefon: "502 093 994",
      godziny: [TYDZIEN, TYDZIEN, TYDZIEN, TYDZIEN, TYDZIEN, null, null],
      mapa: mapa("Optyka Wapienica, ul. Tadeusza Regera 2, 43-382 Bielsko-Biała"),
      kolejnosc: 2,
    },
  ];
}

/** Święta 2026 i 2027 (oba salony zamknięte). Własne zamknięcia salonu dopisuje panel. */
export function seedWolne(): DzienWolny[] {
  return [2026, 2027].flatMap((rok) =>
    swieta(rok).map((s) => ({
      id: `swieto-${s.data}`,
      data: s.data,
      salon: "oba" as const,
      nazwa: { pl: s.pl, en: s.en, it: s.it },
      rodzaj: "swieto" as const,
    })),
  );
}

export function seedUstawienia(): Ustawienia {
  return {
    sobotaSkoczow: true,
    motywPanelu: "jasny",
    dniRezerwacji: 7,
    miesiaceWizyt: 3,
    czatWlaczony: true,
    telegram: { raporty: false, dni: [1, 2, 3, 4, 5, 6], godziny: ["08:00"], statystyki: true, mile: true, jezyk: "pl" },
  };
}

export function seedTelegram(): StanTelegrama {
  return { czat: null, kod: null, proby: {}, obcy: [], offset: 0, raporty: [] };
}
