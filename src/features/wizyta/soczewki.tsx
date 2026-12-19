"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Przelacznik } from "@/components/ui/przelacznik";
import { Przycisk } from "@/components/ui/przycisk";
import { WarstwySzkla } from "@/components/ui/szklo";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { Ikona } from "@/components/ui/ikony";
import { useJezyk, useSlowa } from "@/i18n/klient";
import { slowaSoczewek } from "@/i18n/soczewki";
import { slowaWizyty } from "@/i18n/wizyta";
import { tekst, zl } from "@/i18n/slownik";
import { api, BladZapytania } from "@/lib/api";
import { odslaniaj } from "@/lib/odslon";
import { EXPO, RAMPA_CSS } from "@/lib/ruch";
import { rejestr, szyna } from "@/lib/szyna";
import { skocz } from "@/lib/skocz";
import { slowaWspolne } from "@/i18n/wspolne";
import type { SalonId } from "@/lib/typy-wspolne";
import {
  CELE,
  celSoczewki,
  dopasujOko,
  idPozycji,
  listaMocy,
  OKRESY,
  producent,
  SOCZEWKI,
  soczewka,
  takieSame,
  type Cel,
  type Oczy,
  type Oko,
  type Soczewka,
} from "@/features/soczewki/katalog";
import { dobierz, znajdzFirme, znajdzSoczewki, type Wybor } from "@/features/soczewki/dobor";
import { MocOka } from "@/features/soczewki/moce";
import { odbierajPokaz, type ProsbaPokaz } from "@/features/soczewki/pokaz";
import { Pudelko } from "@/features/soczewki/pudelko";
import { Pytanie, type Osoba } from "@/features/soczewki/pytanie";
import { Segmenty } from "@/features/soczewki/segmenty";
import type { CennikSoczewek } from "@/features/soczewki/serwer";
import { Firmy, type FirmaAlboInne, type Szukanie } from "@/features/soczewki/szukarka";
import { MIESIACE, najkrotszy, planPrzypomnienia, policzZapas, type Miesiace } from "@/features/soczewki/zapas";
import { dataBezDnia, dataZRokiem, emailPoprawny, moc, telefonPoprawny } from "./formaty";
import { LicznikMocy } from "./licznik-mocy";
import { Pole, Zgoda } from "./pola";
import { morf, nowyKlucz, ruchOk, useGladkie, usePlynnaWysokosc } from "./ruch";
import type { SalonMaly } from "./typy";
import "@/features/soczewki/soczewki.css";

/*
 * Soczewki na kolejne miesiące: jedna spokojna karta. Rzędy szklanych segmentów (firma, wada, jak długo) zawsze wskazują
 * dokładnie jedne soczewki, niżej nazwa i moce obu oczu, zapas i jeden przycisk z ceną. Obok pudełko 3D.
 * Widoki tej samej karty: wybor, dane (rezerwacja i przypomnienie), ok, inne (pytanie o inne soczewki), wyslane.
 * Katalog i rachunki: src/features/soczewki. Ceny z magazynu (cennik), daty liczone od dnia z serwera (dzis).
 * Moce (dane o zdrowiu) idą do salonu tylko za wyraźną zgodą (osobny, niezaznaczony checkbox); nigdy do czatu ani Telegrama.
 */
type Widok = "wybor" | "dane" | "ok" | "inne" | "wyslane";
type Bledy = Partial<Record<"imie" | "telefon" | "zgodaKontakt", string>>;
type Wynik = {
  zamowienie: { numer: string; salon: SalonId; wazneDo: string; razem: number };
  przypomnienie: { wyslijDnia: string; zapisane: boolean; koniec: string } | null;
};

const START: Soczewka = soczewka("biofinity") ?? SOCZEWKI[0];
const MOCE_START: Oczy = [{ sfera: -2.25 }, { sfera: -1.75 }];
/* rząd firm stoi nad treścią karty tylko w tych widokach */
const zRzedemFirm = (w: Widok) => w === "wybor" || w === "inne";

