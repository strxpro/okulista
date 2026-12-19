import { Litery, Nowosci, Wejscie } from "@/features/kino";
import { Newsletter } from "@/features/newsletter";
import { Oprawki } from "@/features/oprawki";
import { Kontakt, Salony, Soczewki, Wizyta } from "@/features/wizyta";

/*
 * Strona główna: sekcje w kolejności z rozpiski. Właściciel: architekt (kolejność), sekcje: funkcje.
 * Każda sekcja ma id i data-sekcja (menu, zmiana języka, teleport).
 * Bez granic Suspense między sekcjami: Next i tak nawadnia w przejściu (w kawałkach), a React wynosi duże granice
 * na koniec HTML (treść w ukrytych blokach do czasu skryptu), więc granice tylko by szkodziły (sprawdzone 18.12).
 */
export default function StronaGlowna() {
  return (
    <main id="tresc">
      <Wejscie />
      <Nowosci />
      <Litery />
      <Oprawki />
      <Wizyta />
      <Soczewki />
      <Salony />
      <Kontakt />
      <Newsletter />
    </main>
  );
}
