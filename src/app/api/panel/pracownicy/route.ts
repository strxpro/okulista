import { randomBytes } from "node:crypto";
import { z } from "zod";
import { BladApi, cialo, obsluz, ok, tenSamOrigin } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { baza, noweId } from "@/server/baza";
import { PoziomS, RolaS, SalonIdS, type Pracownik } from "@/server/typy";
import { znacznik } from "@/lib/czas";
import { OBSZARY, OPIS_ROL } from "@/lib/typy-wspolne";
import { budujStan, odpowiedz, zapiszZmiany } from "@/features/panel/serwer";
import { EMAIL } from "@/features/panel/import";

/*
 * GET  /api/panel/pracownicy -> {pracownicy: PracownikJawny[]}         (pracownicy: widzi)
 * POST /api/panel/pracownicy {imie, email, rola, prawa?, salony, dwuetapowe?} -> {stan, wpis}   (pracownicy: edytuje)
 *   Nowe konto ma stan "zaproszony" i kod zaproszenia ważny 48 godzin (link w demo: /panel/zaproszenie/<kod>, bez wysyłki e-maila).
 *   Nikt nie nada drugiej osobie więcej uprawnień, niż ma sam (właściciel może wszystko).
 */
export const GET = obsluz(async () => {
  const ja = await requirePracownik("pracownicy", "widzi");
  return ok({ pracownicy: (await budujStan(ja)).pracownicy });
});

const Prawa = z.object(Object.fromEntries(OBSZARY.map((o) => [o, PoziomS])) as Record<(typeof OBSZARY)[number], typeof PoziomS>);
const Nowy = z.object({
  imie: z.string().trim().min(1, "Wpisz imię i nazwisko.").max(120),
  email: z.string().trim().toLowerCase().regex(EMAIL, "Potrzebny jest poprawny e-mail, na niego pójdzie zaproszenie.").max(200),
  rola: RolaS,
  prawa: Prawa.optional(),
  salony: z.array(SalonIdS).min(1, "Zaznacz przynajmniej jeden salon."),
  dwuetapowe: z.boolean().default(true),
});

const kod = () => {
  const z = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789",
    b = randomBytes(8);
  return Array.from(b, (x, i) => (i === 4 ? "-" : "") + z[x % z.length]).join("");
};

export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  const ja = await requirePracownik("pracownicy", "edytuje");
  const d = await cialo(req, Nowy);
  const prawa = d.prawa ?? { ...OPIS_ROL[d.rola].prawa };
  if (ja.rola !== "wlasciciel") {
    if (d.rola === "wlasciciel") throw new BladApi(403, "Konto właściciela może dodać tylko właściciel.");
    for (const o of OBSZARY) if (prawa[o] > ja.prawa[o]) throw new BladApi(403, "Nie możesz nadać więcej uprawnień, niż ma Twoje konto.");
    if (d.salony.some((s) => !ja.salony.includes(s))) throw new BladApi(403, "Możesz dać dostęp tylko do swoich salonów.");
  }
  const [imie, ...reszta] = d.imie.split(/\s+/);
  const p: Pracownik = {
    id: noweId("p"),
    imie,
    nazwisko: reszta.join(" "),
    email: d.email,
    rola: d.rola,
    salony: [...new Set(d.salony)],
    prawa,
    haslo: null,
    stan: "zaproszony",
    zaproszenie: { kod: kod(), wazneDo: new Date(Date.now() + 48 * 3600_000).toISOString() },
    wersjaSesji: 0,
    dwuetapowe: d.dwuetapowe,
    utworzono: znacznik(),
  };
  await baza.zmien("pracownicy", (lista) => {
    if (lista.some((x) => x.email.toLowerCase() === p.email)) throw new BladApi(409, "Ten e-mail ma już konto.", { email: "Ten e-mail ma już konto." });
    lista.push(p);
  });
  const wpis = await zapiszZmiany(ja, `Zaproszenie dla: ${d.imie} (${OPIS_ROL[d.rola].nazwa})`, [{ kolekcja: "pracownicy", id: p.id, przed: null, po: p }]);
  return odpowiedz(ja, wpis, 201);
});
