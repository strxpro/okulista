import { obsluz, ok } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { budujStan } from "@/features/panel/serwer";

/* GET /api/panel/historia -> {wpisy: [{id, t, kto, kolekcja, akcja, opis, cofnieto?, moznaCofnac}]}  (ostatnie 60, bez danych przed/po) */
export const GET = obsluz(async () => {
  const ja = await requirePracownik();
  return ok({ wpisy: (await budujStan(ja)).historia });
});
