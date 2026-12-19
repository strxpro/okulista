import { Ikona } from "@/components/ui/ikony";
import { PrzyciskLink } from "@/components/ui/przycisk";
import { sciezka } from "@/i18n/jezyki";
import { slowaPowloki } from "@/i18n/powloka";
import { jezykSerwera, slowaSerwera } from "@/i18n/serwer";
import { PrzyciskLupy } from "./przycisk-lupy";

/*
 * Strona 404 w stylu strony: tablica do badania wzroku, na której nic nie ma. Tynk przy brzegach,
 * powrót na stronę główną i wyszukiwarka (lupa).
 */
export async function NieZnaleziono() {
  const [s, jezyk] = await Promise.all([slowaSerwera(slowaPowloki), jezykSerwera()]);
  const n = s.nieZnaleziono;
  return (
    <main id="tresc" className="pw-404" tabIndex={-1}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="mur l" src="/sciany/sciana-c-l.webp" alt="" width={888} height={1350} loading="lazy" decoding="async" style={{ top: "-4%" }} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="mur p pw-odwr pw-niski" src="/sciany/sciana-b-p.webp" alt="" width={888} height={1350} loading="lazy" decoding="async" style={{ top: "14%" }} />
      <div className="wrap">
        <div className="pw-404-tablica" aria-hidden="true">
          <span>404</span>
          <span>E F P</span>
          <span>T O Z L D</span>
        </div>
        <h1 className="naglowek" style={{ marginTop: "clamp(36px, 5vw, 64px)" }}>
          {n.tytul}
        </h1>
        <p className="lead cicho" style={{ marginTop: 22 }}>
          {n.opis}
        </p>
        <div className="pw-404-akcje">
          <PrzyciskLink href={sciezka(jezyk, "/")} wariant="ciemny" ikona={<Ikona nazwa="strzalka" />}>
            {n.wroc}
          </PrzyciskLink>
          <PrzyciskLupy>{n.szukaj}</PrzyciskLupy>
        </div>
      </div>
    </main>
  );
}
