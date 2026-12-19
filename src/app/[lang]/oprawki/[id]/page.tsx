import type { Metadata } from "next";
import { StronaOprawki } from "@/features/oprawki";
import { ADRES_STRONY, jsonDoSkryptu, metadane } from "@/features/powloka/seo";
import { pobierzOprawke, pobierzSalony } from "@/server/publiczne";
import { czyJezyk, sciezka, type Jezyk } from "@/i18n/jezyki";
import { slowaOprawek } from "@/i18n/oprawki";
import { tekst } from "@/i18n/slownik";
import { zdjecieKafla } from "@/lib/galeria";

/* Strona produktu: /oprawki/<id>, /en/oprawki/<id>, /it/oprawki/<id>. Treść: funkcja oprawki.
   Metadane przez metadane() powłoki: kanoniczny adres, hreflang, Open Graph (zdjęcie oprawki) i karta Twittera. */
const jezykZ = (lang: string): Jezyk => (czyJezyk(lang) ? lang : "pl");

export async function generateMetadata({ params }: PageProps<"/[lang]/oprawki/[id]">): Promise<Metadata> {
  const { lang, id } = await params;
  const o = await pobierzOprawke(id);
  if (!o) return {};
  const j = jezykZ(lang);
  const s = slowaOprawek[j];
  return metadane(j, `/oprawki/${o.id}`, { tytul: o.nazwa, opis: s.metaOpis(o.nazwa, tekst(o.opis, j)), obraz: zdjecieKafla(o), obrazAlt: o.nazwa });
}

export default async function StronaProduktu({ params, searchParams }: PageProps<"/[lang]/oprawki/[id]">) {
  const [{ lang, id }, q] = await Promise.all([params, searchParams]);
  const kolor = typeof q.kolor === "string" ? q.kolor : undefined;
  const j = jezykZ(lang);
  const [o, salony] = await Promise.all([pobierzOprawke(id), pobierzSalony()]);
  /* dane strukturalne produktu: nazwa, opis, cena, dostępność; bez obietnic zdrowotnych */
  const ld = o
    ? {
        "@context": "https://schema.org",
        "@type": "Product",
        name: o.nazwa,
        description: tekst(o.opis, j),
        image: `${ADRES_STRONY}${zdjecieKafla(o)}`,
        sku: o.id,
        category: o.typ === "przeciwsloneczne" ? "Sunglasses" : "Eyeglass frames",
        material: tekst(o.materialOpis, j),
        color: o.kolory.map((k) => tekst(k.nazwa, j)).join(", "),
        weight: { "@type": "QuantitativeValue", value: o.waga, unitCode: "GRM" },
        offers: {
          "@type": "Offer",
          url: `${ADRES_STRONY}${sciezka(j, `/oprawki/${o.id}`)}`,
          price: o.cena,
          priceCurrency: "PLN",
          /* na półce: tylko w salonie; zero sztuk: sprowadzamy na zamówienie (BackOrder, nie PreOrder: produkt już jest w sprzedaży) */
          availability: o.stan.skoczow + o.stan.wapienica > 0 ? "https://schema.org/InStoreOnly" : "https://schema.org/BackOrder",
          availableAtOrFrom: salony.map((x) => ({ "@type": "Place", name: x.nazwa, address: `${x.ulica}, ${x.kod} ${x.miasto}` })),
        },
      }
    : null;
  return (
    <>
      {ld && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonDoSkryptu(ld) }} />}
      <StronaOprawki id={id} kolor={kolor} />
    </>
  );
}
