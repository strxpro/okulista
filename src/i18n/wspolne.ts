import { slownik } from "./slownik";

/*
 * Słowa wspólne dla całej strony (właściciel: architekt). Funkcje dopisują własne słowa do własnych plików
 * (src/i18n/powloka.ts, kino.ts, oprawki.ts, wizyta.ts, czat.ts, prawne.ts), a tu tylko w porozumieniu.
 * Zasady pisania: bez emoji, bez półpauz w tytułach, bez numerów sekcji, "Badanie wzroku" (nigdy "okulista"),
 * zwroty do klienta neutralne płciowo, "Możemy to dla Ciebie sprowadzić." zamiast "nie mamy".
 */
export const slowaWspolne = slownik({
  pl: {
    nazwa: "Optyka Dobner",
    opis: "Badanie wzroku, oprawki i soczewki w Skoczowie i w Bielsku-Białej.",
    przejdzDoTresci: "Przejdź do treści",
    sekcje: {
      start: "Start",
      nowosci: "Nowości",
      litery: "Tablica",
      oprawki: "Oprawki",
      wizyta: "Wizyta",
      soczewki: "Soczewki",
      salony: "Salony",
      kontakt: "Kontakt",
    },
    brakProduktu: "Takie oprawki możemy dla Ciebie sprowadzić.",
    zamknij: "Zamknij",
    wstecz: "Wstecz",
    dalej: "Dalej",
    wczytywanie: "Wczytywanie",
    sprobujPonownie: "Spróbuj ponownie",
    jezyk: "Język",
    nieZnaleziono: {
      tytul: "Tu nic nie ma",
      opis: "Ta strona nie istnieje albo zmieniła adres.",
      wroc: "Wróć na stronę główną",
    },
    blad: {
      tytul: "Coś poszło nie tak",
      opis: "Odśwież stronę. Jeśli to nie pomoże, zadzwoń do salonu.",
    },
  },
  en: {
    nazwa: "Optyka Dobner",
    opis: "Eye exams, frames and lenses in Skoczów and Bielsko-Biała.",
    przejdzDoTresci: "Skip to content",
    sekcje: {
      start: "Home",
      nowosci: "New in",
      litery: "Eye chart",
      oprawki: "Frames",
      wizyta: "Visit",
      soczewki: "Lenses",
      salony: "Shops",
      kontakt: "Contact",
    },
    brakProduktu: "We can order frames like that for you.",
    zamknij: "Close",
    wstecz: "Back",
    dalej: "Next",
    wczytywanie: "Loading",
    sprobujPonownie: "Try again",
    jezyk: "Language",
    nieZnaleziono: {
      tytul: "Nothing here",
      opis: "This page does not exist or has moved.",
      wroc: "Back to the home page",
    },
    blad: {
      tytul: "Something went wrong",
      opis: "Refresh the page. If that does not help, give the shop a call.",
    },
  },
  it: {
    nazwa: "Optyka Dobner",
    opis: "Esame della vista, montature e lenti a Skoczów e Bielsko-Biała.",
    przejdzDoTresci: "Vai al contenuto",
    sekcje: {
      start: "Inizio",
      nowosci: "Novità",
      litery: "Tabella",
      oprawki: "Montature",
      wizyta: "Visita",
      soczewki: "Lenti",
      salony: "Negozi",
      kontakt: "Contatti",
    },
    brakProduktu: "Possiamo ordinare per te montature di questo tipo.",
    zamknij: "Chiudi",
    wstecz: "Indietro",
    dalej: "Avanti",
    wczytywanie: "Caricamento",
    sprobujPonownie: "Riprova",
    jezyk: "Lingua",
    nieZnaleziono: {
      tytul: "Qui non c'è niente",
      opis: "Questa pagina non esiste o ha cambiato indirizzo.",
      wroc: "Torna alla pagina iniziale",
    },
    blad: {
      tytul: "Qualcosa è andato storto",
      opis: "Ricarica la pagina. Se non basta, chiama il negozio.",
    },
  },
});
