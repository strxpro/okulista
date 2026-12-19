import { z } from "zod";
import { BladApi, cialo, obsluz, ok, tenSamOrigin } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { baza, noweId } from "@/server/baza";
import { Id, SalonIdS, type ZamowienieHurt } from "@/server/typy";
import { znacznik } from "@/lib/czas";
import type { SalonId } from "@/lib/typy-wspolne";
import { budujStan, czyOtwarteHurt, odpowiedz, wymagajSalonu, zapiszZmiany, type Zmiana } from "@/features/panel/serwer";
import { NAZWA_SALONU, odm } from "@/features/panel/wspolne";

/*
 * GET   /api/panel/magazyn -> {oprawki, pozycje, automat}     (magazyn: widzi; stany tylko w salonach pracownika)
 * PATCH /api/panel/magazyn                                     (magazyn: edytuje) -> {stan, wpis}
 *   {akcja: "sprzedaj", rodzaj: "oprawka"|"pozycja", id, salon}         stan - 1; gdy spadnie do progu, automat układa zamówienie
 *   {akcja: "stan", rodzaj, id, salon, zmiana: -50..50}                  ręczna korekta stanu
 *   {akcja: "domow", rodzaj, id, salon, ilosc: 1..50}                    zamówienie u dostawcy od razu (status "zatwierdzone")
 *   {akcja: "automat", wlaczony?, prog?, ilosc?, zatwierdzanie?}         reguły automatu
 */
export const GET = obsluz(async () => {
  const ja = await requirePracownik("magazyn", "widzi");
  const s = await budujStan(ja);
  return ok({ oprawki: s.oprawki, pozycje: s.pozycje, automat: s.automat });
});

const Cel = z.object({ rodzaj: z.enum(["oprawka", "pozycja"]), id: Id, salon: SalonIdS });
const Akcja = z.discriminatedUnion("akcja", [
  Cel.extend({ akcja: z.literal("sprzedaj") }),
  Cel.extend({ akcja: z.literal("stan"), zmiana: z.number().int().min(-50).max(50) }),
  Cel.extend({ akcja: z.literal("domow"), ilosc: z.number().int().min(1).max(50) }),
  z.object({
    akcja: z.literal("automat"),
    wlaczony: z.boolean().optional(),
    prog: z.number().int().min(0).max(50).optional(),
    ilosc: z.number().int().min(1).max(100).optional(),
    zatwierdzanie: z.boolean().optional(),
  }),
]);

const DOSTAWCA_OPRAWEK = "Hurtownia oprawek";

type Rekord = { id: string; nazwa: string; stan: Record<SalonId, number>; dostawca: string };

/** zmienia stan oprawki albo pozycji; zwraca rekord przed i po (do historii) */
async function zmienStan(rodzaj: "oprawka" | "pozycja", id: string, salon: SalonId, o: number) {
  if (rodzaj === "oprawka") {
    return baza.zmien("oprawki", (lista) => {
      const r = lista.find((x) => x.id === id);
      if (!r) throw new BladApi(404, "Nie ma takiej oprawki.");
      const przed = structuredClone(r);
      if (r.stan[salon] + o < 0) throw new BladApi(409, `${r.nazwa}: w salonie ${NAZWA_SALONU[salon]} nie ma już sztuk.`);
      r.stan[salon] += o;
      return { przed, po: structuredClone(r), rek: { id: r.id, nazwa: r.nazwa, stan: r.stan, dostawca: DOSTAWCA_OPRAWEK } as Rekord, kolekcja: "oprawki" as const };
    });
  }
  return baza.zmien("magazyn", (m) => {
    const r = m.pozycje.find((x) => x.id === id);
    if (!r) throw new BladApi(404, "Nie ma takiej pozycji w magazynie.");
    const przed = structuredClone(r);
    if (r.stan[salon] + o < 0) throw new BladApi(409, `${r.nazwa.pl}: w salonie ${NAZWA_SALONU[salon]} nie ma już sztuk.`);
    r.stan[salon] += o;
    return { przed, po: structuredClone(r), rek: { id: r.id, nazwa: r.nazwa.pl, stan: r.stan, dostawca: r.dostawca } as Rekord, kolekcja: "magazyn" as const };
  });
}

async function nazwaRekordu(rodzaj: "oprawka" | "pozycja", id: string): Promise<Rekord> {
  if (rodzaj === "oprawka") {
    const r = (await baza.czytaj("oprawki")).find((x) => x.id === id);
    if (!r) throw new BladApi(404, "Nie ma takiej oprawki.");
    return { id: r.id, nazwa: r.nazwa, stan: { ...r.stan }, dostawca: DOSTAWCA_OPRAWEK };
  }
  const r = (await baza.czytaj("magazyn")).pozycje.find((x) => x.id === id);
  if (!r) throw new BladApi(404, "Nie ma takiej pozycji w magazynie.");
  return { id: r.id, nazwa: r.nazwa.pl, stan: { ...r.stan }, dostawca: r.dostawca };
}

