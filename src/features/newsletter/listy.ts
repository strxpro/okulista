import "server-only";
import { t } from "@/i18n/slownik";
import { LOCALE } from "@/i18n/jezyki";
import { slowaNewslettera } from "@/i18n/newsletter";
import { dataPl } from "@/lib/czas";
import { wyslijList, type WynikListu } from "@/server/poczta";
import type { Przypomnienie } from "@/server/typy";
import { sciezkaWypisu, tokenWypisu } from "./serwer";

const ADRES = () => (process.env.ADRES_STRONY || "http://localhost:3000").replace(/\/+$/, "");
const html = (s: string) => s.replace(/[&<>"']/g, (z) => `&#${z.charCodeAt(0)};`);

/** List o końcu zapasu soczewek, w języku klienta. Bez mocy i bez danych o wzroku. */
export function wyslijPrzypomnienie(p: Przypomnienie): Promise<WynikListu> {
  const s = t(slowaNewslettera, p.jezyk).list;
  const koniec = new Intl.DateTimeFormat(LOCALE[p.jezyk], { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Warsaw" }).format(dataPl(p.koniec));
  const wypis = ADRES() + sciezkaWypisu("p", p.id, p.jezyk);
  const zamow = `${ADRES()}${p.jezyk === "pl" ? "/" : `/${p.jezyk}`}#soczewki`;
  const akapity = [s.powitanie, s.tresc(p.produkt, koniec), s.coDalej];
  return wyslijList({
    do: p.email,
    temat: s.temat,
    tekst: [...akapity, `${s.przycisk}: ${zamow}`, s.dlaczego, `${s.wypisz}: ${wypis}`].join("\n\n"),
    html: `<div style="background:#f5f4f1;padding:32px 16px;font:17px/1.6 Arial,sans-serif;color:#161514"><div style="max-width:560px;margin:0 auto">${akapity
      .map((a) => `<p style="margin:0 0 20px">${html(a)}</p>`)
      .join("")}<p style="margin:32px 0"><a href="${html(zamow)}" style="display:inline-block;background:#161514;color:#f4f3f0;padding:15px 28px;border-radius:26px;text-decoration:none;font-weight:bold">${html(
      s.przycisk,
    )}</a></p><p style="margin:40px 0 0;font-size:14px;color:#55534d">${html(s.dlaczego)} <a href="${html(wypis)}" style="color:#55534d">${html(s.wypisz)}</a></p></div></div>`,
    klucz: `przypomnienie-${p.id}`,
    wypis: `${ADRES()}/api/newsletter/wypisz?t=${tokenWypisu("p", p.id)}`,
  });
}