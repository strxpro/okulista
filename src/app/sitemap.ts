import type { MetadataRoute } from "next";
import { ADRES_STRONY, alternatywy } from "@/features/powloka/seo";
import { sciezka } from "@/i18n/jezyki";
import { pobierzOprawki } from "@/server/publiczne";

/*
 * /sitemap.xml (właściciel: powloka): strona główna, strony prawne i strony oprawek, każda z wersjami językowymi
 * (hreflang pl, en, it, x-default). Adres strony: zmienna ADRES_STRONY.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const oprawki = await pobierzOprawki().catch(() => []);
  const wpis = (sciezkaBez: string, priorytet: number, zmiana: MetadataRoute.Sitemap[number]["changeFrequency"], kiedy?: string) => ({
    url: ADRES_STRONY + sciezka("pl", sciezkaBez),
    lastModified: kiedy ? new Date(kiedy) : new Date(),
    changeFrequency: zmiana,
    priority: priorytet,
    alternates: {
      languages: Object.fromEntries(Object.entries(alternatywy(sciezkaBez)).map(([j, p]) => [j, ADRES_STRONY + p])),
    },
  });
  return [
    wpis("/", 1, "weekly"),
    ...oprawki.filter((o) => o.aktywna !== false).map((o) => wpis(`/oprawki/${o.id}`, 0.7, "weekly", o.dodano)),
    wpis("/polityka-prywatnosci", 0.2, "yearly", "2026-12-15"),
    wpis("/regulamin", 0.2, "yearly", "2026-12-15"),
  ];
}
