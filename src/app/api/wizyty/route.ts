import { z } from "zod";
import type { NextRequest } from "next/server";
import { BladApi, cialo, limit, obsluz, ok, tenSamOrigin } from "@/server/api";
import { baza, noweId } from "@/server/baza";
import { Data, Godzina, Id, SalonIdS, type Wizyta } from "@/server/typy";
import { urzadzenieZUA, zapiszZdarzenie } from "@/server/zdarzenia";
import { znacznik } from "@/lib/czas";
import { NAZWY_USLUG, USLUGI_NA_STRONIE } from "@/lib/typy-wspolne";
import { stanDnia, zajetosc } from "@/features/wizyta/dostepnosc";
import { cyfryTelefonu, godzinaKrotka, skrotDnia } from "@/features/wizyta/formaty";
import { daneSalonow } from "@/features/wizyta/serwer/dostepnosc";
import { powiadomWlasciciela } from "@/features/wizyta/serwer/powiadom";
import { PoleEmail, PoleImie, PoleJezyk, PoleKlucz, PoleTelefon, raz } from "@/features/wizyta/serwer/wspolne";

/*
 * POST /api/wizyty  (rezerwacja wizyty ze strony albo z czatu)
 * { salon, data, godzina, usluga, imie, telefon, email?, oprawkaId?, zgodaKontakt: true, jezyk, zrodlo?, klucz? }
 * -> { wizyta: { id, salon, data, godzina, usluga, oprawkaId? } }
 * 409 { blad }: termin zajęty albo dzień zamknięty (przeglądarka odświeża wolne godziny).
 * Sprawdzenie i zapis idą pod blokadą kolekcji wizyty, więc dwie osoby nie dostaną tego samego slotu.
 * Ten sam klucz (idempotencja) albo ten sam telefon na ten sam slot nie tworzy drugiej wizyty.
 * Powiadomienie właściciela bez imienia i telefonu, statystyka bez danych osoby.
 */
const Cialo = z.object({
  salon: SalonIdS,
  data: Data,
  godzina: Godzina,
  usluga: z.enum(USLUGI_NA_STRONIE, { error: "Wybierz, po co przychodzisz." }),
  imie: PoleImie,
  telefon: PoleTelefon,
  email: PoleEmail,
  oprawkaId: Id.optional(),
  zgodaKontakt: z.literal(true, { error: "Bez zgody na kontakt salon nie może potwierdzić wizyty." }),
  jezyk: PoleJezyk,
  zrodlo: z.enum(["strona", "czat"]).default("strona"),
  klucz: PoleKlucz,
});
type Dane = z.infer<typeof Cialo>;

async function zarezerwuj(req: NextRequest, d: Dane): Promise<Wizyta> {
  const godzina = godzinaKrotka(d.godzina);
  const [oprawki, klienci] = await Promise.all([baza.czytaj("oprawki"), baza.czytaj("klienci")]);
  const oprawkaId = d.oprawkaId && oprawki.some((o) => o.id === d.oprawkaId && o.aktywna) ? d.oprawkaId : undefined;
  const tel = cyfryTelefonu(d.telefon);
  const klientId = klienci.find((k) => cyfryTelefonu(k.telefon) === tel)?.id;

  const { wizyta, nowa } = await baza.zmien("wizyty", async (lista) => {
    const byla = lista.find(
      (w) => w.salon === d.salon && w.data === d.data && w.godzina === godzina && w.status !== "odwolana" && cyfryTelefonu(w.telefon) === tel,
    );
    if (byla) return { wizyta: byla, nowa: false };

    const s = await daneSalonow(lista);
    const k = s.konteksty[d.salon];
    if (!k) throw new BladApi(400, "Nie znamy tego salonu.");
    const dzien = stanDnia(d.data, { ...k, zajete: zajetosc(lista, d.salon) });
    if (dzien.powod === "minal") throw new BladApi(400, "Na dziś i wcześniejsze dni nie zapisujemy przez stronę. Zadzwoń do salonu.");
    if (dzien.powod === "zaDaleko") throw new BladApi(400, "Zapisujemy najwyżej trzy miesiące do przodu.");
    if (!dzien.otwarte) throw new BladApi(409, "Tego dnia salon jest zamknięty. Wybierz inny dzień.");
    const slot = dzien.godziny.find((g) => g.g === godzina);
    if (!slot) throw new BladApi(400, "O tej godzinie nie przyjmujemy wizyt. Wybierz godzinę z listy.");
    if (!slot.wolne) throw new BladApi(409, "Ten termin właśnie ktoś zajął. Wybierz inną godzinę.");

    const t = znacznik();
    const w: Wizyta = {
      id: noweId("w"),
      salon: d.salon,
      data: d.data,
      godzina,
      usluga: d.usluga,
      imie: d.imie,
      telefon: d.telefon,
      email: d.email,
      oprawkaId,
      klientId,
      notatka: "",
      zgodaKontakt: true,
      status: "nowa",
      zrodlo: d.zrodlo,
      jezyk: d.jezyk,
      utworzono: t,
      zmieniono: t,
    };
    lista.push(w);
    return { wizyta: w, nowa: true };
  });

  if (nowa) {
    const salon = (await baza.czytaj("salony")).find((s) => s.id === wizyta.salon);
    await zapiszZdarzenie({
      typ: "wizyta",
      salon: wizyta.salon,
      jezyk: wizyta.jezyk,
      oprawkaId: wizyta.oprawkaId,
      wartosc: wizyta.usluga,
      urzadzenie: urzadzenieZUA(req.headers.get("user-agent")),
    }).catch(() => {});
    powiadomWlasciciela({
      rodzaj: "wizyta",
      id: wizyta.id,
      salon: wizyta.salon,
      tekst: `Nowa wizyta ze strony: ${salon?.miasto ?? wizyta.salon}, ${skrotDnia(wizyta.data)}, ${wizyta.godzina}, ${NAZWY_USLUG[wizyta.usluga].pl}${
        wizyta.oprawkaId ? ", z oprawką do przymiarki" : ""
      }.`,
    });
  }
  return wizyta;
}

export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  limit(req, "wizyty", 10, 60_000);
  const d = await cialo(req, Cialo);
  const w = await raz("wizyty", d.klucz, () => zarezerwuj(req, d));
  return ok({ wizyta: { id: w.id, salon: w.salon, data: w.data, godzina: w.godzina, usluga: w.usluga, oprawkaId: w.oprawkaId } });
});
