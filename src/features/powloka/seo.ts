import "server-only";
import type { Metadata } from "next";
import { JEZYKI, LOCALE, sciezka, type Jezyk } from "@/i18n/jezyki";
import { t } from "@/i18n/slownik";
import { slowaWspolne } from "@/i18n/wspolne";
import { slowaPowloki } from "@/i18n/powloka";
import type { Salon } from "@/server/typy";

/*
 * SEO strony (funkcja powloka). Jedno miejsce na metadane każdej strony i języka:
 *
 *   export async function generateMetadata({ params }) {
 *     const { lang } = await params;
 *     return metadane(lang, "/oprawki/kocie", { tytul: "Kocie", opis: "...", obraz: "/oprawki/kocie.webp" });
 *   }
 *
 * Daje tytuł, opis, adres kanoniczny, hreflang (pl, en, it, x-default), Open Graph i kartę Twittera.
 * Obrazek OG domyślnie z /api/og (next/og: monogram, litery z tablicy, paleta strony).
 * Adres strony: zmienna ADRES_STRONY (np. https://optykadobner.pl), lokalnie http://localhost:3000.
 */
export const ADRES_STRONY = (process.env.ADRES_STRONY || "http://localhost:3000").replace(/\/+$/, "");

/** Strony, dla których /api/og zna tytuł (inne dostają obrazek strony głównej). */
export const STRONY_OG = ["start", "polityka", "regulamin"] as const;
export type StronaOg = (typeof STRONY_OG)[number];

const og = (jezyk: Jezyk) => LOCALE[jezyk].replace("-", "_");

/** hreflang dla ścieżki bez języka: { pl: "/regulamin", en: "/en/regulamin", it: "/it/regulamin", "x-default": "/regulamin" } */
export function alternatywy(sciezkaBez: string): Record<string, string> {
  const a: Record<string, string> = {};
  for (const j of JEZYKI) a[j] = sciezka(j, sciezkaBez);
  a["x-default"] = sciezka("pl", sciezkaBez);
  return a;
}

export type OpcjeMetadanych = {
  /** tytuł strony (bez nazwy salonu; szablon layoutu dopisze "| Optyka Dobner") */
  tytul?: string;
  opis?: string;
  /** który obrazek z /api/og */
  strona?: StronaOg;
  /** własny obrazek (ścieżka od korzenia strony), np. zdjęcie oprawki */
  obraz?: string;
  obrazAlt?: string;
};

export function metadane(jezyk: Jezyk, sciezkaBez: string, o: OpcjeMetadanych = {}): Metadata {
  const w = t(slowaWspolne, jezyk),
    s = t(slowaPowloki, jezyk);
  const opis = o.opis ?? s.seo.opis;
  const tytulOg = o.tytul ? `${o.tytul} | ${w.nazwa}` : s.seo.tytul;
  const obraz = o.obraz ?? `/api/og?jezyk=${jezyk}&strona=${o.strona ?? "start"}`;
  const obrazy = [{ url: obraz, width: o.obraz ? undefined : 1200, height: o.obraz ? undefined : 630, alt: o.obrazAlt ?? s.seo.obrazAlt }];
  return {
    ...(o.tytul ? { title: o.tytul } : {}),
    description: opis,
    alternates: { canonical: sciezka(jezyk, sciezkaBez), languages: alternatywy(sciezkaBez) },
    openGraph: {
      type: "website",
      siteName: w.nazwa,
      title: tytulOg,
      description: opis,
      url: sciezka(jezyk, sciezkaBez),
      locale: og(jezyk),
      alternateLocale: JEZYKI.filter((j) => j !== jezyk).map(og),
      images: obrazy,
    },
    twitter: { card: "summary_large_image", title: tytulOg, description: opis, images: [obraz] },
  };
}

/** Metadane całego layoutu strony (strona główna i domyślne dla podstron). */
export function metadaneLayoutu(jezyk: Jezyk): Metadata {
  const w = t(slowaWspolne, jezyk),
    s = t(slowaPowloki, jezyk);
  return {
    metadataBase: new URL(ADRES_STRONY),
    title: { default: s.seo.tytul, template: `%s | ${w.nazwa}` },
    applicationName: w.nazwa,
    ...metadane(jezyk, "/"),
    /* favicon: app/icon.svg (plik, monogram OD; podany wprost, bo layouty są w [lang]); ikona na ekran telefonu z /api/ikona (PNG z tego samego monogramu) */
    icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }], apple: [{ url: "/api/ikona?r=180", sizes: "180x180", type: "image/png" }] },
    formatDetection: { telephone: false },
  };
}

/* ---------- dane strukturalne (JSON-LD): oba salony jako Optician z godzinami ---------- */
const DNI_SCHEMA = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const telefonMiedzynarodowy = (t: string) => {
  const cyfry = t.replace(/\D/g, "");
  return cyfry.startsWith("48") && cyfry.length > 9 ? `+${cyfry}` : `+48${cyfry}`;
};
export function jsonLdSalonow(salony: readonly Salon[], jezyk: Jezyk) {
  const w = t(slowaWspolne, jezyk);
  const url = ADRES_STRONY + sciezka(jezyk, "/");
  return {
    "@context": "https://schema.org",
    "@graph": salony.map((s) => {
      const grupy = new Map<string, string[]>();
      s.godziny.forEach((g, i) => {
        if (!g) return;
        const k = `${g.od}-${g.do}`;
        grupy.set(k, [...(grupy.get(k) ?? []), `https://schema.org/${DNI_SCHEMA[i]}`]);
      });
      return {
        "@type": "Optician",
        "@id": `${ADRES_STRONY}/#salon-${s.id}`,
        name: s.nazwa,
        description: w.opis,
        url,
        image: `${ADRES_STRONY}/api/og?jezyk=${jezyk}&strona=start`,
        logo: `${ADRES_STRONY}/icon.svg`,
        telephone: telefonMiedzynarodowy(s.telefon),
        ...(s.email ? { email: s.email } : {}),
        priceRange: "zł",
        currenciesAccepted: "PLN",
        paymentAccepted: "Cash, Credit Card",
        address: {
          "@type": "PostalAddress",
          streetAddress: s.ulica.replace(/^ul\.\s*/i, "ul. "),
          postalCode: s.kod,
          addressLocality: s.miasto,
          addressCountry: "PL",
        },
        hasMap: s.mapa,
        openingHoursSpecification: [...grupy.entries()].map(([k, dni]) => {
          const [od, doG] = k.split("-").map((g) => g.padStart(5, "0"));
          return { "@type": "OpeningHoursSpecification", dayOfWeek: dni, opens: od, closes: doG };
        }),
        areaServed: ["Skoczów", "Bielsko-Biała"],
        availableLanguage: ["pl", "en", "it"],
      };
    }),
  };
}

/** JSON do <script type="application/ld+json">: bez "<", żeby nic nie zamknęło skryptu. */
export function jsonDoSkryptu(dane: unknown): string {
  return JSON.stringify(dane).replace(/</g, "\\u003c");
}
