import "server-only";
import type { NextRequest } from "next/server";
import { BladApi } from "@/server/api";
import { baza, noweId } from "@/server/baza";
import type { Zamowienie } from "@/server/typy";
import { urzadzenieZUA, zapiszZdarzenie } from "@/server/zdarzenia";
import { dodajDni, dzisiaj, znacznik } from "@/lib/czas";
import type { Jezyk } from "@/i18n/jezyki";
import type { SalonId } from "@/lib/typy-wspolne";
import { powiadomWlasciciela } from "./powiadom";

/*
 * Rezerwacja do odbioru w salonie (soczewki ze strony, oprawki, płyn). Ceny liczy serwer z magazynu i katalogu,
 * nigdy z przeglądarki. Płatność w salonie przy odbiorze. Salon trzyma rezerwację ustawienia.dniRezerwacji dni.
 * Moce soczewek (dane o zdrowiu) zapisujemy tylko za wyraźną zgodą (zgodaZdrowie) i nigdy nie wysyłamy ich dalej:
 * powiadomienie właściciela to tylko "Nowe zamówienie soczewek" i salon.
 */
export type PozycjaWejscia = { rodzaj: "oprawka" | "soczewki" | "inne"; produktId: string; kolor?: string; ilosc: number };
export type WejscieZamowienia = {
  salon: SalonId;
  pozycje: PozycjaWejscia[];
  imie: string;
  telefon: string;
  email?: string;
  zgodaKontakt: true;
  zgodaZdrowie: boolean;
  moce?: Zamowienie["moce"];
  soczewki?: Zamowienie["soczewki"];
  jezyk: Jezyk;
  zrodlo: "strona" | "czat";
};

/** "R-2612-015": rok i miesiąc z dnia złożenia, potem kolejny numer w miesiącu */
function nastepnyNumer(lista: readonly Zamowienie[], dzis: string): string {
  const przedrostek = `R-${dzis.slice(2, 4)}${dzis.slice(5, 7)}-`;
  let max = 0;
  for (const z of lista) {
    if (!z.numer.startsWith(przedrostek)) continue;
    const n = Number(z.numer.slice(przedrostek.length));
    if (Number.isFinite(n) && n > max) max = n;
  }
  return przedrostek + String(max + 1).padStart(3, "0");
}

export async function utworzZamowienie(req: NextRequest, w: WejscieZamowienia): Promise<Zamowienie> {
  if (w.moce && !w.zgodaZdrowie) throw new BladApi(400, "Moce soczewek zapisujemy tylko za Twoją wyraźną zgodą.", { zgodaZdrowie: "Zaznacz zgodę albo usuń moce." });
  const [magazyn, oprawki, ustawienia] = await Promise.all([baza.czytaj("magazyn"), baza.czytaj("oprawki"), baza.czytaj("ustawienia")]);

  const pozycje: Zamowienie["pozycje"] = w.pozycje.map((p) => {
    if (p.rodzaj === "oprawka") {
      const o = oprawki.find((x) => x.id === p.produktId && x.aktywna);
      if (!o) throw new BladApi(400, "Tej oprawki nie ma już w katalogu.");
      const kolor = p.kolor && o.kolory.some((k) => k.slug === p.kolor) ? p.kolor : undefined;
      return { rodzaj: "oprawka", produktId: o.id, kolor, nazwa: o.nazwa, ilosc: p.ilosc, cena: o.cena };
    }
    const m = magazyn.pozycje.find((x) => x.id === p.produktId && x.naStronie);
    if (!m) throw new BladApi(400, "Tego produktu nie ma już w ofercie.");
    if (p.rodzaj === "soczewki" && m.rodzaj !== "soczewki") throw new BladApi(400, "To nie są soczewki.");
    return { rodzaj: m.rodzaj === "soczewki" ? "soczewki" : "inne", produktId: m.id, nazwa: `${m.nazwa.pl}, ${m.opakowanie}`, ilosc: p.ilosc, cena: m.cena };
  });

  const soczewki = pozycje.some((p) => p.rodzaj === "soczewki");
  const moce = w.zgodaZdrowie && soczewki && w.moce && (w.moce.prawe || w.moce.lewe) ? w.moce : undefined;
  const dzis = dzisiaj();
  const t = znacznik();

  const z = await baza.zmien("zamowienia", (lista) => {
    const nowe: Zamowienie = {
      id: noweId("r"),
      numer: nastepnyNumer(lista, dzis),
      salon: w.salon,
      pozycje,
      imie: w.imie,
      telefon: w.telefon,
      email: w.email,
      zgodaKontakt: true,
      zgodaZdrowie: Boolean(moce),
      moce,
      soczewki: w.soczewki,
      status: "nowe",
      wazneDo: dodajDni(dzis, ustawienia.dniRezerwacji),
      uwagi: "",
      zrodlo: w.zrodlo,
      jezyk: w.jezyk,
      utworzono: t,
      zmieniono: t,
    };
    lista.unshift(nowe);
    return nowe;
  });

  await zapiszZdarzenie({
    typ: "rezerwacja",
    salon: z.salon,
    jezyk: z.jezyk,
    oprawkaId: z.pozycje.find((p) => p.rodzaj === "oprawka")?.produktId,
    wartosc: soczewki ? "soczewki" : z.pozycje[0]?.rodzaj,
    urzadzenie: urzadzenieZUA(req.headers.get("user-agent")),
  }).catch(() => {});

  const miasto = (await baza.czytaj("salony")).find((s) => s.id === z.salon)?.miasto ?? z.salon;
  powiadomWlasciciela({
    rodzaj: soczewki ? "soczewki" : "rezerwacja",
    id: z.id,
    salon: z.salon,
    /* Soczewki: celowo bez rodzaju, ilości i mocy. */
    tekst: soczewki ? `Nowe zamówienie soczewek (${miasto}).` : `Nowa rezerwacja ze strony (${miasto}), numer ${z.numer}.`,
  });
  return z;
}

/** Odpowiedź dla przeglądarki: bez danych osobowych i bez mocy. */
export function odpowiedzZamowienia(z: Zamowienie) {
  return {
    zamowienie: {
      id: z.id,
      numer: z.numer,
      salon: z.salon,
      wazneDo: z.wazneDo,
      razem: z.pozycje.reduce((s, p) => s + p.cena * p.ilosc, 0),
    },
  };
}
