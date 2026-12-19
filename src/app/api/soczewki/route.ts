import { z } from "zod";
import { BladApi, limit, obsluz, ok, tenSamOrigin, cialo } from "@/server/api";
import { zapiszPrzypomnienie } from "@/server/przypomnienia";
import { pobierzProduktyNaStronie } from "@/server/publiczne";
import { SalonIdS } from "@/server/typy";
import { bladOka, DODATKI, soczewka, SOCZEWKI, takieSame, type Oko } from "@/features/soczewki/katalog";
import { pozycjeSoczewek } from "@/features/soczewki/serwer";
import { MIESIACE, planPrzypomnienia, policzZapas } from "@/features/soczewki/zapas";
import { emailPoprawny, mocDoApi } from "@/features/wizyta/formaty";
import { PoleImie, PoleJezyk, PoleKlucz, PoleTelefon, raz } from "@/features/wizyta/serwer/wspolne";
import { odpowiedzZamowienia, utworzZamowienie } from "@/features/wizyta/serwer/zamowienia";
import { dzisiaj } from "@/lib/czas";

/*
 * GET /api/soczewki -> { produkty: ProduktPubliczny[] }  (soczewki i płyn ze strony, ze stanem w salonach)
 *
 * POST /api/soczewki  (zamówienie soczewek z katalogu do odbioru w salonie)
 * { soczewka, bc, miesiace: 1|3|6|12, jednakowe, salon, imie, telefon, zgodaKontakt: true, zgodaZdrowie?,
 *   moce?: { prawe: Oko, lewe: Oko }, przypomnienie?: { email }, jezyk, klucz? }      Oko = { sfera, cylinder?, os?, dodatek? }
 * -> { zamowienie: { id, numer, salon, wazneDo, razem }, przypomnienie: { koniec, wyslijDnia, zapisane } | null }
 * Liczbę pudełek, cenę i daty liczy serwer. Moce muszą być w zakresie, w którym producent robi daną soczewkę.
 * Moce (dane o zdrowiu) tylko za wyraźną zgodą; bez zgody serwer odrzuca moce (400). Moce nie idą do Telegrama ani do Groq:
 * powiadomienie właściciela mówi tylko "Nowe zamówienie soczewek". E-mail z przypomnienia nie trafia do zamówienia.
 */
export const GET = obsluz(async (req) => {
  limit(req, "soczewki-lista", 120, 60_000);
  const produkty = (await pobierzProduktyNaStronie()).filter((p) => p.rodzaj === "soczewki" || p.rodzaj === "plyn");
  return ok({ produkty });
});

const OkoS = z.object({
  sfera: z.number().min(-20).max(20),
  cylinder: z.number().min(-10).max(0).optional(),
  os: z.number().int().min(0).max(180).optional(),
  dodatek: z.enum(DODATKI).optional(),
});

const Cialo = z.object({
  soczewka: z.enum(SOCZEWKI.map((s) => s.id)),
  bc: z.number(),
  miesiace: z.literal(MIESIACE),
  /** takie same moce w obu oczach (pudełko może być wspólne); gdy są moce, liczy to serwer */
  jednakowe: z.boolean().default(false),
  salon: SalonIdS,
  imie: PoleImie,
  telefon: PoleTelefon,
  zgodaKontakt: z.literal(true, { error: "Bez tej zgody salon nie może przygotować zamówienia." }),
  zgodaZdrowie: z.boolean().default(false),
  moce: z.object({ prawe: OkoS, lewe: OkoS }).optional(),
  przypomnienie: z.object({ email: z.string().trim().max(200).refine(emailPoprawny, "Sprawdź adres e-mail, coś w nim nie pasuje.") }).optional(),
  jezyk: PoleJezyk,
  klucz: PoleKlucz,
});

