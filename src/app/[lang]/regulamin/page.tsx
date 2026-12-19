import type { Metadata } from "next";
import { StronaPrawna } from "@/features/powloka";
import { metadane } from "@/features/powloka/seo";
import { czyJezyk } from "@/i18n/jezyki";
import { t } from "@/i18n/slownik";
import { slowaPrawne } from "@/i18n/prawne";

export async function generateMetadata({ params }: PageProps<"/[lang]/regulamin">): Promise<Metadata> {
  const { lang } = await params;
  if (!czyJezyk(lang)) return {};
  const s = t(slowaPrawne, lang).regulamin;
  return metadane(lang, "/regulamin", { tytul: s.tytul, opis: s.opis, strona: "regulamin" });
}

export default function Regulamin() {
  return <StronaPrawna rodzaj="regulamin" />;
}