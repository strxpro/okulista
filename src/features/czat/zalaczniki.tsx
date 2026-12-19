"use client";

import Image from "next/image";
import { createContext, use, useId, useMemo, useState, type FormEvent } from "react";
import { api, BladZapytania } from "@/lib/api";
import { szyna, rejestr } from "@/lib/szyna";
import { zdjecieKafla } from "@/lib/galeria";
import { otwarteTeraz, nastepneOtwarcie } from "@/lib/godziny";
import { dzisiaj, dodajDni } from "@/lib/czas";
import { NAZWY_USLUG, type SalonId, type UslugaId } from "@/lib/typy-wspolne";
import { LOCALE, type Jezyk } from "@/i18n/jezyki";
import { tekst, zl, type Ksztalt } from "@/i18n/slownik";
import { slowaCzatu } from "@/i18n/czat";
import { Ikona } from "@/components/ui/ikony";
import { Zakladki } from "@/components/ui/zakladki";
import { stanRazem, type KatalogCzatu, type OprawkaCzatu } from "./katalog";

/*
 * Załączniki w rozmowie: karty oprawek, wolne godziny do kliknięcia, formularz wizyty, rezerwacja oprawek z odbiorem,
 * godziny salonów. Imię i telefon z formularzy idą prosto do API salonu: asystent AI ich nie widzi.
 */
export type ZalWizyta = { rodzaj: "wizyta"; salon: SalonId; usluga: UslugaId; data: string; godzina: string; oprawka?: string };
export type Zalacznik =
  | { rodzaj: "karty"; ids: string[] }
  | { rodzaj: "terminy"; salon: SalonId; usluga: UslugaId; oprawka?: string; dni: { data: string; wolne: string[] }[] }
  | ZalWizyta
  | { rodzaj: "rezerwacja"; oprawkaId: string; kolor?: string; salon?: SalonId }
  | { rodzaj: "godziny" };

export type SlowaCzatu = Ksztalt<(typeof slowaCzatu)["pl"]>;

export type KontekstZalacznikow = {
  katalog: KatalogCzatu | null;
  jezyk: Jezyk;
  s: SlowaCzatu;
  wyslij(t: string): void;
  /** klik w wolną godzinę: formularz od razu, bez pytania modelu */
  wybierzTermin(tekst: string, z: ZalWizyta): void;
  zobacz(id: string, kolor?: string): void;
  zapytaj(id: string, kolor?: string): void;
  /** notatka do kontekstu rozmowy (bez danych osobowych), np. "zarezerwowano wizytę ..." */
  notatka(t: string): void;
  akcja(t: string): void;
};
export const KontekstZal = createContext<KontekstZalacznikow | null>(null);
function useZal(): KontekstZalacznikow {
  const k = use(KontekstZal);
  if (!k) throw new Error("Brak KontekstZal");
  return k;
}

