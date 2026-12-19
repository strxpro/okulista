import { z } from "zod";
import type { NextRequest } from "next/server";
import { BladApi, cialo, limit, obsluz, ok, tenSamOrigin } from "@/server/api";
import { baza, noweId } from "@/server/baza";
import { Id, SalonIdS, type Zapytanie } from "@/server/typy";
import { urzadzenieZUA, zapiszZdarzenie } from "@/server/zdarzenia";
import { znacznik } from "@/lib/czas";
import { MOCE_PYTANIA, maMoc } from "@/features/soczewki/zasady-pytania";
import { emailPoprawny, mocDoApi, telefonLadny, telefonPoprawny } from "@/features/wizyta/formaty";
import { powiadomWlasciciela } from "@/features/wizyta/serwer/powiadom";
import { PoleEmail, PoleImie, PoleJezyk, PoleKlucz, raz } from "@/features/wizyta/serwer/wspolne";

/*
 * POST /api/zapytania  ("Zapytaj, zanim przyjedziesz": pytanie z listą oprawek)
 * { salon?, oprawki: [{ id, kolor? }], imie, telefon?, email?, kontakt?, wiadomosc, zgodaKontakt: true, jezyk, klucz? }
 * -> { zapytanie: { id } }
 * kontakt = jedno pole "Telefon albo e-mail" z formularza; serwer sam rozpoznaje, co to jest.
 * Potrzebny telefon albo e-mail, wiadomość albo choć jedna oprawka, zgoda na kontakt.
 *
 * Pytanie o inne soczewki (sekcja Soczewki, wybór "Inne"): to samo plus { rodzaj: "soczewki", salon, telefon, wiadomosc,
 * zgodaZdrowie?, moce?: { prawe: -2.25, lewe: -1.75 } }. Moce (także wpisane w treść) tylko za wyraźną zgodą, inaczej 400.
 * Moce leżą w osobnym polu, nigdy w treści wiadomości ani w powiadomieniu.
 */
const MocOka = z.number().refine((v) => MOCE_PYTANIA.includes(v), "Wybierz moc z listy.");
const Cialo = z
  .object({
    salon: SalonIdS.nullable().optional(),
    oprawki: z
      .array(z.object({ id: Id, kolor: z.string().max(60).optional() }))
      .max(12, "Najwyżej 12 oprawek w jednym pytaniu.")
      .default([]),
    imie: PoleImie,
    telefon: z.string().max(40).optional(),
    email: PoleEmail,
    kontakt: z.string().max(200).optional(),
    wiadomosc: z.string().max(2000, "Wiadomość może mieć najwyżej 2000 znaków.").default(""),
    zgodaKontakt: z.literal(true, { error: "Bez tej zgody salon nie może odpisać." }),
    rodzaj: z.literal("soczewki").optional(),
    zgodaZdrowie: z.boolean().default(false),
    moce: z.object({ prawe: MocOka, lewe: MocOka }).optional(),
    jezyk: PoleJezyk,
    zrodlo: z.enum(["strona", "czat"]).default("strona"),
    klucz: PoleKlucz,
  })
  .transform((d, ctx) => {
    let telefon = d.telefon?.trim() || undefined;
    let email = d.email;
    const k = d.kontakt?.trim();
    if (k) {
      if (k.includes("@")) email ??= k;
      else telefon ??= k;
    }
    if (email && !emailPoprawny(email)) ctx.addIssue({ code: "custom", path: ["kontakt"], message: "Sprawdź adres e-mail, coś w nim nie pasuje." });
    if (telefon && !telefonPoprawny(telefon)) ctx.addIssue({ code: "custom", path: ["kontakt"], message: "Sprawdź numer telefonu, coś w nim nie pasuje." });
    if (!telefon && !email) ctx.addIssue({ code: "custom", path: ["kontakt"], message: "Podaj telefon albo e-mail, żeby salon mógł odpisać." });
    if (d.rodzaj === "soczewki") {
      if (!telefon) ctx.addIssue({ code: "custom", path: ["telefon"], message: "Podaj numer telefonu." });
      if (!d.salon) ctx.addIssue({ code: "custom", path: ["salon"], message: "Wybierz salon." });
      if (d.wiadomosc.trim().length < 3) ctx.addIssue({ code: "custom", path: ["wiadomosc"], message: "Napisz, jakie soczewki nosisz albo jakich szukasz." });
      if ((d.moce || maMoc(d.wiadomosc)) && !d.zgodaZdrowie)
        ctx.addIssue({ code: "custom", path: ["zgodaZdrowie"], message: "Moce soczewek zapisujemy tylko za Twoją wyraźną zgodą." });
    } else if (d.moce) ctx.addIssue({ code: "custom", path: ["moce"], message: "Moce można podać tylko w pytaniu o soczewki." });
    if (!d.rodzaj && !d.wiadomosc.trim() && !d.oprawki.length) ctx.addIssue({ code: "custom", path: ["wiadomosc"], message: "Napisz choć kilka słów albo dodaj oprawki." });
    return { ...d, telefon: telefon ? telefonLadny(telefon) : undefined, email, wiadomosc: d.wiadomosc.trim() };
  });
