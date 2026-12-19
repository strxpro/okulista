import { Ikona } from "@/components/ui/ikony";
import { slowaSerwera } from "@/i18n/serwer";
import { slowaKina } from "@/i18n/kino";
import { pobierzManifestGalerii, pobierzOprawki } from "@/server/publiczne";
import { kadry } from "@/lib/galeria";
import { Hero } from "./hero";
import { ScenaLiter } from "./litery";
import { WszystkieNowosci } from "./wszystkie";
import { MurNowosci, type KafelNowosci } from "./mur";
import { ILE, UJECIA } from "./mur-uklad";
import "./kino.css";

/*
 * Sekcje funkcji kino: preloader "Wejście" z hero, Nowości (mur zdjęć nowych oprawek), Litery (tablica z klatek Blendera).
 * Kontrakt: id sekcji i atrybut data-sekcja (menu, zmiana języka, teleport); data-pelny = sekcja na cały ekran.
 */
export async function Wejscie() {
  /* nazwy i ceny w podpisie karuzeli z bazy: zmiana w panelu od razu widoczna */
  const oprawki = (await pobierzOprawki()).map((o) => ({ id: o.id, nazwa: o.nazwa, cena: o.cena }));
  return <Hero oprawki={oprawki} />;
}

/** Nowości z danych (panel ustawia flagę "nowość"). Bez nowości sekcji nie ma, jak w rozpisce. */
export async function Nowosci() {
  const [s, oprawki, manifest] = await Promise.all([slowaSerwera(slowaKina), pobierzOprawki(), pobierzManifestGalerii()]);
  const nowe = oprawki.filter((o) => o.nowosc).sort((a, b) => b.dodano.localeCompare(a.dodano));
  /* każda oprawka po kolei w innym ujęciu i kolorze; na jedną przypadają najwyżej cztery kafle */
  const kafle: KafelNowosci[] = UJECIA.flatMap((_, r) =>
    nowe.map((o, j) => {
      const ujecie = UJECIA[(r + j) % UJECIA.length],
        kolor = o.kolory[r % o.kolory.length],
        k = kadry(manifest, o, kolor.slug);
      return { id: o.id, nazwa: o.nazwa, cena: o.cena, ujecie, kolor, src: (k.find((x) => x.kat === ujecie) ?? k[0]).src };
    }),
  ).slice(0, ILE[5]);
  if (!nowe.length) return null;
  return (
    <section id="nowosci" data-sekcja className="kn-nowosci" aria-labelledby="kn-nowosci-t">
      <div className="wrap kn-glowa-n">
        <div>
          <h2 id="kn-nowosci-t" className="naglowek">
            {s.nowosci.tytul}
          </h2>
          <p className="lead">{s.nowosci.lead}</p>
        </div>
        <WszystkieNowosci etykieta={s.hero.teleOprawki} ikona={<Ikona nazwa="strzalka" />}>
          {s.nowosci.wszystkie}
        </WszystkieNowosci>
      </div>
      <MurNowosci kafle={kafle} />
    </section>
  );
}

export async function Litery() {
  const s = await slowaSerwera(slowaKina);
  return (
    <section id="litery" data-sekcja data-pelny className="kn-litery" aria-labelledby="kn-litery-t">
      <h2 id="kn-litery-t" className="vh">
        {s.litery.tytul}
      </h2>
      <ScenaLiter />
    </section>
  );
}
