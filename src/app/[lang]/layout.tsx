import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import "../globals.css";
import { klasyFontow } from "../fonty";
import { JEZYKI, czyJezyk } from "@/i18n/jezyki";
import { JezykProvider } from "@/i18n/klient";
import { t } from "@/i18n/slownik";
import { slowaWspolne } from "@/i18n/wspolne";
import { PlynnyScroll } from "@/components/plynny-scroll";
import { Teleport } from "@/components/teleport";
import { OdswiezPoZmianie } from "@/components/odswiez-po-zmianie";
import { Powloka, Sciany, Stopka } from "@/features/powloka";
import { metadaneLayoutu } from "@/features/powloka/seo";
import { SKRYPT_TEKSTU } from "@/features/powloka/tekst";
import { Czat } from "@/features/czat";
import { LicznikOdwiedzin } from "@/features/telegram";

/*
 * Layout strony dla klientów (pl, en, it). Właściciel: architekt.
 * Kolejność: link "Przejdź do treści", strona (każda strona renderuje własne <main id="tresc">), stopka,
 * warstwy nad stroną (powłoka: menu, lupa, dolny pasek, kursor; czat; teleport).
 */
export function generateStaticParams() {
  return JEZYKI.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!czyJezyk(lang)) return {};
  /* powloka: tytuł, opis, hreflang, Open Graph (/api/og), karta Twittera, ikona na telefon (src/features/powloka/seo.ts) */
  return metadaneLayoutu(lang);
}

export const viewport: Viewport = {
  themeColor: "#e5e4e1",
  colorScheme: "light",
};

export default async function LayoutStrony({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!czyJezyk(lang)) notFound();
  const s = t(slowaWspolne, lang);
  return (
    <html lang={lang} className={klasyFontow} suppressHydrationWarning>
      <head>
        {/* powloka: zapamiętany większy tekst (aA) wraca przed pierwszym malowaniem jako html[data-tekst] */}
        <script dangerouslySetInnerHTML={{ __html: SKRYPT_TEKSTU }} />
      </head>
      <body>
        <a href="#tresc" className="btn glass solid s fixed top-3 left-3 z-[100] -translate-y-[200%] focus:translate-y-0">
          {s.przejdzDoTresci}
        </a>
        <JezykProvider jezyk={lang}>
          <Sciany />
          {children}
          <Stopka />
          <Powloka />
          <Czat />
          <Teleport />
          <PlynnyScroll />
          <OdswiezPoZmianie />
          <LicznikOdwiedzin jezyk={lang} />
        </JezykProvider>
      </body>
    </html>
  );
}