type Dane = z.infer<typeof Cialo>;

async function zapisz(req: NextRequest, d: Dane): Promise<Zapytanie> {
  const [katalog, salony] = await Promise.all([baza.czytaj("oprawki"), baza.czytaj("salony")]);
  const oprawki: Zapytanie["oprawki"] = [];
  for (const o of d.oprawki) {
    const jest = katalog.find((x) => x.id === o.id);
    if (!jest || oprawki.some((x) => x.id === o.id)) continue;
    const kolor = o.kolor && jest.kolory.some((k) => k.slug === o.kolor) ? o.kolor : undefined;
    oprawki.push(kolor ? { id: o.id, kolor } : { id: o.id });
  }
  if (!oprawki.length && !d.wiadomosc) throw new BladApi(400, "Napisz choć kilka słów albo dodaj oprawki.", { wiadomosc: "Napisz choć kilka słów albo dodaj oprawki." });
  const t = znacznik();
  const soczewki = d.rodzaj === "soczewki";
  const zap: Zapytanie = {
    id: noweId("z"),
    ...(soczewki ? { rodzaj: "soczewki" as const, zgodaZdrowie: d.zgodaZdrowie } : {}),
    ...(soczewki && d.moce ? { moce: { prawe: mocDoApi(d.moce.prawe), lewe: mocDoApi(d.moce.lewe) } } : {}),
    salon: d.salon ?? null,
    oprawki,
    imie: d.imie,
    telefon: d.telefon,
    email: d.email,
    /* dopisek, żeby salon od razu wiedział, o co chodzi (lista i szczegóły w panelu pokazują samą treść) */
    wiadomosc: soczewki ? `Soczewki na zamówienie: ${d.wiadomosc}`.slice(0, 2000) : d.wiadomosc,
    zgodaKontakt: true,
    status: "nowe",
    zrodlo: d.zrodlo,
    jezyk: d.jezyk,
    utworzono: t,
    zmieniono: t,
  };
  await baza.zmien("zapytania", (lista) => {
    lista.unshift(zap);
  });

  const miasto = salony.find((s) => s.id === zap.salon)?.miasto;
  const n = oprawki.length;
  await zapiszZdarzenie({
    typ: "zapytanie",
    salon: zap.salon ?? undefined,
    oprawkaId: oprawki[0]?.id,
    wartosc: String(n),
    jezyk: zap.jezyk,
    urzadzenie: urzadzenieZUA(req.headers.get("user-agent")),
  }).catch(() => {});
  powiadomWlasciciela({
    rodzaj: "zapytanie",
    id: zap.id,
    salon: zap.salon ?? undefined,
    tekst: `Nowe pytanie ${soczewki ? "o soczewki na zamówienie" : "ze strony"}${miasto ? ` (${miasto})` : ""}${n ? `: ${n} ${n === 1 ? "oprawka" : n < 5 ? "oprawki" : "oprawek"}` : ""}.`,
  });
  return zap;
}

export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  limit(req, "zapytania", 6, 60_000);
  const d = await cialo(req, Cialo);
  const zap = await raz("zapytania", d.klucz, () => zapisz(req, d));
  return ok({ zapytanie: { id: zap.id } });
});
