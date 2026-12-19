import { z } from "zod";
import { BladApi, cialo, obsluz, ok, tenSamOrigin } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { baza, noweId } from "@/server/baza";
import { SalonIdS, type Klient } from "@/server/typy";
import { dzisiaj, znacznik } from "@/lib/czas";
import { odpowiedz, wymagajSalonu, zapiszZmiany, type Zmiana } from "@/features/panel/serwer";
import { sprawdzImport, type WierszImportu } from "@/features/panel/import";
import { odm } from "@/features/panel/wspolne";

/*
 * POST /api/panel/klienci/import {proba, bledne: "bez"|"pomin", salon, wiersze: WierszImportu[] (do 400)}   (klienci: edytuje)
 *   proba: true  -> {wynik}              próba na sucho, nic się nie zapisuje
 *   proba: false -> {stan, wpis, wynik}   zapis; wpis.id cofa cały import (POST /api/panel/historia/[id]/cofnij)
 * Przeglądarka tylko czyta plik i mapuje kolumny. Telefony, e-maile, nazwiska i powtórki sprawdza serwer (src/features/panel/import.ts).
 * Zgody na kontakt bierzemy wyłącznie z kolumny ze zgodą; zgody na dane o wzroku import nigdy nie zaznacza.
 */
const Tekst = z.string().max(300).optional();
const Wiersz = z.object({
  wiersz: z.number().int().min(1),
  imie: Tekst,
  nazwisko: Tekst,
  pelne: Tekst,
  pelneN: Tekst,
  tel: Tekst,
  email: Tekst,
  ostatnia: Tekst,
  notatka: Tekst,
  salon: Tekst,
  zgoda: Tekst,
});
const Import = z.object({
  proba: z.boolean(),
  bledne: z.enum(["bez", "pomin"]).default("bez"),
  salon: SalonIdS,
  wiersze: z.array(Wiersz).min(1, "Plik jest pusty.").max(400, "Na raz wczytam do 400 wierszy. Podziel plik na części."),
});

export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  const ja = await requirePracownik("klienci", "edytuje");
  const d = await cialo(req, Import);
  wymagajSalonu(ja, d.salon);
  const wiersze = d.wiersze as WierszImportu[];

  if (d.proba) {
    const istniejacy = (await baza.czytaj("klienci")).filter((k) => ja.salony.includes(k.salon));
    return ok({ wynik: sprawdzImport(wiersze, istniejacy, d.bledne, d.salon) });
  }

  const dzis = dzisiaj(),
    t = znacznik();
  const { wynik, zmiany } = await baza.zmien("klienci", (lista) => {
    const wynik = sprawdzImport(
      wiersze,
      lista.filter((k) => ja.salony.includes(k.salon)),
      d.bledne,
      d.salon,
    );
    const zmiany: Zmiana[] = [];
    for (const r of wynik.nowi) {
      const salon = ja.salony.includes(r.salon) ? r.salon : d.salon;
      const k: Klient = {
        id: noweId("k"),
        imie: r.imie,
        nazwisko: r.nazwisko,
        telefon: r.telefon,
        email: r.email,
        salon,
        zgody: { kontakt: r.zgodaKontakt ? { zgoda: true, data: dzis } : { zgoda: false }, wzrok: { zgoda: false } },
        wizyty: r.ostatnia ? [{ data: r.ostatnia, usluga: "Wizyta ze starego programu" }] : [],
        zakupy: [],
        wzrok: [],
        notatka: r.notatka,
        zrodlo: "import",
        utworzono: t,
      };
      lista.push(k);
      zmiany.push({ kolekcja: "klienci", id: k.id, przed: null, po: structuredClone(k) });
    }
    for (const l of wynik.laczone) {
      const k = lista.find((x) => x.id === l.id);
      if (!k) continue;
      const przed = structuredClone(k);
      if (!k.telefon && l.rec.telefon) k.telefon = l.rec.telefon;
      if (!k.email && l.rec.email) k.email = l.rec.email;
      if (l.rec.notatka && !k.notatka.includes(l.rec.notatka)) k.notatka = [k.notatka, l.rec.notatka].filter(Boolean).join(". ").slice(0, 2000);
      if (l.rec.ostatnia && !k.wizyty.some((x) => x.data === l.rec.ostatnia)) k.wizyty.push({ data: l.rec.ostatnia, usluga: "Wizyta ze starego programu" });
      if (l.rec.zgodaKontakt && !k.zgody.kontakt.zgoda) k.zgody.kontakt = { zgoda: true, data: dzis };
      zmiany.push({ kolekcja: "klienci", id: k.id, przed, po: structuredClone(k) });
    }
    return { wynik, zmiany };
  });
  if (!zmiany.length) throw new BladApi(409, "Nie ma kogo zaimportować.");
  const n = wynik.nowi.length,
    m = wynik.laczone.length;
  const opis = `Import klientów: ${n} ${odm(n, "nowy", "nowych", "nowych")}${m ? `, ${m} ${odm(m, "karta uzupełniona", "karty uzupełnione", "kart uzupełnionych")}` : ""}`;
  const wpis = await zapiszZmiany(ja, opis, zmiany, "dodaj");
  const res = await odpowiedz(ja, wpis);
  const json = (await res.json()) as object;
  return ok({ ...json, wynik });
});
