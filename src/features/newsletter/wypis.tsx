import { PrzyciskLink } from "@/components/ui/przycisk";
import { Szklo } from "@/components/ui/szklo";
import { sciezka } from "@/i18n/jezyki";
import { slowaNewslettera } from "@/i18n/newsletter";
import { jezykSerwera, slowaSerwera } from "@/i18n/serwer";
import { sprawdzWypis } from "./serwer";
import { PotwierdzWypis } from "./potwierdz-wypis";
import "./newsletter.css";

/** Strona z linku w liście. Samo otwarcie niczego nie usuwa (linki otwierają też skanery poczty), dopiero przycisk. */
export async function StronaWypisu({ token }: { token: string }) {
  const [{ wypis: s }, jezyk, w] = await Promise.all([slowaSerwera(slowaNewslettera), jezykSerwera(), sprawdzWypis(token)]);
  return (
    <main id="tresc" className="nl-strona" data-bez-odslony>
      <Szklo className="solid nl-karta nl-wypis">
        {w.stan === "jest" ? (
          <PotwierdzWypis token={token} adres={w.adres} />
        ) : (
          <div>
            <h1>{w.stan === "zly" ? s.zlyTytul : s.pustyTytul}</h1>
            <p className="cicho">{w.stan === "zly" ? s.zly : s.pusty}</p>
            <PrzyciskLink href={sciezka(jezyk, "/")}>{s.wroc}</PrzyciskLink>
          </div>
        )}
      </Szklo>
    </main>
  );
}