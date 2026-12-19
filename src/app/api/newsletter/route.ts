import { z } from "zod";
import { cialo, limit, obsluz, ok, tenSamOrigin } from "@/server/api";
import { JezykS, TematS } from "@/server/typy";
import { emailPoprawny } from "@/features/wizyta/formaty";
import { zapiszAbonenta } from "@/features/newsletter/serwer";

/*
 * POST /api/newsletter { email, tematy: ["oprawki", ...], zgoda: true, jezyk } -> { ok: true }
 * Ten sam e-mail drugi raz poprawia istniejący wpis. Odpowiedź jest zawsze taka sama, więc nie zdradza, czy adres już był.
 */
const Cialo = z.object({
  email: z
    .string({ error: "Podaj adres e-mail." })
    .trim()
    .min(1, "Podaj adres e-mail.")
    .max(200, "Ten adres jest za długi.")
    .refine((e) => emailPoprawny(e) && z.email().safeParse(e).success, "Sprawdź adres e-mail, coś w nim nie pasuje."),
  tematy: z.array(TematS).min(1, "Zaznacz choć jeden temat.").max(10),
  zgoda: z.literal(true, { error: "Bez tej zgody nie możemy zapisać adresu." }),
  jezyk: JezykS.default("pl"),
});

export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  limit(req, "newsletter", 6, 60_000);
  const { email, tematy, jezyk } = await cialo(req, Cialo);
  await zapiszAbonenta({ email, tematy, jezyk });
  return ok({ ok: true });
});