function noweHurt(rek: Rekord, rodzaj: "oprawka" | "pozycja", salon: SalonId, ilosc: number, powod: ZamowienieHurt["powod"], status: ZamowienieHurt["status"], kto?: string): ZamowienieHurt {
  const t = znacznik();
  return {
    id: noweId("h"),
    dostawca: rek.dostawca,
    salon,
    pozycje: [{ rodzaj: rodzaj === "oprawka" ? "oprawka" : "magazyn", id: rek.id, nazwa: rek.nazwa, ilosc }],
    status,
    powod,
    kto,
    utworzono: t,
    zmieniono: t,
  };
}

export const PATCH = obsluz(async (req) => {
  tenSamOrigin(req);
  const ja = await requirePracownik("magazyn", "edytuje");
  const d = await cialo(req, Akcja);
  const kto = `${ja.imie} ${ja.nazwisko}`.trim();

  if (d.akcja === "automat") {
    const { akcja, ...zm } = d;
    void akcja;
    const w = await baza.zmien("magazyn", (m) => {
      const przed = { ...m.automat };
      Object.assign(m.automat, Object.fromEntries(Object.entries(zm).filter(([, v]) => v !== undefined)));
      return { przed, po: { ...m.automat } };
    });
    const opis =
      w.przed.wlaczony !== w.po.wlaczony
        ? `Automatyczne zamówienia: ${w.po.wlaczony ? "włączone" : "wyłączone"}`
        : w.przed.prog !== w.po.prog
          ? `Próg magazynu: ${w.przed.prog} na ${w.po.prog}`
          : w.przed.ilosc !== w.po.ilosc
            ? `Ile domawiać: ${w.przed.ilosc} na ${w.po.ilosc}`
            : `Zamówienia z automatu ${w.po.zatwierdzanie ? "czekają na zgodę" : "idą od razu"}`;
    return odpowiedz(ja, await zapiszZmiany(ja, opis, [{ kolekcja: "magazyn", id: "automat", przed: w.przed, po: w.po }]));
  }

  wymagajSalonu(ja, d.salon);

  if (d.akcja === "domow") {
    const rek = await nazwaRekordu(d.rodzaj, d.id);
    const h = noweHurt(rek, d.rodzaj, d.salon, d.ilosc, "reczne", "zatwierdzone", kto);
    await baza.zmien("zamowienia_hurt", (l) => {
      l.unshift(h);
    });
    const wpis = await zapiszZmiany(ja, `Domówione: ${d.ilosc} × ${rek.nazwa}, ${NAZWA_SALONU[d.salon]}`, [{ kolekcja: "zamowienia_hurt", id: h.id, przed: null, po: h }]);
    return odpowiedz(ja, wpis, 201);
  }

  const o = d.akcja === "sprzedaj" ? -1 : d.zmiana;
  if (o === 0) throw new BladApi(400, "Nic do zmiany.");
  const w = await zmienStan(d.rodzaj, d.id, d.salon, o);
  const zmiany: Zmiana[] = [{ kolekcja: w.kolekcja, id: d.id, przed: w.przed, po: w.po }];
  let opis =
    d.akcja === "sprzedaj"
      ? `Sprzedana 1 sztuka: ${w.rek.nazwa}, ${NAZWA_SALONU[d.salon]}`
      : `Stan ${w.rek.nazwa}, ${NAZWA_SALONU[d.salon]}: ${w.rek.stan[d.salon] - o} na ${w.rek.stan[d.salon]}`;

  /* automat: stan spadł do progu i nie ma jeszcze otwartego zamówienia na tę pozycję w tym salonie */
  const auto = (await baza.czytaj("magazyn")).automat;
  if (o < 0 && auto.wlaczony && w.rek.stan[d.salon] <= auto.prog) {
    const h = noweHurt(w.rek, d.rodzaj, d.salon, auto.ilosc, "automat", auto.zatwierdzanie ? "czeka" : "zatwierdzone");
    const dodane = await baza.zmien("zamowienia_hurt", (l) => {
      if (l.some((x) => czyOtwarteHurt(x) && x.salon === d.salon && x.pozycje.some((p) => p.id === d.id))) return false;
      l.unshift(h);
      return true;
    });
    if (dodane) {
      zmiany.push({ kolekcja: "zamowienia_hurt", id: h.id, przed: null, po: h });
      opis += `. Automat ułożył zamówienie: ${auto.ilosc} ${odm(auto.ilosc, "sztuka", "sztuki", "sztuk")}`;
    }
  }
  return odpowiedz(ja, await zapiszZmiany(ja, opis, zmiany));
});
