import { obsluz, ok } from "@/server/api";
import { baza } from "@/server/baza";
import { dodajDni, dzisiaj } from "@/lib/czas";
import type { KatalogCzatu } from "@/features/czat/katalog";

/*
 * GET /api/czat/katalog -> KatalogCzatu (src/features/czat/katalog.ts)
 * Dane do narzędzi czatu w przeglądarce: oprawki (nazwa, cena, kolory, stan w salonach), salony z godzinami,
 * dni wolne na 4 miesiące, ustawienia publiczne. Tylko to, co i tak widać na stronie. Bez danych osobowych.
 */
export const GET = obsluz(async () => {
  const [oprawki, salony, wolne, ustawienia] = await Promise.all([
    baza.czytaj("oprawki"),
    baza.czytaj("salony"),
    baza.czytaj("wolne"),
    baza.czytaj("ustawienia"),
  ]);
  const od = dzisiaj(),
    doDnia = dodajDni(od, 130);
  const katalog: KatalogCzatu = {
    oprawki: oprawki
      .filter((o) => o.aktywna)
      .map((o) => ({
        id: o.id,
        nazwa: o.nazwa,
        linia: o.linia,
        cena: o.cena,
        typ: o.typ,
        dla: o.dla,
        material: o.material,
        nowosc: o.nowosc,
        kolory: o.kolory.map((k) => ({ slug: k.slug, nazwa: k.nazwa, hex: k.hex })),
        stan: o.stan,
        slowa: o.slowa,
        ...(o.foto ? { foto: o.foto } : {}),
      })),
    salony: [...salony].sort((a, b) => a.kolejnosc - b.kolejnosc),
    wolne: wolne.filter((w) => w.data >= od && w.data <= doDnia),
    ustawienia: { sobotaSkoczow: ustawienia.sobotaSkoczow, miesiaceWizyt: ustawienia.miesiaceWizyt, dniRezerwacji: ustawienia.dniRezerwacji },
  };
  return ok(katalog);
});
