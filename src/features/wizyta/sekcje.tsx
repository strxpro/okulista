import { slowaSerwera } from "@/i18n/serwer";
import { slowaWizyty } from "@/i18n/wizyta";
import { dodajDni, dzisiaj } from "@/lib/czas";
import { scianaSrc } from "@/lib/tynk";
import type { Oprawka, Salon } from "@/server/typy";
import { pobierzCennikSoczewek } from "@/features/soczewki/serwer";
import { pobierzOprawki, pobierzSalony, pobierzUstawieniaPubliczne, pobierzWolne } from "@/server/publiczne";
import { KontaktFormularz } from "./kontakt";
import { Rezerwacja } from "./rezerwacja";
import { SalonyKarty } from "./salony";
import { SoczewkiZamowienie, UmowDobor } from "./soczewki";
import { kalendarzStartowy } from "./serwer/dostepnosc";
import type { OprawkaMala, SalonMaly } from "./typy";
import "./wizyta.css";

/*
 * Sekcje funkcji wizyta na stronie głównej: Umów wizytę, Soczewki, Salony, Zapytaj (kontakt).
 * Dane czyta serwer przy każdym wejściu (bez danych osobowych): wolne terminy w zwartym zapisie, salony, katalog oprawek
 * w wersji skróconej, soczewki z magazynu. Po zmianie w panelu albo Telegramie <OdswiezPoZmianie/> odświeża propsy.
 * Kontrakt: id sekcji + data-sekcja; szyna wizyta:pokaz, kontakt:dodaj; rejestr.wizyta, rejestr.kontakt.
 */

const salonMaly = (s: Salon): SalonMaly => ({
  id: s.id,
  nazwa: s.nazwa,
  miasto: s.miasto,
  miastoMiejscownik: s.miastoMiejscownik,
  telefon: s.telefon,
  ulica: s.ulica,
  kod: s.kod,
});

const oprawkaMala = (o: Oprawka): OprawkaMala => ({
  id: o.id,
  nazwa: o.nazwa,
  linia: o.linia,
  cena: o.cena,
  stan: o.stan,
  slowa: o.slowa,
  kolory: o.kolory.map((k) => ({ slug: k.slug, nazwa: k.nazwa })),
  ...(o.foto ? { foto: o.foto } : {}),
});

/** tynk przy brzegu sekcji (dekoracja, maska w CSS .mur) */
function Mur({ plik, strona, gora }: { plik: string; strona: "l" | "p"; gora: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={scianaSrc(plik)} alt="" aria-hidden="true" className={`mur ${strona}`} width={888} height={1350} loading="lazy" decoding="async" style={{ top: gora }} />
  );
}

export async function Wizyta() {
  const [s, salony, oprawki, kalendarz] = await Promise.all([slowaSerwera(slowaWizyty), pobierzSalony(), pobierzOprawki(), kalendarzStartowy()]);
  return (
    <section id="wizyta" data-sekcja className="sek wz-sek">
      <Mur plik="sciana-a-p" strona="p" gora="0" />
      <div className="wrap para wz-para">
        <div>
          <h2 className="podnaglowek wz-h">{s.wizyta.tytul}</h2>
          <p className="lead cicho">{s.wizyta.lead}</p>
          <p className="maly cicho wz-uwaga">{s.wizyta.uwaga}</p>
        </div>
        <Rezerwacja kalendarz={kalendarz} salony={salony.map(salonMaly)} oprawki={oprawki.filter((o) => o.aktywna).map(oprawkaMala)} />
      </div>
    </section>
  );
}

export async function Soczewki() {
  const [s, salony, cennik] = await Promise.all([slowaSerwera(slowaWizyty), pobierzSalony(), pobierzCennikSoczewek()]);
  return (
    <section id="soczewki" data-sekcja className="sek wz-sek">
      <Mur plik="sciana-c-l" strona="l" gora="-6%" />
      <div className="wrap">
        <div className="para so-glowa">
          <h2 className="podnaglowek wz-h">{s.soczewki.tytul}</h2>
          <div>
            <p className="lead cicho">{s.soczewki.lead}</p>
            <p className="maly cicho wz-uwaga">
              {s.soczewki.pierwszyRaz} <UmowDobor />
            </p>
          </div>
        </div>
        <SoczewkiZamowienie cennik={cennik} salony={salony.map(salonMaly)} dzis={dzisiaj()} />
      </div>
    </section>
  );
}

export async function Salony() {
  const [s, salony, wolne, ust] = await Promise.all([slowaSerwera(slowaWizyty), pobierzSalony(), pobierzWolne(), pobierzUstawieniaPubliczne()]);
  const dzis = dzisiaj();
  const do60 = dodajDni(dzis, 60);
  return (
    <section id="salony" data-sekcja className="sek wz-sek">
      <Mur plik="sciana-b-p" strona="p" gora="4%" />
      <div className="wrap">
        <div className="para">
          <h2 className="podnaglowek wz-h">{s.salony.tytul}</h2>
          <p className="lead cicho">{s.salony.lead}</p>
        </div>
        <SalonyKarty salony={salony} wolne={wolne.filter((w) => w.data >= dzis && w.data <= do60)} sobotaSkoczow={ust.sobotaSkoczow} />
      </div>
    </section>
  );
}

export async function Kontakt() {
  const [s, salony, oprawki] = await Promise.all([slowaSerwera(slowaWizyty), pobierzSalony(), pobierzOprawki()]);
  return (
    <section id="kontakt" data-sekcja className="sek wz-sek">
      <Mur plik="sciana-a-l-2" strona="l" gora="8%" />
      <div className="wrap para">
        <KontaktFormularz salony={salony.map(salonMaly)} oprawki={oprawki.filter((o) => o.aktywna).map(oprawkaMala)}>
          <h2 className="podnaglowek wz-h">{s.kontakt.tytul}</h2>
          <p className="lead cicho">{s.kontakt.lead}</p>
        </KontaktFormularz>
      </div>
    </section>
  );
}
