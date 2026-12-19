"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import type { Oprawka } from "@/server/typy";
import { slowaOprawek } from "@/i18n/oprawki";
import { LOCALE, sciezka, type Jezyk } from "@/i18n/jezyki";
import { t, tekst, zl } from "@/i18n/slownik";
import { Przycisk } from "@/components/ui/przycisk";
import { Zakladki } from "@/components/ui/zakladki";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { Ikona } from "@/components/ui/ikony";
import { api, BladZapytania } from "@/lib/api";
import { szyna } from "@/lib/szyna";
import { dataPl } from "@/lib/czas";
import type { SalonKrotki } from "./opis";
import { stanKlasa } from "./opis";

/*
 * Rezerwacja z odbiorem w salonie (bez płatności online). Formularz w panelu opisu, w miejscu opisu.
 * Zgoda na kontakt nigdy nie jest zaznaczona z góry. Ceny liczy serwer (POST /api/zamowienia).
 * Po rezerwacji: dane:zmiana (stan w salonie spada, panel widzi rezerwację), potwierdzenie z numerem i terminem.
 */
type Odpowiedz = {
  zamowienie: { id: string; numer: string; wazneDo: string; salon: SalonKrotki["id"]; razem: number };
};
type Gotowe = Odpowiedz["zamowienie"] & { sprowadzamy: boolean };
/** jak w formularzach wizyty: 9 cyfr (Polska) albo 10 do 15 z + */
const telefonPoprawny = (t: string) => /^[+\d\s().-]+$/.test(t.trim()) && t.replace(/\D/g, "").length >= 9 && t.replace(/\D/g, "").length <= 15;
const nowyKlucz = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

