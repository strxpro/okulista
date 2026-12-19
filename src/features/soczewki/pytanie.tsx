"use client";

import { useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { Przelacznik } from "@/components/ui/przelacznik";
import { Przycisk } from "@/components/ui/przycisk";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { moc, telefonPoprawny } from "@/features/wizyta/formaty";
import { LicznikMocy } from "@/features/wizyta/licznik-mocy";
import { Pole, Zgoda } from "@/features/wizyta/pola";
import { nowyKlucz, usePlynnaWysokosc } from "@/features/wizyta/ruch";
import type { SalonMaly } from "@/features/wizyta/typy";
import { useJezyk, useSlowa } from "@/i18n/klient";
import { slowaSoczewek } from "@/i18n/soczewki";
import { slowaWizyty } from "@/i18n/wizyta";
import { api, BladZapytania } from "@/lib/api";
import type { SalonId } from "@/lib/typy-wspolne";
import type { Oczy } from "./katalog";
import { MocOka } from "./moce";
import { Segmenty } from "./segmenty";
import { maMoc, MOCE_PYTANIA } from "./zasady-pytania";

/*
 * "Inne": krótkie pytanie o soczewki, których nie ma na liście. Salon sprawdza, czy może je zamówić i dopasować do oka.
 * Idzie tą samą drogą co inne pytania (POST /api/zapytania, rodzaj "soczewki"): panel i powiadomienie w Telegramie.
 * Moce są nieobowiązkowe i tylko za osobną zgodą; tej samej zgody wymaga moc wpisana w treść.
 */
export type Osoba = { salon: SalonId; imie: string; telefon: string };
const POLA = ["wiadomosc", "imie", "telefon", "zgodaKontakt", "zgodaZdrowie"] as const;
type Bledy = Partial<Record<(typeof POLA)[number], string>>;

export function Pytanie({
  karta,
  salony,
  tekst,
  onTekst,
  osoba,
  onOsoba,
  moceStart,
  onWyslane,
}: {
  karta: RefObject<HTMLDivElement | null>;
  salony: readonly SalonMaly[];
  tekst: string;
  onTekst: (v: string) => void;
  osoba: Osoba;
  onOsoba: (o: Partial<Osoba>) => void;
  /** moce ustawione wcześniej w karcie */
  moceStart: Oczy;
  onWyslane: () => void;
}) {
  const jezyk = useJezyk();
  const S = useSlowa(slowaWizyty);
  const k = useSlowa(slowaSoczewek);
  const s = k.pytanie;
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const zapamietaj = usePlynnaWysokosc(karta, form);
  const [podaje, setPodaje] = useState(false);
  const [oczy, setOczy] = useState<Oczy>(() => [{ sfera: moceStart[0].sfera }, { sfera: moceStart[1].sfera }]);
  const [zgodaKontakt, setZgodaKontakt] = useState(false);
  const [zgodaZdrowie, setZgodaZdrowie] = useState(false);
  const [proba, setProba] = useState(false);
  const [bledySerwera, setBledySerwera] = useState<Bledy>({});
  const [blad, setBlad] = useState("");
  const [wysyla, setWysyla] = useState(false);
  const klucz = useRef("");

  const trzebaZgody = (t: string, p: boolean) => p || maMoc(t);
  const zdrowie = trzebaZgody(tekst, podaje);
  const sprawdz = (): Bledy => ({
    ...(tekst.trim().length < 3 ? { wiadomosc: s.bledy.tresc } : {}),
    ...(osoba.imie.trim().length < 2 ? { imie: S.wizyta.bledy.imie } : {}),
    ...(!osoba.telefon.trim() ? { telefon: k.telefonBrak } : !telefonPoprawny(osoba.telefon) ? { telefon: S.wizyta.bledy.telefonZly } : {}),
    ...(!zgodaKontakt ? { zgodaKontakt: s.bledy.zgodaKontakt } : {}),
    ...(zdrowie && !zgodaZdrowie ? { zgodaZdrowie: s.bledy.zgodaZdrowie } : {}),
  });
  const bledy: Bledy = proba ? { ...bledySerwera, ...sprawdz() } : bledySerwera;
  const czysc = () => setBledySerwera({});
  const zmienOko = (i: 0 | 1) => (f: (o: Oczy[0]) => Oczy[0]) => setOczy((o) => (i ? [o[0], f(o[1])] : [f(o[0]), o[1]]));

  const wyslij = async (e: FormEvent) => {
    e.preventDefault();
    if (wysyla) return;
    setProba(true);
    czysc();
    setBlad("");
    const b = sprawdz();
    const pierwszy = POLA.find((p) => b[p]);
    if (pierwszy) {
      form.current?.querySelector<HTMLElement>(`[name="${pierwszy}"]`)?.focus();
      return;
    }
    setWysyla(true);
    if (!klucz.current) klucz.current = nowyKlucz();
    try {
      await api<{ zapytanie: { id: string } }>("/api/zapytania", {
        dane: {
          rodzaj: "soczewki",
          salon: osoba.salon,
          imie: osoba.imie.trim(),
          telefon: osoba.telefon.trim(),
          wiadomosc: tekst.trim(),
          zgodaKontakt: true,
          zgodaZdrowie: zdrowie && zgodaZdrowie,
          /* moce tylko za wyraźną zgodą */
          moce: podaje && zgodaZdrowie ? { prawe: oczy[0].sfera, lewe: oczy[1].sfera } : undefined,
          jezyk,
          klucz: klucz.current,
        },
      });
      klucz.current = "";
      onWyslane();
    } catch (err) {
      if (err instanceof BladZapytania) {
        const pl = err.pola ?? {};
        const nb: Bledy = {
          ...(pl.wiadomosc ? { wiadomosc: s.bledy.tresc } : {}),
          ...(pl.imie ? { imie: S.wizyta.bledy.imie } : {}),
          ...(pl.telefon || pl.kontakt ? { telefon: S.wizyta.bledy.telefonZly } : {}),
          ...(pl.zgodaKontakt ? { zgodaKontakt: s.bledy.zgodaKontakt } : {}),
          ...(pl.zgodaZdrowie ? { zgodaZdrowie: s.bledy.zgodaZdrowie } : {}),
        };
        setBledySerwera(nb);
        setBlad(Object.keys(nb).length ? "" : err.status === 0 ? S.ogolne.siec : err.status === 429 ? S.ogolne.zaDuzo : jezyk === "pl" ? err.blad : S.ogolne.blad);
      } else setBlad(S.ogolne.blad);
    } finally {
      setWysyla(false);
    }
  };

  return (
    <form ref={form} className="so-pytanie" onSubmit={wyslij} noValidate aria-label={s.tytul}>
      <div className="so-nazwa">
        <h3>{s.tytul}</h3>
        <p className="maly cicho">{s.opis}</p>
      </div>
      <Pole
        id={`${id}-t`}
        nazwa="wiadomosc"
        etykieta={s.tresc}
        podpowiedz={s.trescPole}
        wartosc={tekst}
        onZmiana={(v) => {
          if (trzebaZgody(v, podaje) !== zdrowie) zapamietaj();
          onTekst(v);
          czysc();
        }}
        blad={bledy.wiadomosc}
        wielolinijkowe
        wymagane
        maks={1200}
      />
      <div className="so-para">
        <Segmenty etykieta={s.salon} opcje={salony.map((y) => ({ wartosc: y.id, etykieta: y.miasto }))} wartosc={osoba.salon} onZmiana={(salon) => onOsoba({ salon })} />
        <Przelacznik
          wlaczony={podaje}
          onZmiana={(v) => {
            zapamietaj();
            setPodaje(v);
            czysc();
          }}
        >
          {s.moce}
        </Przelacznik>
      </div>
      {podaje && (
        <div className="wz-moc so-wejdz">
          {([0, 1] as const).map((i) => (
            <MocOka
              key={i}
              nazwa={i ? S.soczewki.lewe : S.soczewki.prawe}
              lista={MOCE_PYTANIA}
              oko={oczy[i]}
              onZmiana={zmienOko(i)}
              licznik={<LicznikMocy wartosc={oczy[i].sfera} jezyk={jezyk} />}
              moc={(v) => moc(v, jezyk)}
              mniej={S.soczewki.mniej}
              wiecej={S.soczewki.wiecej}
            />
          ))}
        </div>
      )}
      <div className="wz-dwa">
        <Pole
          id={`${id}-i`}
          nazwa="imie"
          etykieta={S.wizyta.imie}
          wartosc={osoba.imie}
          onZmiana={(imie) => {
            onOsoba({ imie });
            czysc();
          }}
          blad={bledy.imie}
          autoComplete="name"
          wymagane
          maks={120}
        />
        <Pole
          id={`${id}-n`}
          nazwa="telefon"
          etykieta={S.wizyta.telefon}
          wartosc={osoba.telefon}
          onZmiana={(telefon) => {
            onOsoba({ telefon });
            czysc();
          }}
          blad={bledy.telefon}
          typ="tel"
          inputMode="tel"
          autoComplete="tel"
          wymagane
          maks={30}
        />
      </div>
      <Zgoda
        id={`${id}-zk`}
        nazwa="zgodaKontakt"
        zaznaczona={zgodaKontakt}
        onZmiana={(v) => {
          setZgodaKontakt(v);
          czysc();
        }}
        blad={bledy.zgodaKontakt}
      >
        {s.zgodaKontakt}
      </Zgoda>
      {zdrowie && (
        <Zgoda
          id={`${id}-zz`}
          nazwa="zgodaZdrowie"
          className="so-wejdz"
          zaznaczona={zgodaZdrowie}
          onZmiana={(v) => {
            setZgodaZdrowie(v);
            czysc();
          }}
          blad={bledy.zgodaZdrowie}
        >
          {s.zgodaZdrowie}
        </Zgoda>
      )}
      <p className="komunikat-bledu wz-blad-ogolny" role="alert">
        {blad}
      </p>
      <Przycisk type="submit" wariant="ciemny" className="wz-akcja" aria-disabled={wysyla || undefined}>
        <ZmienTekst tekst={wysyla ? s.wysyla : s.wyslij} />
      </Przycisk>
    </form>
  );
}
