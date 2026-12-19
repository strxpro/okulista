import "server-only";
import { z } from "zod";
import { BladApi } from "@/server/api";
import { SalonIdS, type Klient } from "@/server/typy";
import { EMAIL, pasuje, telNorm } from "./import";

/* Karty klientów: walidacja formularza i wykrywanie tej samej osoby (telefon albo e-mail). */
export const DaneKlienta = z.object({
  imie: z.string().trim().max(80).default(""),
  nazwisko: z.string().trim().max(80).default(""),
  telefon: z.string().trim().max(30).default(""),
  email: z.string().trim().toLowerCase().max(200).default(""),
  salon: SalonIdS,
  zgodaKontakt: z.boolean().default(false),
  /* brak pola = bez zmiany (przy edycji); nowa karta bez pola dostaje "nie" */
  zgodaWzrok: z.boolean().optional(),
  notatka: z.string().trim().max(500).default(""),
});
export type DaneKlienta = z.infer<typeof DaneKlienta>;

/** sprawdza i poprawia dane z formularza; rzuca 400 z polami */
export function poprawDane(d: DaneKlienta): DaneKlienta {
  if (!d.imie && !d.nazwisko) throw new BladApi(400, "Wpisz imię albo nazwisko.", { imie: "Wpisz imię albo nazwisko." });
  const tel = d.telefon ? telNorm(d.telefon) : "";
  if (d.telefon && !tel) throw new BladApi(400, "Polski numer ma 9 cyfr.", { telefon: "Polski numer ma 9 cyfr." });
  if (d.email && !EMAIL.test(d.email)) throw new BladApi(400, "Brakuje czegoś w adresie e-mail.", { email: "Brakuje czegoś w adresie." });
  return { ...d, telefon: tel || "" };
}

/** 409, gdy ten telefon albo e-mail ma już inna karta (z id karty, jeśli pracownik ją widzi) */
export function duplikat(lista: readonly Klient[], x: { telefon: string; email: string }, pomin: string | undefined, salony: readonly string[]) {
  const k = lista.find((k) => k.id !== pomin && pasuje(k, x));
  if (!k) return;
  const widac = salony.includes(k.salon);
  const co = x.telefon && k.telefon && k.telefon.replace(/\D/g, "") === x.telefon.replace(/\D/g, "") ? "numer" : "e-mail";
  throw new BladApi(409, widac ? `Ten ${co} ma już ${`${k.imie} ${k.nazwisko}`.trim()}.` : `Ten ${co} ma już karta w innym salonie.`, widac ? { istnieje: k.id } : undefined);
}