/* ---------- daty i nazwy ---------- */
export function dzienEtykieta(data: string, jezyk: Jezyk): string {
  return new Intl.DateTimeFormat(LOCALE[jezyk], { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${data}T12:00:00Z`));
}
export function nazwaSalonu(k: KatalogCzatu | null, id: SalonId): string {
  return k?.salony.find((s) => s.id === id)?.miasto ?? (id === "skoczow" ? "Skoczów" : "Bielsko-Biała");
}
const g = (s: string) => s.replace(/^0(\d)/, "$1");

/* ---------- karty oprawek ---------- */
function Karta({ o }: { o: OprawkaCzatu }) {
  const { s, jezyk, zobacz, zapytaj } = useZal();
  const [dodane, setDodane] = useState(false);
  const n = stanRazem(o);
  const stan = n > 1 ? ["tak", s.karta.stanTak] : n === 1 ? ["ost", s.karta.stanOst] : ["nie", s.karta.stanNie];
  return (
    <article className="cz-karta" role="listitem">
      <button type="button" className="cz-foto" onClick={() => zobacz(o.id)} aria-label={s.karta.zobaczOprawki(o.nazwa, o.cena)}>
        <Image src={zdjecieKafla(o)} alt="" fill sizes="(max-width: 560px) 45vw, 200px" draggable={false} />
      </button>
      <div className="cz-opis">
        <b>{o.nazwa}</b>
        <span>{zl(o.cena)}</span>
      </div>
      <div className="cz-kolory">
        {o.kolory.map((k) => (
          <i key={k.slug} style={{ background: k.hex }} title={tekst(k.nazwa, jezyk)} />
        ))}
        <small>{o.kolory.map((k) => tekst(k.nazwa, jezyk)).join(", ")}</small>
      </div>
      <p className={`cz-stan ${stan[0]}`}>{stan[1]}</p>
      <div className="cz-akcje">
        <button type="button" className="cz-a cz-a-ciemny" onClick={() => zobacz(o.id)}>
          {s.karta.zobacz}
        </button>
        <button
          type="button"
          className="cz-a"
          disabled={dodane}
          aria-label={dodane ? s.karta.dodane : s.karta.zapytajO(o.nazwa)}
          onClick={() => {
            setDodane(true);
            zapytaj(o.id);
          }}
        >
          {dodane ? (
            <Ikona nazwa="ok" />
          ) : (
            <Ikona nazwa="plus" />
          )}
          {dodane ? s.karta.dodane : s.karta.zapytaj}
        </button>
      </div>
    </article>
  );
}

function Karty({ ids }: { ids: string[] }) {
  const { katalog, s } = useZal();
  const lista = ids.map((id) => katalog?.oprawki.find((o) => o.id === id)).filter((o): o is OprawkaCzatu => !!o);
  return (
    <div className={`cz-karty${lista.length === 1 ? " jedna" : ""}`} role="list" aria-label={s.karta.lista}>
      {lista.map((o, i) => (
        <div key={o.id} className="cz-wejscie" style={{ "--opoz": `${60 + i * 70}ms` }}>
          <Karta o={o} />
        </div>
      ))}
    </div>
  );
}

/* ---------- wolne godziny ---------- */
function Terminy({ z }: { z: Extract<Zalacznik, { rodzaj: "terminy" }> }) {
  const { s, jezyk, katalog, wybierzTermin } = useZal();
  const { salon, dni, usluga, oprawka } = z;
  const nazwa = nazwaSalonu(katalog, salon);
  return (
    <div className="cz-terminy" role="group" aria-label={s.terminy.etykieta(nazwa)}>
      {dni.map((d) => {
        const et = dzienEtykieta(d.data, jezyk);
        return (
          <div className="cz-dzien" key={d.data}>
            <b>{et}</b>
            <div className="cz-godz">
              {d.wolne.length ? (
                d.wolne.slice(0, 10).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => wybierzTermin(s.terminy.wybierz(et, h, nazwa), { rodzaj: "wizyta", salon, usluga, data: d.data, godzina: h, ...(oprawka ? { oprawka } : {}) })}
                  >
                    {h}
                  </button>
                ))
              ) : (
                <span className="cicho">{s.terminy.brak}</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- formularze: wizyta i rezerwacja oprawek ---------- */
/* jak w formularzach wizyty: 9 cyfr (Polska) albo 10 do 15 z + */
const telefonPoprawny = (t: string) => /^[+\d\s().-]+$/.test(t.trim()) && t.replace(/\D/g, "").length >= 9 && t.replace(/\D/g, "").length <= 15;

function Pola({
  imie,
  telefon,
  zgoda,
  setImie,
  setTelefon,
  setZgoda,
  bledy,
  zgodaTekst,
}: {
  imie: string;
  telefon: string;
  zgoda: boolean;
  setImie(v: string): void;
  setTelefon(v: string): void;
  setZgoda(v: boolean): void;
  bledy: Record<string, string>;
  zgodaTekst: string;
}) {
  const { s } = useZal();
  const id = useId();
  return (
    <>
      <label className="cz-pole">
        <span>{s.wizyta.imie}</span>
        <input
          name="imie"
          value={imie}
          onChange={(e) => setImie(e.target.value)}
          autoComplete="name"
          maxLength={120}
          required
          aria-invalid={!!bledy.imie}
          aria-describedby={bledy.imie ? `${id}-i` : undefined}
        />
        {bledy.imie && (
          <small id={`${id}-i`} className="komunikat-bledu">
            {bledy.imie}
          </small>
        )}
      </label>
      <label className="cz-pole">
        <span>{s.wizyta.telefon}</span>
        <input
          name="telefon"
          value={telefon}
          onChange={(e) => setTelefon(e.target.value)}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={30}
          required
          aria-invalid={!!bledy.telefon}
          aria-describedby={bledy.telefon ? `${id}-t` : undefined}
        />
        {bledy.telefon && (
          <small id={`${id}-t`} className="komunikat-bledu">
            {bledy.telefon}
          </small>
        )}
      </label>
      <label className="cz-zgoda">
        <input
          type="checkbox"
          name="zgoda"
          checked={zgoda}
          onChange={(e) => setZgoda(e.target.checked)}
          aria-invalid={!!bledy.zgoda}
          aria-describedby={bledy.zgoda ? `${id}-z` : undefined}
        />
        <span>{zgodaTekst}</span>
      </label>
      {bledy.zgoda && (
        <small id={`${id}-z`} className="komunikat-bledu">
          {bledy.zgoda}
        </small>
      )}
      <p className="cz-prywatnie">
        <Ikona nazwa="klodka" />
        {s.wizyta.prywatnie}
      </p>
    </>
  );
}

function useFormularz() {
  const [imie, setImie] = useState("");
  const [telefon, setTelefon] = useState("");
  const [zgoda, setZgoda] = useState(false);
  const [bledy, setBledy] = useState<Record<string, string>>({});
  const [blad, setBlad] = useState("");
  const [wysyla, setWysyla] = useState(false);
  /* klucz idempotencji: drugi klik albo ponowienie po zerwanym połączeniu nie tworzy drugiej rezerwacji */
  const [klucz] = useState(() => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `cz-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`));
  return { imie, setImie, telefon, setTelefon, zgoda, setZgoda, bledy, setBledy, blad, setBlad, wysyla, setWysyla, klucz };
}

/* błędy pól: zdanie, co poprawić (a nie sama etykieta pola) */
function sprawdzPola(f: { imie: string; telefon: string; zgoda: boolean }, s: SlowaCzatu): Record<string, string> {
  const b: Record<string, string> = {};
  if (f.imie.trim().length < 2) b.imie = s.wizyta.bladImie;
  if (!telefonPoprawny(f.telefon)) b.telefon = s.wizyta.bladTelefon;
  if (!f.zgoda) b.zgoda = s.wizyta.brakZgody;
  return b;
}

/* po nieudanym wysłaniu fokus na pierwsze pole z błędem (klawiatura i czytnik ekranu od razu wiedzą, co poprawić) */
function fokusNaBlad(form: Element, b: Record<string, string>) {
  const pierwsze = ["imie", "telefon", "zgoda"].find((k) => b[k]);
  if (pierwsze) form.querySelector<HTMLInputElement>(`[name="${pierwsze}"]`)?.focus({ preventScroll: false });
}

function FormularzWizyty({ z }: { z: Extract<Zalacznik, { rodzaj: "wizyta" }> }) {
  const { s, jezyk, katalog, notatka, akcja } = useZal();
  const f = useFormularz();
  const [gotowe, setGotowe] = useState(false);
  const [niedostepne, setNiedostepne] = useState(false);
  const salon = nazwaSalonu(katalog, z.salon);
  const usluga = tekst(NAZWY_USLUG[z.usluga], jezyk);
  const dzien = dzienEtykieta(z.data, jezyk);

  const wyslij = async (e: FormEvent) => {
    e.preventDefault();
    if (f.wysyla) return;
    const b = sprawdzPola(f, s);
    f.setBledy(b);
    f.setBlad("");
    if (Object.keys(b).length) return fokusNaBlad(e.currentTarget, b);
    f.setWysyla(true);
    try {
      await api("/api/wizyty", {
        metoda: "POST",
        dane: {
          salon: z.salon,
          data: z.data,
          godzina: z.godzina,
          usluga: z.usluga,
          imie: f.imie.trim(),
          telefon: f.telefon.trim(),
          ...(z.oprawka ? { oprawkaId: z.oprawka } : {}),
          zgodaKontakt: true,
          jezyk,
          zrodlo: "czat",
          klucz: f.klucz,
        },
      });
      setGotowe(true);
      szyna.emit("dane:zmiana", { kolekcja: "wizyty" });
      notatka(`Klient zarezerwował wizytę: ${z.data} ${z.godzina}, ${salon}, ${NAZWY_USLUG[z.usluga].pl}.`);
      akcja(`${s.wizyta.sukces}: ${dzien}, ${z.godzina}`);
    } catch (err) {
      if (err instanceof BladZapytania) {
        if (err.status === 404 || err.status === 405) setNiedostepne(true);
        else {
          f.setBlad(err.blad);
          if (err.pola) f.setBledy(err.pola);
        }
      } else f.setBlad(s.bledy.siec);
    } finally {
      f.setWysyla(false);
    }
  };

  if (gotowe)
    return (
      <div className="cz-potw" role="status">
        <p className="cz-stan tak">{s.wizyta.sukces}</p>
        <b className="tab">{z.godzina}</b>
        <p>{s.wizyta.potwierdzenie(dzien, salon, usluga)}</p>
      </div>
    );
  if (niedostepne)
    return (
      <div className="cz-form">
        <p>{s.wizyta.niedostepne}</p>
        <button type="button" className="cz-a cz-a-ciemny" onClick={() => rejestr.wizyta?.pokaz({ salon: z.salon, usluga: z.usluga, oprawka: z.oprawka })}>
          {s.wizyta.tytul}
        </button>
      </div>
    );
  return (
    <form className="cz-form" onSubmit={wyslij} noValidate>
      <p className="cz-form-tytul">{s.wizyta.tytul}</p>
      <div className="cz-termin">
        <b className="tab">{z.godzina}</b>
        <span>
          {dzien}, {salon}
          <br />
          {usluga}
        </span>
      </div>
      <Pola {...f} zgodaTekst={s.wizyta.zgoda} />
      {f.blad && (
        <p className="komunikat-bledu" role="alert">
          {f.blad}
        </p>
      )}
      <button type="submit" className="cz-wyslij-form" disabled={f.wysyla}>
        {f.wysyla ? s.wizyta.wysylam : s.wizyta.wyslij}
      </button>
    </form>
  );
}

function FormularzRezerwacji({ z }: { z: Extract<Zalacznik, { rodzaj: "rezerwacja" }> }) {
  const { s, jezyk, katalog, notatka, akcja } = useZal();
  const f = useFormularz();
  const o = katalog?.oprawki.find((x) => x.id === z.oprawkaId) ?? null;
  const domyslny: SalonId = z.salon ?? (o && o.stan.skoczow === 0 && o.stan.wapienica > 0 ? "wapienica" : "skoczow");
  const [salon, setSalon] = useState<SalonId>(domyslny);
  const [kolor, setKolor] = useState<string | undefined>(z.kolor ?? o?.kolory[0]?.slug);
  const [wynik, setWynik] = useState<{ numer: string; wazneDo: string } | null>(null);
  const [niedostepne, setNiedostepne] = useState(false);
  const salony = useMemo(
    () => (katalog?.salony ?? []).map((x) => ({ wartosc: x.id, etykieta: x.miasto })),
    [katalog],
  );
  if (!o) return null;
  const naPolce = o.stan[salon];

  const wyslij = async (e: FormEvent) => {
    e.preventDefault();
    if (f.wysyla) return;
    const b = sprawdzPola(f, s);
    f.setBledy(b);
    f.setBlad("");
    if (Object.keys(b).length) return fokusNaBlad(e.currentTarget, b);
    f.setWysyla(true);
    try {
      const r = await api<{ zamowienie: { id: string; numer: string; wazneDo: string } }>("/api/zamowienia", {
        metoda: "POST",
        dane: {
          salon,
          pozycje: [{ rodzaj: "oprawka", produktId: o.id, ...(kolor ? { kolor } : {}), ilosc: 1 }],
          imie: f.imie.trim(),
          telefon: f.telefon.trim(),
          zgodaKontakt: true,
          jezyk,
          zrodlo: "czat",
          klucz: f.klucz,
        },
      });
      setWynik({ numer: r.zamowienie.numer, wazneDo: r.zamowienie.wazneDo });
      szyna.emit("dane:zmiana", { kolekcja: "zamowienia" });
      notatka(`Klient zarezerwował oprawki ${o.nazwa} z odbiorem w salonie ${nazwaSalonu(katalog, salon)}.`);
      akcja(`${s.rezerwacja.sukces}: ${o.nazwa}`);
    } catch (err) {
      if (err instanceof BladZapytania) {
        if (err.status === 404 || err.status === 405) setNiedostepne(true);
        else {
          f.setBlad(err.blad);
          if (err.pola) f.setBledy(err.pola);
        }
      } else f.setBlad(s.bledy.siec);
    } finally {
      f.setWysyla(false);
    }
  };

  if (wynik) {
    const data = new Intl.DateTimeFormat(LOCALE[jezyk], { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${wynik.wazneDo}T12:00:00Z`));
    return (
      <div className="cz-potw" role="status">
        <p className="cz-stan tak">{s.rezerwacja.sukces}</p>
        <b className="tab">{wynik.numer}</b>
        <p>
          {o.nazwa}, {nazwaSalonu(katalog, salon)}. {s.rezerwacja.wazneDo(data)} {s.rezerwacja.platnosc}
        </p>
      </div>
    );
  }
  if (niedostepne)
    return (
      <div className="cz-form">
        <p>{s.wizyta.niedostepne}</p>
      </div>
    );
  return (
    <form className="cz-form" onSubmit={wyslij} noValidate>
      <p className="cz-form-tytul">{s.rezerwacja.tytul}</p>
      <div className="cz-termin">
        <b>{o.nazwa}</b>
        <span>{zl(o.cena)}</span>
      </div>
      {o.kolory.length > 1 && (
        <div className="cz-kolory-wybor" role="radiogroup" aria-label={o.nazwa}>
          {o.kolory.map((k) => (
            <button key={k.slug} type="button" role="radio" aria-checked={kolor === k.slug} onClick={() => setKolor(k.slug)}>
              <i style={{ background: k.hex }} />
              {tekst(k.nazwa, jezyk)}
            </button>
          ))}
        </div>
      )}
      {salony.length > 1 && <Zakladki etykieta={s.rezerwacja.salon} opcje={salony} wartosc={salon} onZmiana={setSalon} className="cz-zakladki" />}
      {naPolce === 0 && <p className="cz-uwaga-stan">{s.rezerwacja.sprowadzimy}</p>}
      <Pola {...f} zgodaTekst={s.wizyta.zgoda} />
      <p className="cz-prywatnie">{s.rezerwacja.platnosc}</p>
      {f.blad && (
        <p className="komunikat-bledu" role="alert">
          {f.blad}
        </p>
      )}
      <button type="submit" className="cz-wyslij-form" disabled={f.wysyla}>
        {f.wysyla ? s.rezerwacja.wysylam : s.rezerwacja.wyslij}
      </button>
    </form>
  );
}

