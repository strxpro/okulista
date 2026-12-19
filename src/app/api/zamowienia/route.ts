import { z } from "zod";
import { cialo, limit, obsluz, ok, tenSamOrigin } from "@/server/api";
import { Id, SalonIdS } from "@/server/typy";
import { PoleEmail, PoleImie, PoleJezyk, PoleKlucz, PoleTelefon, raz } from "@/features/wizyta/serwer/wspolne";
import { odpowiedzZamowienia, utworzZamowienie } from "@/features/wizyta/serwer/zamowienia";

/*
 * POST /api/zamowienia  (rezerwacja do odbioru w salonie: oprawki, soczewki, płyn; płatność przy odbiorze)
 * { salon, pozycje: [{ rodzaj, produktId, kolor?, ilosc }], imie, telefon, email?, zgodaKontakt: true,
 *   zgodaZdrowie?, moce?, jezyk, zrodlo?, klucz? }
 * -> { zamowienie: { id, numer, salon, wazneDo, razem } }
 * Ceny liczy serwer (katalog oprawek, magazyn). Moce tylko za wyraźną zgodą.
 */
const Moc = z
  .string()
  .trim()
  .regex(/^[+\-−]?\d{1,2}([.,]\d{2})?$/, "Moc w formacie -1,25")
  .transform((m) => m.replace("−", "-"))
  /* soczewki kontaktowe: od -20,00 do +20,00 co 0,25 */
  .refine((m) => {
    const v = Number(m.replace(",", "."));
    return Math.abs(v) <= 20 && Number.isInteger(v * 4);
  }, "Moc od -20,00 do +20,00 co 0,25");

const Cialo = z.object({
  salon: SalonIdS,
  pozycje: z
    .array(
      z.object({
        rodzaj: z.enum(["oprawka", "soczewki", "inne"]),
        produktId: Id,
        kolor: z.string().max(60).optional(),
        ilosc: z.number().int().min(1).max(20),
      }),
    )
    .min(1, "Dodaj choć jedną rzecz do rezerwacji.")
    .max(10),
  imie: PoleImie,
  telefon: PoleTelefon,
  email: PoleEmail,
  zgodaKontakt: z.literal(true, { error: "Bez tej zgody salon nie może przygotować rezerwacji." }),
  zgodaZdrowie: z.boolean().default(false),
  moce: z.object({ prawe: Moc.optional(), lewe: Moc.optional() }).optional(),
  jezyk: PoleJezyk,
  zrodlo: z.enum(["strona", "czat"]).default("strona"),
  klucz: PoleKlucz,
});

export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  limit(req, "zamowienia", 6, 60_000);
  const d = await cialo(req, Cialo);
  const z = await raz("zamowienia", d.klucz, () =>
    utworzZamowienie(req, {
      salon: d.salon,
      pozycje: d.pozycje,
      imie: d.imie,
      telefon: d.telefon,
      email: d.email,
      zgodaKontakt: true,
      zgodaZdrowie: d.zgodaZdrowie,
      moce: d.moce,
      jezyk: d.jezyk,
      zrodlo: d.zrodlo,
    }),
  );
  return ok(odpowiedzZamowienia(z));
});
