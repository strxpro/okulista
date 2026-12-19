import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { sciezka } from "@/i18n/jezyki";
import { slowaPrawne } from "@/i18n/prawne";
import { jezykSerwera, slowaSerwera } from "@/i18n/serwer";
import { scianaSrc } from "@/lib/tynk";
import { pobierzSalony, pobierzUstawieniaPubliczne } from "@/server/publiczne";
import { hrefTelefonu } from "./godziny-opis";

/*
 * Polityka prywatności i regulamin (pełna treść pl/en/it w src/i18n/prawne.ts). Akapity, listy ("- "), spis treści
 * z teleportem do rozdziałów, dane salonów i liczba dni rezerwacji z bazy. Miejsca "do uzupełnienia przez salon"
 * są wyróżnione, żeby właściciel widział, co dopisać przed startem.
 */
const UZUPELNIJ = /(do uzupełnienia przez salon|to be completed by the shop|da completare a cura del negozio)/;

export async function StronaPrawna({ rodzaj }: { rodzaj: "polityka" | "regulamin" }) {
  const [s, jezyk, salony, ust] = await Promise.all([slowaSerwera(slowaPrawne), jezykSerwera(), pobierzSalony(), pobierzUstawieniaPubliczne()]);
  const t = s[rodzaj];
  const sk = salony.find((x) => x.id === "skoczow"),
    wa = salony.find((x) => x.id === "wapienica");
  const salon = (x: typeof sk) => (x ? `${x.nazwa}, ${x.ulica}, ${x.kod} ${x.miasto}` : "");
  const tel = (x: typeof sk) => (x ? <a href={hrefTelefonu(x.telefon)}>{x.telefon}</a> : null);
  const wstaw: Record<string, ReactNode> = {
    salonSkoczow: salon(sk),
    salonWapienica: salon(wa),
    telSkoczow: tel(sk),
    telWapienica: tel(wa),
    dni: String(ust.dniRezerwacji),
    polityka: <Link href={sciezka(jezyk, "/polityka-prywatnosci")}>{s.polityka.tytul}</Link>,
    regulamin: <Link href={sciezka(jezyk, "/regulamin")}>{s.regulamin.tytul}</Link>,
  };
  const linia = (tx: string): ReactNode[] =>
    tx.split(/(\{[a-zA-Z]+\})/).flatMap((cz, i) => {
      const m = cz.match(/^\{([a-zA-Z]+)\}$/);
      if (m && m[1] in wstaw) return [<Fragment key={i}>{wstaw[m[1]]}</Fragment>];
      return cz.split(UZUPELNIJ).map((c, j) =>
        UZUPELNIJ.test(c) ? (
          <mark key={`${i}-${j}`} className="pw-uzupelnij">
            {c}
          </mark>
        ) : (
          <Fragment key={`${i}-${j}`}>{c}</Fragment>
        ),
      );
    });
  const akapity = (tx: string) =>
    tx.split(/\n\n+/).map((blok, i) => {
      const wiersze = blok.split("\n");
      if (wiersze.every((w) => w.startsWith("- ")))
        return (
          <ul key={i}>
            {wiersze.map((w, j) => (
              <li key={j}>{linia(w.slice(2))}</li>
            ))}
          </ul>
        );
      return <p key={i}>{linia(blok)}</p>;
    });
  const sekcje = Object.entries(t.sekcje as Record<string, { t: string; p: string }>);

  return (
    <main id="tresc" className="sek pw-prawne" tabIndex={-1}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="mur p pw-niski" src={scianaSrc(`sciana-${rodzaj === "polityka" ? "c" : "a"}-p`)} alt="" width={888} height={1350} decoding="async" style={{ top: 0 }} />
      <div className="wrap">
        <h1 className="naglowek">{t.tytul}</h1>
        <p className="lead" style={{ marginTop: "clamp(24px, 3vw, 40px)" }}>
          {t.lead}
        </p>
        <p className="cicho" style={{ marginTop: 18, fontSize: "calc(15px * var(--tekst))" }}>
          {s.zmiana}
        </p>
        <div className="pw-prawne-uklad">
          <nav className="pw-spis" aria-label={s.spis}>
            <h2>{s.spis}</h2>
            <ol>
              {sekcje.map(([k, x]) => (
                <li key={k}>
                  <a href={`#${k}`}>{x.t}</a>
                </li>
              ))}
            </ol>
          </nav>
          <div className="pw-tresc">
            {sekcje.map(([k, x]) => (
              <section key={k} id={k} aria-labelledby={`${k}-t`}>
                <h2 id={`${k}-t`}>{x.t}</h2>
                {akapity(x.p)}
              </section>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
