import type { Pracownik } from "@/server/typy";
import { OPIS_ROL } from "@/lib/typy-wspolne";
import { SKROTY_HASEL } from "./hasla";

/* Konta przykładowe bez aktywnych haseł. */
export function seedPracownicy(dzis: string): Pracownik[] {
  const utworzono = new Date(`${dzis}T08:00:00+01:00`).toISOString();
  const konto = (id: string, imie: string, nazwisko: string, email: string, rola: Pracownik["rola"], salony: Pracownik["salony"]): Pracownik => ({
    id,
    imie,
    nazwisko,
    email,
    rola,
    salony,
    prawa: { ...OPIS_ROL[rola].prawa },
    haslo: SKROTY_HASEL[id] ?? null,
    stan: SKROTY_HASEL[id] ? "aktywny" : "zaproszony",
    wersjaSesji: 0,
    utworzono,
  });
  return [
    konto("p1", "Claudio", "", "wlasciciel@example.com", "wlasciciel", ["skoczow", "wapienica"]),
    konto("p2", "Magdalena", "Kubiczek", "m.kubiczek@example.com", "optometrysta", ["skoczow", "wapienica"]),
    konto("p3", "Paweł", "Gajdzica", "p.gajdzica@example.com", "sprzedawca", ["skoczow"]),
    konto("p4", "Joanna", "Polok", "j.polok@example.com", "recepcja", ["wapienica"]),

  ];
}