export function Rezerwacja({
  o,
  kolor,
  salony,
  dniRezerwacji,
  jezyk,
  onWroc,
}: {
  o: Oprawka;
  kolor: string;
  salony: SalonKrotki[];
  dniRezerwacji: number;
  jezyk: Jezyk;
  onWroc(): void;
}) {
  const s = t(slowaOprawek, jezyk);
  const r = s.rez;
  const id = useId();
  const domyslny = salony.find((x) => o.stan[x.id] > 0)?.id ?? salony[0]?.id ?? "skoczow";
  const [salon, setSalon] = useState<SalonKrotki["id"]>(domyslny);
  const [imie, setImie] = useState("");
  const [telefon, setTelefon] = useState("");
  const [email, setEmail] = useState("");
  const [zgoda, setZgoda] = useState(false);
  const [bledy, setBledy] = useState<Record<string, string>>({});
  const [blad, setBlad] = useState("");
  const [wysyla, setWysyla] = useState(false);
  const [gotowe, setGotowe] = useState<Gotowe | null>(null);
  const klucz = useRef("");
  const forma = useRef<HTMLFormElement>(null);
  const k = o.kolory.find((x) => x.slug === kolor) ?? o.kolory[0];
  const naStanie = o.stan[salon];

  const sprawdzLokalnie = () => {
    const b: Record<string, string> = {};
    if (imie.trim().length < 2) b.imie = r.bladImienia;
    if (!telefonPoprawny(telefon)) b.telefon = r.bladTelefonu;
    if (!zgoda) b.zgodaKontakt = r.bladZgody;
    return b;
  };

  const wyslij = async (e: FormEvent) => {
    e.preventDefault();
    if (wysyla) return;
    const b = sprawdzLokalnie();
    setBledy(b);
    setBlad("");
    if (Object.keys(b).length) {
      const pierwszy = forma.current?.querySelector<HTMLElement>(`[name="${Object.keys(b)[0]}"]`);
      pierwszy?.focus();
      return;
    }
    setWysyla(true);
    if (!klucz.current) klucz.current = nowyKlucz();
    try {
      const w = await api<Odpowiedz>("/api/zamowienia", {
        dane: {
          salon,
          pozycje: [{ rodzaj: "oprawka", produktId: o.id, kolor: k?.slug, ilosc: 1 }],
          imie: imie.trim(),
          telefon: telefon.trim(),
          email: email.trim() || undefined,
          zgodaKontakt: true,
          jezyk,
          klucz: klucz.current,
        },
      });
      setGotowe({ ...w.zamowienie, sprowadzamy: o.stan[w.zamowienie.salon] < 1 });
      klucz.current = "";
      szyna.emit("dane:zmiana", { kolekcja: "zamowienia" });
    } catch (err) {
      if (err instanceof BladZapytania) {
        const pola = err.pola ?? {};
        const lok: Record<string, string> = {};
        if (pola.imie) lok.imie = r.bladImienia;
        if (pola.telefon) lok.telefon = r.bladTelefonu;
        if (pola.zgodaKontakt) lok.zgodaKontakt = r.bladZgody;
        if (pola.email) lok.email = r.bladEmaila;
        setBledy(lok);
        /* komunikaty serwera i lib/api są po polsku: po angielsku i włosku własne słowa wg statusu */
        const ogolny = jezyk === "pl" ? err.blad : err.status === 0 ? r.bladSieci : err.status === 429 ? r.zaDuzoProb : r.bladWysylki;
        setBlad(Object.keys(lok).length ? "" : ogolny);
      } else setBlad(r.bladWysylki);
    } finally {
      setWysyla(false);
    }
  };

  if (gotowe) {
    const sl = salony.find((x) => x.id === gotowe.salon);
    const data = dataPl(gotowe.wazneDo).toLocaleDateString(LOCALE[jezyk], { weekday: "long", day: "numeric", month: "long" });
    return (
      <div className="op-rez op-rez-ok" role="status">
        <p className="op-rez-znak">
          <Ikona nazwa="ok" className="ikona" />
          {r.gotowe}
        </p>
        <h3 className="op-rez-tytul">{o.nazwa}</h3>
        <dl className="op-rez-dane">
          <div>
            <dt>{r.numer}</dt>
            <dd className="tab op-rez-numer">{gotowe.numer}</dd>
          </div>
          <div>
            <dt>{r.czekamyDo}</dt>
            <dd>{data}</dd>
          </div>
          {sl && (
            <div>
              <dt>{r.gdzie}</dt>
              <dd>
                {sl.nazwa}, <span className="razem">{sl.ulica}</span>, <span className="razem">{sl.miasto}</span>
              </dd>
            </div>
          )}
        </dl>
        <p className="op-tekst cicho">{gotowe.sprowadzamy ? r.zadzwonimy : r.odlozone}</p>
        <div className="op-rez-akcje">
          <Przycisk rozmiar="maly" wariant="jasny" onClick={onWroc} ikonaPrzed={<Ikona nazwa="wstecz" className="ikona" />}>
            {r.wroc}
          </Przycisk>
        </div>
      </div>
    );
  }

  return (
    <form ref={forma} className="op-rez" onSubmit={wyslij} noValidate aria-labelledby={`${id}-t`}>
      <button type="button" className="op-rez-wroc" onClick={onWroc}>
        <Ikona nazwa="wstecz" className="ikona" />
        {r.wroc}
      </button>
      <h3 className="op-rez-tytul" id={`${id}-t`}>
        {r.tytul}
      </h3>
      <p className="op-tekst cicho">{r.opis(dniRezerwacji)}</p>
      <div className="op-rez-produkt">
        <i style={{ background: k?.hex }} aria-hidden="true" />
        <span>
          <b>{o.nazwa}</b>
          <span className="cicho">{k ? tekst(k.nazwa, jezyk) : ""}</span>
        </span>
        <b className="op-rez-cena">{zl(o.cena)}</b>
      </div>
      <div className="op-rez-pole">
        <span className="etykieta" id={`${id}-s`}>
          {r.salon}
        </span>
        <Zakladki
          etykieta={r.salon}
          rozciagnij
          className="op-rez-salony"
          opcje={salony.map((x) => ({ wartosc: x.id, etykieta: x.miasto }))}
          wartosc={salon}
          onZmiana={setSalon}
        />
        <p className="op-rez-stan">
          <ZmienTekst className={`op-st${stanKlasa(naStanie)}`} tekst={s.sztuk(naStanie)} stan={naStanie === 1 ? "nie" : undefined} />
        </p>
      </div>
      <Pole id={`${id}-i`} nazwa="imie" etykieta={r.imie} blad={bledy.imie} autoComplete="name" wartosc={imie} onZmiana={setImie} />
      <Pole id={`${id}-t2`} nazwa="telefon" etykieta={r.telefon} blad={bledy.telefon} autoComplete="tel" typ="tel" wartosc={telefon} onZmiana={setTelefon} />
      <Pole
        id={`${id}-e`}
        nazwa="email"
        etykieta={r.email}
        dopisek={r.nieobowiazkowo}
        blad={bledy.email}
        autoComplete="email"
        typ="email"
        wartosc={email}
        onZmiana={setEmail}
      />
      <div className="op-rez-zgoda">
        <label>
          <input
            type="checkbox"
            name="zgodaKontakt"
            checked={zgoda}
            onChange={(e) => setZgoda(e.target.checked)}
            aria-invalid={bledy.zgodaKontakt ? true : undefined}
            aria-describedby={bledy.zgodaKontakt ? `${id}-zb` : undefined}
          />
          <span>{r.zgoda}</span>
        </label>
        <a href={sciezka(jezyk, "/polityka-prywatnosci")} target="_blank" rel="noopener">
          {r.polityka}
        </a>
        {bledy.zgodaKontakt && (
          <p className="komunikat-bledu" id={`${id}-zb`}>
            {bledy.zgodaKontakt}
          </p>
        )}
      </div>
      {blad && (
        <p className="komunikat-bledu" role="alert">
          {blad}
        </p>
      )}
      <Przycisk type="submit" wariant="ciemny" className="op-rez-wyslij" aria-busy={wysyla} disabled={wysyla}>
        {wysyla ? r.wysylam : `${naStanie > 0 ? r.wyslij : s.zarezerwujSprowadz}, ${zl(o.cena)}`}
      </Przycisk>
    </form>
  );
}

function Pole({
  id,
  nazwa,
  etykieta,
  dopisek,
  blad,
  autoComplete,
  typ = "text",
  wartosc,
  onZmiana,
}: {
  id: string;
  nazwa: string;
  etykieta: string;
  dopisek?: string;
  blad?: string;
  autoComplete: string;
  typ?: string;
  wartosc: string;
  onZmiana(v: string): void;
}) {
  return (
    <div className="op-rez-pole">
      <label className="etykieta" htmlFor={id}>
        {etykieta}
        {dopisek && <span className="cicho"> ({dopisek})</span>}
      </label>
      <input
        id={id}
        name={nazwa}
        className="pole"
        type={typ}
        autoComplete={autoComplete}
        value={wartosc}
        onChange={(e) => onZmiana(e.target.value)}
        aria-invalid={blad ? true : undefined}
        aria-describedby={blad ? `${id}-b` : undefined}
        inputMode={typ === "tel" ? "tel" : undefined}
      />
      {blad && (
        <p className="komunikat-bledu" id={`${id}-b`}>
          {blad}
        </p>
      )}
    </div>
  );
}