export function SoczewkiZamowienie({ cennik, salony, dzis }: { cennik: CennikSoczewek; salony: SalonMaly[]; dzis: string }) {
  const jezyk = useJezyk();
  const S = useSlowa(slowaWizyty);
  const s = S.soczewki;
  const k = useSlowa(slowaSoczewek);
  const sw = useSlowa(slowaWspolne);
  const id = useId();

  /* tylko to, co salon ma na stronie */
  const sztuki = (y: Soczewka) => y.opakowania.map((o) => o.sztuk).filter((n) => cennik[idPozycji(y, n)]);
  const lista = SOCZEWKI.filter((y) => sztuki(y).length);

  const [wybranaId, setWybrana] = useState(START.id);
  const [cel, setCel] = useState<Cel>("krotko");
  /* połączenie, o które klient prosił, a którego nie ma w katalogu (np. "Alcon, dwutygodniowe") */
  const [uwaga, setUwaga] = useState("");
  const [oczy, setOczy] = useState<Oczy>(MOCE_START);
  /* moce startowe są tylko przykładem: do pytania o inne soczewki idą dopiero te, które klient sam ustawił */
  const [wlasneMoce, setWlasneMoce] = useState(false);
  const [bcWybor, setBc] = useState<number | null>(null);
  const [miesiaceWybor, setMiesiace] = useState<Miesiace>(6);
  const [szuka, setSzuka] = useState<Szukanie | null>(null);
  const [zalozone, setZalozone] = useState(false);
  const [przypomnij, setPrzypomnij] = useState(false);
  const [email, setEmail] = useState("");
  const [emailBlad, setEmailBlad] = useState("");
  const [widok, setWidok] = useState<Widok>("wybor");
  const [osoba, setOsoba] = useState<Osoba>({ salon: "skoczow", imie: "", telefon: "" });
  const [pytanie, setPytanie] = useState("");
  const [zgodaKontakt, setZgodaKontakt] = useState(false);
  const [zgodaZdrowie, setZgodaZdrowie] = useState(false);
  const [proba, setProba] = useState(false);
  const [bledySerwera, setBledySerwera] = useState<Bledy>({});
  const [blad, setBlad] = useState("");
  const [wysyla, setWysyla] = useState(false);
  const [wynik, setWynik] = useState<Wynik | null>(null);
  const klucz = useRef("");
  const calosc = useRef<HTMLDivElement>(null);
  const karta = useRef<HTMLDivElement>(null);
  const tresc = useRef<HTMLDivElement>(null);
  const formularz = useRef<HTMLFormElement>(null);
  const doFokusu = useRef<string | null>(null);
  const bylWidok = useRef<Widok>(widok);
  useGladkie(calosc);
  const zapamietaj = usePlynnaWysokosc(karta, tresc);
  const zapamietajForm = usePlynnaWysokosc(karta, formularz);

  useLayoutEffect(() => {
    const c = doFokusu.current;
    if (!c) return;
    doFokusu.current = null;
    const el = karta.current?.querySelector<HTMLElement>(c);
    el?.focus({ preventScroll: true });
    if (el instanceof HTMLTextAreaElement) el.setSelectionRange(el.value.length, el.value.length);
  });
  /* rząd firm wraca razem z treścią (po rezerwacji), a przy przejściu wybór <-> pytanie stoi w miejscu */
  useLayoutEffect(() => {
    const byl = bylWidok.current;
    bylWidok.current = widok;
    if (byl === widok || zRzedemFirm(byl) || !zRzedemFirm(widok) || !ruchOk(karta.current)) return;
    karta.current?.querySelector(":scope > .so-firmy")?.animate(
      [
        { opacity: 0, filter: "blur(12px)", transform: "translateY(12px)" },
        { opacity: 1, filter: "blur(0)", transform: "none" },
      ],
      { duration: 520, delay: 60, easing: EXPO, fill: "backwards" },
    );
  }, [widok]);

  const x = lista.find((y) => y.id === wybranaId) ?? lista[0];

  /** Zmiana widoku karty: stara treść się rozmywa, karta płynie do nowej wysokości. Fokus przechodzi, gdy był w karcie (zawsze: w każdym razie). */
  const przejdz = (dokad: Widok, o: { zmien?: () => void; naGore?: boolean; cala?: boolean; fokus?: string; zawsze?: boolean } = {}) => {
    const mial = !!karta.current?.contains(document.activeElement);
    if (zRzedemFirm(widok) && !zRzedemFirm(dokad) && ruchOk(karta.current))
      karta.current
        ?.querySelector(":scope > .so-firmy")
        ?.animate([{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(12px)" }], { duration: 180, easing: RAMPA_CSS, fill: "forwards" });
    return morf(
      karta.current,
      () => {
        setWidok(dokad);
        setSzuka(null);
        setBlad("");
        o.zmien?.();
        if ((mial || o.zawsze) && o.fokus) doFokusu.current = o.fokus;
      },
      { naGore: o.naGore, cala: o.cala },
    );
  };

  const ustaw = (y: Soczewka, nowyCel: Cel) => {
    /* krótkowzroczność to minus, dalekowzroczność plus: przy zmianie wady znak idzie za wyborem */
    const znak = nowyCel === cel ? 0 : nowyCel === "krotko" ? -1 : nowyCel === "daleko" ? 1 : 0;
    const popraw = (e: Oko) => dopasujOko(y, znak && Math.sign(e.sfera) !== znak ? { ...e, sfera: znak * (Math.abs(e.sfera) || 1) } : e);
    if (y.id !== wybranaId) setBc(null);
    setWybrana(y.id);
    setCel(nowyCel);
    setOczy((o) => [popraw(o[0]), popraw(o[1])]);
  };
  const wybierz = (y: Soczewka) => {
    zapamietaj();
    setUwaga("");
    ustaw(y, celSoczewki(y, cel));
  };
  const zmien = (z: Partial<Wybor>) => {
    const kliknieto = (Object.keys(z) as (keyof Wybor)[])[0];
    const chce: Wybor = { firma: x.producent, cel, okres: x.okres, ...z };
    const d = dobierz(lista, chce, kliknieto);
    if (!d) return;
    zapamietaj();
    /* sama zmiana firmy na taką z innym czasem noszenia nie jest prośbą o coś szczególnego */
    const bezUwagi = d.dokladnie || (kliknieto === "firma" && d.cel === cel);
    setUwaga(bezUwagi ? "" : [producent(chce.firma).nazwa, (kliknieto === "okres" ? k.okresy[chce.okres] : k.cele[chce.cel]).toLowerCase()].join(", "));
    ustaw(d.soczewka, d.cel);
  };
  const zapytaj = (q = "") => {
    if (q.trim()) setPytanie(q.trim());
    void przejdz("inne", { cala: true, fokus: '[name="wiadomosc"]', zawsze: true });
  };
  const zmienFirme = (f: FirmaAlboInne) => {
    if (f === "inne") {
      if (widok !== "inne") void przejdz("inne", { cala: true });
    } else if (widok !== "wybor") void przejdz("wybor", { zmien: () => f !== x.producent && zmien({ firma: f }) });
    else if (f !== x.producent) zmien({ firma: f });
  };

  /* zdarzenie z lupy i innych miejsc strony */
  const pokaz = (p: ProsbaPokaz) => {
    const q = p.q?.trim() ?? "";
    const y = znajdzSoczewki(p.produktId);
    const jest = y && lista.includes(y) ? y : undefined;
    const f = znajdzFirme(p.firma);
    if (p.inne) {
      if (q) setPytanie(q);
      if (widok !== "inne") void przejdz("inne");
    } else {
      const zrob = () => {
        if (jest) wybierz(jest);
        else if (f && f.id !== x.producent) zmien({ firma: f.id });
        setSzuka(q && !jest ? { q, sam: true } : null);
      };
      if (widok === "wybor") zrob();
      else void przejdz("wybor", { zmien: zrob });
    }
    const r = document.getElementById("soczewki")?.getBoundingClientRect();
    const blisko = !!r && r.top < innerHeight * 0.6 && r.bottom > innerHeight * 0.4;
    skocz("soczewki", blisko ? {} : { etykieta: sw.sekcje.soczewki, zrodlo: p.zrodlo?.isConnected ? p.zrodlo : null });
  };
  const akt = useRef(pokaz);
  useEffect(() => {
    akt.current = pokaz;
  });
  useEffect(() => odbierajPokaz((p) => akt.current(p)), []);

  if (!x) return null;
  const jednakowe = takieSame(oczy);
  const opakowania = sztuki(x);
  const naj = najkrotszy(x, opakowania, jednakowe);
  const miesiace = policzZapas(x, opakowania, miesiaceWybor, jednakowe) ? miesiaceWybor : naj;
  const zapas = miesiace && policzZapas(x, opakowania, miesiace, jednakowe);
  if (!miesiace || !zapas) return null;
  const bc = bcWybor !== null && x.bc.includes(bcWybor) ? bcWybor : x.bc[0];
  const pozycja = cennik[idPozycji(x, zapas.sztuk)];
  const cena = zapas.ile * (pozycja?.cena ?? 0);
  const plan = planPrzypomnienia(dzis, zapas.dni);
  const daty = [dataZRokiem(plan.koniec, jezyk), dataZRokiem(plan.wyslijDnia, jezyk)] as const;
  const chcePrzypomnienie = przypomnij && plan.mozna;
  const m = (v: number) => moc(v, jezyk);
  const mm = (v: number) => (jezyk === "en" ? v.toFixed(1) : v.toFixed(1).replace(".", ","));
  const opisOka = (o: Oko) =>
    [m(o.sfera), o.cylinder !== undefined && m(o.cylinder), o.os !== undefined && `×${o.os}`, o.dodatek && `ADD ${o.dodatek[0]}${o.dodatek.slice(1).toLowerCase()}`]
      .filter(Boolean)
      .join(" ");

  const zmienOko = (i: 0 | 1) => (f: (o: Oko) => Oko) => {
    const n: Oczy = i ? [oczy[0], f(oczy[1])] : [f(oczy[0]), oczy[1]];
    setOczy(n);
    setWlasneMoce(true);
    /* oba oczy przeszły na drugą stronę zera: wada idzie za mocą */
    if (x.konstrukcja !== "sfera") return;
    if (cel === "krotko" && n.every((o) => o.sfera > 0)) setCel("daleko");
    else if (cel === "daleko" && n.every((o) => o.sfera < 0)) setCel("krotko");
  };
  const zmienOsobe = (o: Partial<Osoba>) => {
    setOsoba((p) => ({ ...p, ...o }));
    setBledySerwera({});
  };

  const sprawdz = (): Bledy => {
    const b: Bledy = {};
    if (osoba.imie.trim().length < 2) b.imie = S.wizyta.bledy.imie;
    if (!osoba.telefon.trim()) b.telefon = k.telefonBrak;
    else if (!telefonPoprawny(osoba.telefon)) b.telefon = S.wizyta.bledy.telefonZly;
    if (!zgodaKontakt) b.zgodaKontakt = s.bledy.zgodaKontakt;
    return b;
  };
  const bledy: Bledy = proba ? { ...bledySerwera, ...sprawdz() } : bledySerwera;

  const wyslij = async (e: FormEvent) => {
    e.preventDefault();
    if (wysyla) return;
    setProba(true);
    setBledySerwera({});
    setBlad("");
    const b = sprawdz();
    const zlyEmail = chcePrzypomnienie && !emailPoprawny(email);
    if (zlyEmail) setEmailBlad(k.emailBlad);
    const pierwszy = (["imie", "telefon"] as const).find((q) => b[q]) ?? (zlyEmail ? "emailPrzypomnienia" : b.zgodaKontakt ? "zgodaKontakt" : null);
    if (pierwszy) {
      formularz.current?.querySelector<HTMLElement>(`[name="${pierwszy}"]`)?.focus();
      return;
    }
    setWysyla(true);
    if (!klucz.current) klucz.current = nowyKlucz();
    try {
      const r = await api<Wynik>("/api/soczewki", {
        dane: {
          soczewka: x.id,
          bc,
          miesiace,
          jednakowe,
          salon: osoba.salon,
          imie: osoba.imie.trim(),
          telefon: osoba.telefon.trim(),
          zgodaKontakt: true,
          zgodaZdrowie,
          /* moce tylko za wyraźną zgodą */
          moce: zgodaZdrowie ? { prawe: oczy[0], lewe: oczy[1] } : undefined,
          przypomnienie: chcePrzypomnienie ? { email: email.trim() } : undefined,
          jezyk,
          klucz: klucz.current,
        },
      });
      klucz.current = "";
      szyna.emit("dane:zmiana", { kolekcja: "zamowienia" });
      await przejdz("ok", {
        naGore: true,
        fokus: ".wz-ok .stan",
        zmien: () => {
          setWynik(r);
          setProba(false);
          setZgodaKontakt(false);
          setZgodaZdrowie(false);
          setPrzypomnij(false);
        },
      });
    } catch (err) {
      if (err instanceof BladZapytania) {
        const pl = err.pola ?? {};
        const nb: Bledy = {};
        if (pl.imie) nb.imie = S.wizyta.bledy.imie;
        if (pl.telefon) nb.telefon = S.wizyta.bledy.telefonZly;
        if (pl.zgodaKontakt) nb.zgodaKontakt = s.bledy.zgodaKontakt;
        setBledySerwera(nb);
        setBlad(Object.keys(nb).length ? "" : err.status === 0 ? S.ogolne.siec : err.status === 429 ? S.ogolne.zaDuzo : jezyk === "pl" ? err.blad : S.ogolne.blad);
      } else setBlad(S.ogolne.blad);
    } finally {
      setWysyla(false);
    }
  };

  const rozmycie = (i: 0 | 1) => (zalozone ? "blur(0)" : `blur(${(Math.min(8, Math.abs(oczy[i].sfera)) * 2.2).toFixed(1)}px)`);
  const salonW = (sal: SalonId) => tekst(salony.find((y) => y.id === sal)?.miastoMiejscownik ?? { pl: "", en: "", it: "" }, jezyk);
  const pytamy = widok === "inne" || widok === "wyslane";

  const wybor = (
    <>
      <h4 className="so-tytul">{k.doCzego}</h4>
      <Segmenty etykieta={k.doCzego} opcje={CELE.map((c) => ({ wartosc: c, etykieta: k.cele[c] }))} wartosc={cel} onZmiana={(c) => c !== cel && zmien({ cel: c })} className="so-seg-cele" />
      <h4 className="so-tytul">{k.jakDlugo}</h4>
      <Segmenty
        etykieta={k.jakDlugo}
        opcje={OKRESY.map((o) => ({ wartosc: o, etykieta: k.okresy[o] }))}
        wartosc={x.okres}
        onZmiana={(okres) => okres !== x.okres && zmien({ okres })}
        className="so-seg-okresy"
      />

      <div className="so-oczy">
        <div className="so-nazwa">
          {/* klucz: nowa nazwa od razu ma swój rozmiar, więc karta płynie prosto do właściwej wysokości */}
          <h3 key={x.id} data-dluga={x.nazwa.length > 24 ? "" : undefined}>
            {x.nazwa}
          </h3>
          <p className="maly cicho">
            <ZmienTekst tekst={x.bc.length > 1 ? k.srednica(mm(x.srednica)) : k.parametry(mm(bc), mm(x.srednica))} />
          </p>
          {x.bc.length > 1 && (
            <div className="so-bc so-wejdz">
              <span className="maly cicho" aria-hidden="true">
                {k.krzywiznaKrotko}
              </span>
              <Segmenty etykieta={k.krzywizna} opcje={x.bc.map((v) => ({ wartosc: String(v), etykieta: mm(v) }))} wartosc={String(bc)} onZmiana={(v) => setBc(Number(v))} />
            </div>
          )}
          {uwaga && (
            <p className="maly so-uwaga so-wejdz" role="status">
              {k.polaczenie(uwaga)}{" "}
              <button type="button" className="so-link" onClick={() => zapytaj(uwaga)}>
                {k.zapytaj}
              </button>
            </p>
          )}
        </div>
        {([0, 1] as const).map((i) => (
          <MocOka
            key={i}
            nazwa={i ? s.lewe : s.prawe}
            lista={listaMocy(x)}
            soczewka={x}
            oko={oczy[i]}
            onZmiana={zmienOko(i)}
            licznik={<LicznikMocy wartosc={oczy[i].sfera} jezyk={jezyk} />}
            moc={m}
            mniej={s.mniej}
            wiecej={s.wiecej}
          />
        ))}
      </div>

      {/* tylko takie zapasy, które da się złożyć z całych pudełek */}
      <h4 className="so-tytul">{s.zapas}</h4>
      <Segmenty
        etykieta={s.zapas}
        opcje={MIESIACE.filter((v) => policzZapas(x, opakowania, v, jednakowe)).map((v) => ({ wartosc: String(v), etykieta: k.miesiace[v] }))}
        wartosc={String(miesiace)}
        onZmiana={(v) => setMiesiace(Number(v) as Miesiace)}
        className="so-seg-zapas"
      />

      <div className="so-razem">
        <p className="maly" aria-live="polite">
          <b>
            <ZmienTekst tekst={k.podzial(zapas.ile, zapas.sztuk, zapas.naOko)} />
          </b>
          <br />
          <span className="cicho">
            <ZmienTekst tekst={k.wystarczy(zapas.dni, daty[0])} />
          </span>
        </p>
        <Przycisk ref={odslaniaj} wariant="ciemny" className="wz-akcja" onClick={() => void przejdz("dane", { naGore: true, cala: true, fokus: "[data-wroc]" })} data-dalej="">
          <ZmienTekst tekst={s.dalej(zl(cena))} />
        </Przycisk>
      </div>
      <p className="cicho so-drobne">
        {k.skadMoce} {s.wyrob}
      </p>
    </>
  );

  const dane = (
    <form ref={formularz} className="so-dane" onSubmit={wyslij} noValidate aria-label={s.odbior}>
      <div className="wz-termin sq">
        <b className="tab">{zapas.ile}×</b>
        <div>
          <p>
            {x.nazwa}, {k.soczewekW(zapas.sztuk)}
          </p>
          <p>{s.twojeMoce(opisOka(oczy[0]), opisOka(oczy[1]))}</p>
        </div>
        <button type="button" className="wz-zmien" onClick={() => void przejdz("wybor", { fokus: "[data-dalej]" })} data-wroc="">
          {S.wizyta.zmien}
        </button>
      </div>
      <div className="wz-krok">
        <p>{s.odbior}</p>
        <Segmenty etykieta={s.odbior} opcje={salony.map((y) => ({ wartosc: y.id, etykieta: y.miasto }))} wartosc={osoba.salon} onZmiana={(salon) => zmienOsobe({ salon })} />
        <p className="maly cicho wz-socz-stan">{k.dostepnosc}</p>
      </div>
      <div className="wz-dwa">
        <Pole id={`${id}-imie`} nazwa="imie" etykieta={S.wizyta.imie} wartosc={osoba.imie} onZmiana={(imie) => zmienOsobe({ imie })} blad={bledy.imie} autoComplete="name" wymagane maks={120} />
        <Pole
          id={`${id}-tel`}
          nazwa="telefon"
          etykieta={S.wizyta.telefon}
          wartosc={osoba.telefon}
          onZmiana={(telefon) => zmienOsobe({ telefon })}
          blad={bledy.telefon}
          typ="tel"
          inputMode="tel"
          autoComplete="tel"
          wymagane
          maks={30}
        />
      </div>
      <Przelacznik
        className="so-przyp"
        wlaczony={przypomnij}
        onZmiana={(v) => {
          zapamietajForm();
          setPrzypomnij(v);
          setEmailBlad("");
        }}
      >
        {k.przypomnij}
      </Przelacznik>
      {przypomnij &&
        (plan.mozna ? (
          <div className="so-przyp-w so-wejdz">
            <Pole
              id={`${id}-ep`}
              nazwa="emailPrzypomnienia"
              etykieta={k.email}
              wartosc={email}
              onZmiana={(v) => {
                setEmail(v);
                setEmailBlad("");
              }}
              blad={emailBlad}
              typ="email"
              inputMode="email"
              autoComplete="email"
              wymagane
            />
            <p className="maly cicho" role="status">
              {k.plan(...daty)} {k.zgoda}
            </p>
          </div>
        ) : (
          <p className="maly so-wejdz" role="status">
            {k.planZaPozno}
          </p>
        ))}
      <div className="so-zgody">
        <Zgoda
          id={`${id}-zk`}
          nazwa="zgodaKontakt"
          zaznaczona={zgodaKontakt}
          onZmiana={(v) => {
            setZgodaKontakt(v);
            setBledySerwera({});
          }}
          blad={bledy.zgodaKontakt}
        >
          {s.zgodaKontakt}
        </Zgoda>
        <Zgoda id={`${id}-zz`} nazwa="zgodaZdrowie" zaznaczona={zgodaZdrowie} onZmiana={setZgodaZdrowie}>
          {s.zgodaZdrowie}
        </Zgoda>
        {!zgodaZdrowie && <p className="maly cicho">{s.bezZgody}</p>}
      </div>
      <p className="komunikat-bledu wz-blad-ogolny" role="alert">
        {blad}
      </p>
      <Przycisk ref={odslaniaj} type="submit" wariant="ciemny" className="wz-akcja" aria-disabled={wysyla || undefined}>
        <ZmienTekst tekst={wysyla ? s.zapisuje : s.zarezerwuj(zl(cena))} />
      </Przycisk>
      <p className="cicho so-drobne">{s.platnosc}</p>
    </form>
  );

  const ok = wynik && (
    <div className="wz-ok">
      <p className="stan" tabIndex={-1}>
        {s.ok}
      </p>
      <p className="maly cicho">{s.numer}</p>
      <div className="tab wz-ok-n">{wynik.zamowienie.numer}</div>
      <p className="lead">{s.okOpis(salonW(wynik.zamowienie.salon), dataBezDnia(wynik.zamowienie.wazneDo, jezyk))}</p>
      <p className="maly cicho">{s.razem(zl(wynik.zamowienie.razem))}</p>
      {wynik.przypomnienie && (
        <p className="so-zapisane">
          {wynik.przypomnienie.zapisane ? k.zapisane(dataZRokiem(wynik.przypomnienie.wyslijDnia, jezyk)) : wynik.przypomnienie.wyslijDnia <= dzis ? k.zaPozno : k.niezapisane}
        </p>
      )}
      <div className="wz-ok-b">
        <Przycisk onClick={() => void przejdz("wybor", { fokus: "[data-dalej]" })}>{s.jeszczeRaz}</Przycisk>
      </div>
    </div>
  );

  const inne = (
    <>
      <button
        type="button"
        className="so-wroc"
        onClick={() => void przejdz("wybor", { fokus: '.so-seg-firmy button[aria-pressed="true"]', zawsze: true })}
      >
        <Ikona nazwa="strzalka" />
        {k.pytanie.wroc}
      </button>
      <Pytanie
        karta={karta}
        salony={salony}
        tekst={pytanie}
        onTekst={setPytanie}
        osoba={osoba}
        onOsoba={zmienOsobe}
        moceStart={wlasneMoce ? oczy : [{ sfera: 0 }, { sfera: 0 }]}
        onWyslane={() => {
          szyna.emit("dane:zmiana", { kolekcja: "zapytania" });
          void przejdz("wyslane", { naGore: true, fokus: ".wz-ok .stan", zmien: () => setPytanie("") });
        }}
      />
    </>
  );
  const wyslane = (
    <div className="wz-ok">
      <p className="stan" tabIndex={-1}>
        {k.pytanie.ok}
      </p>
      <p className="lead">{k.pytanie.okOpis(salonW(osoba.salon))}</p>
      <div className="wz-ok-b">
        <Przycisk onClick={() => void przejdz("wybor", { fokus: "[data-dalej]" })}>{k.pytanie.wroc}</Przycisk>
      </div>
    </div>
  );

  return (
    <div ref={calosc} className="so">
      <Pudelko
        soczewka={pytamy ? null : x}
        sztuk={zapas.sztuk}
        ile={zapas.ile}
        zdjecie={pytamy ? undefined : pozycja?.zdjecie}
        etykieta={{ prawe: opisOka(oczy[0]), lewe: opisOka(oczy[1]), bc: mm(bc), dia: mm(x.srednica) }}
      />
      <div ref={karta} className="glass solid wz-karta" id="socz" data-widok={widok}>
        <WarstwySzkla />
        {zRzedemFirm(widok) && <h4 className="so-tytul">{k.firma}</h4>}
        {zRzedemFirm(widok) && (
          <Firmy
            firma={widok === "inne" ? "inne" : x.producent}
            onFirma={zmienFirme}
            szuka={szuka}
            onSzuka={setSzuka}
            lista={lista}
            cennik={cennik}
            wybrana={x.id}
            onWybor={(y) => (widok === "wybor" ? wybierz(y) : void przejdz("wybor", { zmien: () => wybierz(y) }))}
            onPytanie={zapytaj}
          />
        )}
        <div ref={tresc} className="wz-tresc" key={widok}>
          {widok === "wybor" ? wybor : widok === "dane" ? dane : widok === "inne" ? inne : widok === "wyslane" ? wyslane : (ok ?? wybor)}
        </div>
      </div>
      <div className="so-stopka">
        {/* na węższych ekranach wstęp sekcji stoi tu, pod kartą, żeby cały wybór mieścił się na jednym ekranie */}
        <div className="so-wstep">
          <p className="lead cicho">{s.lead}</p>
          <p className="maly cicho">
            {s.pierwszyRaz} <UmowDobor />
          </p>
        </div>
        <div className="so-podglad">
          <div className="wz-pokaz sq" aria-hidden="true">
            <b>
              <span style={{ filter: rozmycie(0) }}>Ó</span> <span style={{ filter: rozmycie(1) }}>Ł</span>
            </b>
          </div>
          <Przelacznik wlaczony={zalozone} onZmiana={setZalozone}>
            {s.zaloz}
          </Przelacznik>
        </div>
      </div>
    </div>
  );
}

/** "Umów dobór soczewek": link do formularza wizyty z wybraną usługą (teleport z miejsca kliknięcia) */
export function UmowDobor() {
  const s = useSlowa(slowaWizyty).soczewki;
  const sw = useSlowa(slowaWspolne);
  return (
    <a
      href="#wizyta"
      className="wz-link"
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (rejestr.wizyta) szyna.emit("wizyta:pokaz", { usluga: "soczewki", zrodlo: e.currentTarget });
        else skocz("wizyta", { etykieta: sw.sekcje.wizyta, zrodlo: e.currentTarget });
      }}
    >
      {s.umowDobor}
      <Ikona nazwa="strzalka" />
    </a>
  );
}
