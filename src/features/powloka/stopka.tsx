import Link from "next/link";
import { Ikona } from "@/components/ui/ikony";
import { sciezka } from "@/i18n/jezyki";
import { slowaPowloki } from "@/i18n/powloka";
import { jezykSerwera, slowaSerwera } from "@/i18n/serwer";
import { slowaWspolne } from "@/i18n/wspolne";
import { scianaSrc } from "@/lib/tynk";
import { pobierzSalony } from "@/server/publiczne";
import { godzinyOpis, hrefTelefonu } from "./godziny-opis";
import { LewitujacaOprawka } from "./lewitujaca-oprawka";
import { JezykiStopki, LinkSalonu, LinkSekcji } from "./linki";
import { LogoOD } from "./logo";
import { SEKCJE_MENU } from "./stale";
import { jsonDoSkryptu, jsonLdSalonow } from "./seo";

/*
 * Stopka: oba salony (adres, godziny skrótem, telefon, mapa), sekcje, strony prawne, języki, duży znak DOBNER
 * w układzie "Głębszy" z rozpiski (tynk przy brzegach, litery z tablicy z delikatną fakturą tynku) i dane
 * strukturalne (JSON-LD Optician) obu salonów z godzinami.
 */
export async function Stopka() {
  const [s, w, jezyk, salony] = await Promise.all([slowaSerwera(slowaPowloki), slowaSerwera(slowaWspolne), jezykSerwera(), pobierzSalony()]);
  const nazwy = w.sekcje as Record<string, string>;
  const lista = [...salony].sort((a, b) => a.kolejnosc - b.kolejnosc);
  return (
    <footer className="pw-stopka" aria-labelledby="pw-stopka-t">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="mur p dalej" src={scianaSrc("sciana-a-p")} alt="" width={888} height={1350} loading="lazy" decoding="async" style={{ top: "-8%" }} />
      <div className="wrap">
        <h2 id="pw-stopka-t" className="vh">
          {w.nazwa}
        </h2>
        <div className="pw-stopka-gora">
          <div className="pw-stopka-marka">
            <LogoOD />
            <p className="tab" style={{ fontSize: 30, lineHeight: 1, marginTop: 18 }}>
              {w.nazwa}
            </p>
            <p className="cicho" style={{ marginTop: 12, maxWidth: "22em" }}>
              {s.stopka.opis}
            </p>
            <p className="cicho" style={{ marginTop: 16, fontSize: "calc(15px * var(--tekst))", display: "flex", alignItems: "center", gap: 9 }}>
              <Ikona nazwa="tarcza" style={{ width: 17, height: 17, flex: "none" }} />
              {s.stopka.bezCiasteczek}
            </p>
          </div>
          {lista.map((sa) => (
            <div key={sa.id}>
              <h3>{sa.miasto}</h3>
              <p className="pw-salon-nazwa">{sa.nazwa}</p>
              <address>
                {sa.ulica}
                <br />
                {sa.kod} {sa.miasto}
              </address>
              <dl className="pw-godz">
                {godzinyOpis(sa, s.dni).map((r) => (
                  <div key={r.dni} style={{ display: "contents" }}>
                    <dt>{r.dni}</dt>
                    <dd className={r.godziny ? undefined : "zam"}>{r.godziny ?? s.zamkniete}</dd>
                  </div>
                ))}
              </dl>
              <div className="pw-stopka-linki">
                <LinkSalonu typ="telefon" salon={sa.id} href={hrefTelefonu(sa.telefon)}>
                  <Ikona nazwa="telefon" />
                  {sa.telefon}
                </LinkSalonu>
                <LinkSalonu typ="mapa" salon={sa.id} href={sa.mapa} target="_blank" rel="noopener noreferrer">
                  <Ikona nazwa="pinezka" />
                  {s.stopka.mapa}
                </LinkSalonu>
              </div>
            </div>
          ))}
          <div>
            <h2>{s.stopka.strona}</h2>
            <nav aria-label={s.stopka.strona}>
              <ul>
                {SEKCJE_MENU.map((id) => (
                  <li key={id}>
                    <LinkSekcji id={id} tele={nazwy[id]}>
                      {nazwy[id]}
                    </LinkSekcji>
                  </li>
                ))}
              </ul>
            </nav>
            <h2>{s.stopka.prawne}</h2>
            <ul>
              <li>
                <Link href={sciezka(jezyk, "/polityka-prywatnosci")}>{s.stopka.polityka}</Link>
              </li>
              <li>
                <Link href={sciezka(jezyk, "/regulamin")}>{s.stopka.regulamin}</Link>
              </li>
            </ul>
            <h2>{s.stopka.jezyk}</h2>
            <JezykiStopki />
          </div>
        </div>

        <div className="pw-znak-miejsce" aria-hidden="true">
          <div className="pw-znak">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="l" src="/sciany/sciana-b-l.webp" alt="" width={888} height={1350} loading="lazy" decoding="async" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="p" src="/sciany/sciana-b-p.webp" alt="" width={888} height={1350} loading="lazy" decoding="async" />
            <p>Dobner</p>
          </div>
          <LewitujacaOprawka />
        </div>

        <div className="pw-stopka-dol cicho">
          <p>{s.stopka.prawa(new Date().getFullYear())}</p>
          <p>
            {s.stopka.autor}{" "}
            <a href="https://claudiotaras.com" target="_blank" rel="noopener">
              claudiotaras.com
            </a>
          </p>
        </div>
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonDoSkryptu(jsonLdSalonow(lista, jezyk)) }} />
    </footer>
  );
}