/* ---------- godziny salonów ---------- */
function Godziny() {
  const { s, jezyk, katalog } = useZal();
  if (!katalog) return null;
  const dni = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(LOCALE[jezyk], { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 1 + i, 12))),
  );
  const dzis = dzisiaj();
  return (
    <div className="cz-godziny">
      {katalog.salony.map((sal) => {
        const o = otwarteTeraz(sal, katalog.wolne, katalog.ustawienia);
        const n = o.otwarte ? null : nastepneOtwarcie(sal, katalog.wolne, katalog.ustawienia);
        const kiedy = n ? `${n.data === dzis ? s.godziny.dzis : n.data === dodajDni(dzis, 1) ? s.godziny.jutro : dzienEtykieta(n.data, jezyk)} ${g(n.od)}` : "";
        const grupy: { od: number; do: number; t: string }[] = [];
        sal.godziny.forEach((p, i) => {
          const t = p ? `${g(p.od)}–${g(p.do)}` : s.godziny.nieczynne;
          const ost = grupy[grupy.length - 1];
          if (ost && ost.t === t) ost.do = i;
          else grupy.push({ od: i, do: i, t });
        });
        return (
          <div key={sal.id} className="cz-salon">
            <div className="cz-salon-g">
              <b>{sal.miasto}</b>
              <span className={`cz-stan ${o.otwarte ? "tak" : "ost"}`}>
                {o.otwarte && o.godziny ? `${s.godziny.otwarte}, ${s.godziny.doGodziny(g(o.godziny.do))}` : `${s.godziny.zamkniete}${kiedy ? `, ${s.godziny.otwarcie(kiedy)}` : ""}`}
              </span>
            </div>
            <ul>
              {grupy.map((x) => (
                <li key={x.od}>
                  <span>{x.od === x.do ? dni[x.od] : `${dni[x.od]}–${dni[x.do]}`}</span>
                  <span className="razem">{x.t}</span>
                </li>
              ))}
            </ul>
            <p className="cz-salon-a">
              {sal.ulica}, {sal.miasto}
            </p>
            <div className="cz-akcje">
              <a className="cz-a cz-a-ciemny" href={`tel:+48${sal.telefon.replace(/\s/g, "")}`}>
                <Ikona nazwa="telefon" />
                {sal.telefon}
              </a>
              <a className="cz-a" href={sal.mapa} target="_blank" rel="noopener noreferrer">
                <Ikona nazwa="pinezka" />
                {s.godziny.mapa}
              </a>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function PokazZalacznik({ z }: { z: Zalacznik }) {
  switch (z.rodzaj) {
    case "karty":
      return <Karty ids={z.ids} />;
    case "terminy":
      return <Terminy z={z} />;
    case "wizyta":
      return <FormularzWizyty z={z} />;
    case "rezerwacja":
      return <FormularzRezerwacji z={z} />;
    case "godziny":
      return <Godziny />;
  }
}
