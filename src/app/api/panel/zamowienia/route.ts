import { obsluz, ok } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { budujStan } from "@/features/panel/serwer";

/* GET /api/panel/zamowienia -> {rezerwacje, zapytania, hurt}   (zamowienia: widzi; moce soczewek tylko z prawem "wzrok") */
export const GET = obsluz(async () => {
  const ja = await requirePracownik("zamowienia", "widzi");
  const s = await budujStan(ja);
  return ok({ rezerwacje: s.rezerwacje, zapytania: s.zapytania, hurt: s.hurt });
});
