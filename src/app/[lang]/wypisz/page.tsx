import type { Metadata } from "next";
import { StronaWypisu } from "@/features/newsletter";
import { czyJezyk } from "@/i18n/jezyki";
import { slowaNewslettera } from "@/i18n/newsletter";
import { t } from "@/i18n/slownik";

/* /wypisz?t=... (link z listu): poza wyszukiwarkami, adres z tokenem nie wychodzi w nagłówku Referer. */
export async function generateMetadata({ params }: PageProps<"/[lang]/wypisz">): Promise<Metadata> {
  const { lang } = await params;
  if (!czyJezyk(lang)) return {};
  return { title: t(slowaNewslettera, lang).wypis.tytul, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function Wypisz({ searchParams }: PageProps<"/[lang]/wypisz">) {
  const { t: token } = await searchParams;
  return <StronaWypisu token={typeof token === "string" ? token : ""} />;
}