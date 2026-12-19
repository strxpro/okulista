import "server-only";
import { znacznik } from "@/lib/czas";
import { baza, noweId } from "./baza";
import type { Przypomnienie } from "./typy";

/*
 * Przypomnienia o końcu zapasu soczewek (kolekcja "przypomnienia"). Zapisuje je zamówienie soczewek, gdy klient sam
 * włączy przełącznik i poda e-mail. Wysyłką zajmuje się newsletter:
 *
 *   for (const p of await nalezne(dzisiaj())) {
 *     await oznacz(p.id, "wysylane");
 *     // ... wyślij list w języku p.jezyk ...
 *     await oznacz(p.id, "wyslane"); // albo "blad"
 *   }
 *
 * Daty to "YYYY-MM-DD" w strefie Europe/Warsaw. W kolekcji nie ma mocy, imion ani telefonów.
 */
export type { Przypomnienie };
export type NowePrzypomnienie = Pick<Przypomnienie, "email" | "produkt" | "zamowienieId" | "jezyk" | "koniec" | "wyslijDnia">;

const adres = (e: string) => e.trim().toLowerCase();

/** Jedno przypomnienie na zamówienie i adres: ponowny zapis poprawia czekające, nie tworzy drugiego. */
export async function zapiszPrzypomnienie(p: NowePrzypomnienie): Promise<Przypomnienie> {
  const t = znacznik();
  const nowe: Przypomnienie = {
    id: noweId("p"),
    email: adres(p.email),
    produkt: p.produkt,
    zamowienieId: p.zamowienieId,
    jezyk: p.jezyk,
    koniec: p.koniec,
    wyslijDnia: p.wyslijDnia,
    stan: "czeka",
    utworzono: t,
    zmieniono: t,
  };
  return baza.zmien("przypomnienia", (lista) => {
    const i = lista.findIndex((x) => x.zamowienieId === nowe.zamowienieId && x.email === nowe.email);
    if (i < 0) {
      lista.push(nowe);
      return nowe;
    }
    if (lista[i].stan === "czeka") lista[i] = { ...nowe, id: lista[i].id, utworzono: lista[i].utworzono };
    return lista[i];
  });
}

/** Co wysłać dziś: czekające, których dzień wysłania już nadszedł (także zaległe), od najstarszych. */
export async function nalezne(dzis: string): Promise<Przypomnienie[]> {
  const lista = await baza.czytaj("przypomnienia");
  return lista.filter((p) => p.stan === "czeka" && p.wyslijDnia <= dzis).sort((a, b) => a.wyslijDnia.localeCompare(b.wyslijDnia));
}

/** Zmiana stanu po próbie wysłania albo po wypisaniu. false = nie ma takiego przypomnienia. */
export async function oznacz(id: string, stan: "wysylane" | "wyslane" | "blad" | "wypisane"): Promise<boolean> {
  const t = znacznik();
  return baza.zmien("przypomnienia", (lista) => {
    const p = lista.find((x) => x.id === id);
    if (!p) return false;
    p.stan = stan;
    p.zmieniono = t;
    return true;
  });
}

/** Usuwa wszystkie przypomnienia danego adresu (prośba o usunięcie danych). Zwraca, ile ich było. */
export async function usunDlaEmaila(email: string): Promise<number> {
  const e = adres(email);
  return baza.zmien("przypomnienia", (lista) => {
    const przed = lista.length;
    const zostaja = lista.filter((x) => x.email !== e);
    lista.splice(0, przed, ...zostaja);
    return przed - zostaja.length;
  });
}