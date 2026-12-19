import { randomBytes } from "node:crypto";
import { z } from "zod";
import { BladApi, cialo, obsluz, tenSamOrigin } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { baza } from "@/server/baza";
import { PoziomS, RolaS, SalonIdS } from "@/server/typy";
import { OBSZARY, OPIS_ROL } from "@/lib/typy-wspolne";
import { odpowiedz, zapiszZmiany } from "@/features/panel/serwer";
import { EMAIL } from "@/features/panel/import";

/*
 * PATCH /api/panel/pracownicy/[id] -> {stan, wpis}     (pracownicy: edytuje)
 *   {imie?, email?, rola?, prawa?, salony?, dwuetapowe?}     zmiana konta
 *   {stan: "zablokowany"}                                    odbierz dostęp (wylogowuje wszędzie)
 *   {stan: "aktywny"}                                        przywróć dostęp
 *   {noweZaproszenie: true}                                  nowy kod zaproszenia na 48 godzin
 * Własnej roli, uprawnień, salonów ani dostępu nie zmienisz (żeby nikt nie zamknął sobie panelu).
 */
const Prawa = z.object(Object.fromEntries(OBSZARY.map((o) => [o, PoziomS])) as Record<(typeof OBSZARY)[number], typeof PoziomS>);
const Zmiana = z.object({
  imie: z.string().trim().min(1, "Wpisz imię i nazwisko.").max(120).optional(),
  email: z.string().trim().toLowerCase().regex(EMAIL, "Sprawdź adres e-mail.").max(200).optional(),
  rola: RolaS.optional(),
  prawa: Prawa.optional(),
  salony: z.array(SalonIdS).min(1, "Zaznacz przynajmniej jeden salon.").optional(),
  dwuetapowe: z.boolean().optional(),
  stan: z.enum(["aktywny", "zablokowany"]).optional(),
  noweZaproszenie: z.literal(true).optional(),
});

const kod = () => {
  const z = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789",
    b = randomBytes(8);
  return Array.from(b, (x, i) => (i === 4 ? "-" : "") + z[x % z.length]).join("");
};

export const PATCH = obsluz(async (req, ctx: { params: Promise<{ id: string }> }) => {
  tenSamOrigin(req);
  const ja = await requirePracownik("pracownicy", "edytuje");
  const { id } = await ctx.params;
  const d = await cialo(req, Zmiana);
  const ty = id === ja.id;
  if (ty && (d.rola || d.prawa || d.salony || d.stan)) throw new BladApi(403, "Własnej roli i dostępu nie zmienisz. Poproś drugiego właściciela.");
  const w = await baza.zmien("pracownicy", (lista) => {
    const p = lista.find((x) => x.id === id);
    if (!p) throw new BladApi(404, "Nie ma już tego konta.");
    if (ja.rola !== "wlasciciel" && p.rola === "wlasciciel") throw new BladApi(403, "Konto właściciela zmienia tylko właściciel.");
    const przed = structuredClone(p);
    if (d.imie) {
      const [imie, ...reszta] = d.imie.split(/\s+/);
      p.imie = imie;
      p.nazwisko = reszta.join(" ");
    }
    if (d.email && d.email !== p.email) {
      if (lista.some((x) => x.id !== id && x.email.toLowerCase() === d.email)) throw new BladApi(409, "Ten e-mail ma już konto.", { email: "Ten e-mail ma już konto." });
      p.email = d.email;
    }
    if (d.rola) {
      p.rola = d.rola;
      if (!d.prawa) p.prawa = { ...OPIS_ROL[d.rola].prawa };
    }
    if (d.prawa) p.prawa = d.prawa;
    if (d.salony) p.salony = [...new Set(d.salony)];
    if (ja.rola !== "wlasciciel") {
      if (p.rola === "wlasciciel") throw new BladApi(403, "Rolę właściciela nadaje tylko właściciel.");
      for (const o of OBSZARY) if (p.prawa[o] > ja.prawa[o] && p.prawa[o] !== przed.prawa[o]) throw new BladApi(403, "Nie możesz nadać więcej uprawnień, niż ma Twoje konto.");
      /* jak przy dodawaniu konta: nowy dostęp tylko do własnych salonów */
      if (p.salony.some((s) => !przed.salony.includes(s) && !ja.salony.includes(s))) throw new BladApi(403, "Możesz dać dostęp tylko do swoich salonów.");
    }
    if (d.dwuetapowe !== undefined) p.dwuetapowe = d.dwuetapowe;
    if (d.stan === "zablokowany") {
      p.stan = "zablokowany";
      p.wersjaSesji += 1;
      delete p.zaproszenie;
    }
    if (d.stan === "aktywny") p.stan = p.haslo ? "aktywny" : "zaproszony";
    if (d.noweZaproszenie) {
      if (p.haslo) throw new BladApi(409, "To konto ma już hasło.");
      p.stan = "zaproszony";
      p.zaproszenie = { kod: kod(), wazneDo: new Date(Date.now() + 48 * 3600_000).toISOString() };
    }
    if (!lista.some((x) => x.rola === "wlasciciel" && x.stan === "aktywny")) throw new BladApi(409, "Panel musi mieć przynajmniej jednego aktywnego właściciela.");
    return { przed, po: structuredClone(p) };
  });
  const nazwa = `${w.po.imie} ${w.po.nazwisko}`.trim();
  const opis =
    d.stan === "zablokowany"
      ? `Odebrany dostęp: ${nazwa}`
      : d.stan === "aktywny"
        ? `Przywrócony dostęp: ${nazwa}`
        : d.noweZaproszenie
          ? `Nowe zaproszenie: ${nazwa}`
          : d.dwuetapowe !== undefined && Object.keys(d).length === 1
            ? `Logowanie dwuetapowe ${d.dwuetapowe ? "włączone" : "wyłączone"}: ${nazwa}`
            : `Zmienione konto: ${nazwa}`;
  return odpowiedz(ja, await zapiszZmiany(ja, opis, [{ kolekcja: "pracownicy", id, przed: w.przed, po: w.po }]));
});