const POLA: Record<keyof Oko, string> = { sfera: "mocy", cylinder: "cylindra", os: "osi", dodatek: "dodatku" };
const szczegoly = (o: Oko) => ({ cylinder: o.cylinder === undefined ? undefined : mocDoApi(o.cylinder), os: o.os, dodatek: o.dodatek });

export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  limit(req, "soczewki", 6, 60_000);
  const d = await cialo(req, Cialo);
  const s = soczewka(d.soczewka);
  if (!s) throw new BladApi(400, "Wybierz soczewki z listy.");
  if (!s.bc.includes(d.bc)) throw new BladApi(400, `${s.nazwa} nie ma krzywizny ${d.bc}.`, { bc: "Wybierz krzywiznę z listy." });
  if (d.moce && !d.zgodaZdrowie) throw new BladApi(400, "Moce soczewek zapisujemy tylko za Twoją wyraźną zgodą.", { zgodaZdrowie: "Zaznacz zgodę albo usuń moce." });
  if (d.moce)
    for (const oko of ["prawe", "lewe"] as const) {
      const zle = bladOka(s, d.moce[oko]);
      if (zle) throw new BladApi(400, `${s.nazwa} nie ma takiej wartości ${POLA[zle]} (${oko} oko).`, { [`moce.${oko}.${zle}`]: "Wybierz wartość z listy." });
    }

  const jednakowe = d.moce ? takieSame([d.moce.prawe, d.moce.lewe]) : d.jednakowe;
  const wOfercie = new Set((await pozycjeSoczewek()).map((p) => p.id));
  const sztuki = s.opakowania.map((o) => o.sztuk).filter((n) => wOfercie.has(`so-${s.id}-${n}`));
  const zapas = policzZapas(s, sztuki, d.miesiace, jednakowe);
  if (!zapas) throw new BladApi(400, "Na tyle miesięcy nie da się podzielić całych pudełek. Wybierz dłuższy zapas.", { miesiace: "Wybierz dłuższy zapas." });

  const plan = planPrzypomnienia(dzisiaj(), zapas.dni);
  const wynik = await raz("soczewki", d.klucz, async () => {
    const z = await utworzZamowienie(req, {
      salon: d.salon,
      pozycje: [{ rodzaj: "soczewki", produktId: `so-${s.id}-${zapas.sztuk}`, ilosc: zapas.ile }],
      imie: d.imie,
      telefon: d.telefon,
      zgodaKontakt: true,
      zgodaZdrowie: d.zgodaZdrowie,
      moce: d.moce && {
        prawe: mocDoApi(d.moce.prawe.sfera),
        lewe: mocDoApi(d.moce.lewe.sfera),
        ...(s.konstrukcja === "sfera" ? {} : { szczegoly: { prawe: szczegoly(d.moce.prawe), lewe: szczegoly(d.moce.lewe) } }),
      },
      soczewki: { soczewka: s.id, bc: d.bc, srednica: s.srednica, miesiace: d.miesiace, dni: zapas.dni, koniec: plan.koniec },
      jezyk: d.jezyk,
      zrodlo: "strona",
    });
    if (!d.przypomnienie) return { ...odpowiedzZamowienia(z), przypomnienie: null };
    let zapisane = false;
    if (plan.mozna) {
      /* zamówienie już jest: błąd zapisu przypomnienia nie może go cofnąć, klient dostaje uczciwą informację */
      try {
        await zapiszPrzypomnienie({ email: d.przypomnienie.email, produkt: s.nazwa, zamowienieId: z.id, jezyk: d.jezyk, koniec: plan.koniec, wyslijDnia: plan.wyslijDnia });
        zapisane = true;
      } catch (e) {
        console.error("[soczewki] przypomnienie:", e instanceof Error ? e.message : "?");
      }
    }
    return { ...odpowiedzZamowienia(z), przypomnienie: { koniec: plan.koniec, wyslijDnia: plan.wyslijDnia, zapisane } };
  });
  return ok(wynik);
});