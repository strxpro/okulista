"use client";

import Image from "next/image";
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { TZDate } from "@date-fns/tz";
import { Przycisk } from "@/components/ui/przycisk";
import { WarstwySzkla } from "@/components/ui/szklo";
import { Zakladki } from "@/components/ui/zakladki";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { Ikona } from "@/components/ui/ikony";
import { useJezyk, useSlowa } from "@/i18n/klient";
import { slowaWizyty } from "@/i18n/wizyta";
import { slowaWspolne } from "@/i18n/wspolne";
import { tekst } from "@/i18n/slownik";
import { api, BladZapytania } from "@/lib/api";
import { dodajDni } from "@/lib/czas";
import { zdjecieKafla } from "@/lib/galeria";
import { odslaniaj } from "@/lib/odslon";
import { skocz } from "@/lib/skocz";
import { szyna, zarejestruj, type Zdarzenia } from "@/lib/szyna";
import { NAZWY_USLUG, SALONY, STREFA, USLUGI_NA_STRONIE, type SalonId, type UslugaId } from "@/lib/typy-wspolne";
import { kodDnia, roznicaDni, zKalendarza, type KalendarzSalonu, type StanDnia } from "./dostepnosc";
import { dataDluga, dataDlugaWielka, dzienKrotki, dzienMiesiac, emailPoprawny, telefonPoprawny, telHref } from "./formaty";
import { dodajMiesiace, Kalendarz } from "./kalendarz";
import { Pole, Zgoda } from "./pola";
import { morf, nowyKlucz, pokazCaly, puscDucha, ruchOk, usePlynnaWysokosc, useGladkie, useMigawka, useWymiana, wejdz, type OpcjeWymiany } from "./ruch";
import type { KalendarzStartowy } from "./serwer/dostepnosc";
import type { OprawkaMala, SalonMaly, UslugaStrony } from "./typy";

/*
 * Rezerwacja wizyty (port wizyta.js): salon (zakładki z kroplą), po co przychodzisz, sześć najbliższych wolnych dni
 * albo kalendarz miesiąca, godziny, potem imię i telefon, potwierdzenie. Wolne terminy przychodzą z serwera
 * (zwarty kalendarz w propsach), po zmianie w panelu albo Telegramie strona dostaje świeże propsy (router.refresh).
 * Zapis: POST /api/wizyty z kluczem idempotencji. Zajęty termin (409) odświeża wolne godziny tego salonu.
 */
type Widok = "form" | "dane" | "ok";
type Ostatnia = { id: string; salon: SalonId; data: string; godzina: string; usluga: UslugaStrony; oprawka: string | null };
type Bledy = Partial<Record<"imie" | "telefon" | "email" | "zgoda", string>>;
type OdpowiedzWolne = { dni: StanDnia[]; dzis: string; granica: string };

const czyUsluga = (u: unknown): u is UslugaStrony => (USLUGI_NA_STRONIE as readonly unknown[]).includes(u);
const maWolne = (kod: string | undefined) => !!kod && !kod.startsWith("-") && kod.slice(kod.indexOf(":") + 1).includes("1");

/** następne dni z wolnymi godzinami w zwartym kalendarzu */
function wolneDniZ(k: KalendarzSalonu | undefined, od: string | null, ile: number): string[] {
  if (!k) return [];
  const wynik: string[] = [];
  for (let i = od ? Math.max(0, roznicaDni(k.od, od)) : 0; i < k.dni.length && wynik.length < ile; i++) if (maWolne(k.dni[i])) wynik.push(dodajDni(k.od, i));
  return wynik;
}
const dzienWolny = (k: KalendarzSalonu | undefined, d: string | null) => !!k && !!d && roznicaDni(k.od, d) >= 0 && maWolne(k.dni[roznicaDni(k.od, d)]);

/** "10.30", "10:30", "10" -> "10:30" / "10:00" */
function normGodzina(g: string | undefined): string | null {
  const m = /(\d{1,2})\s*[:.]?\s*(\d{2})?/.exec(String(g ?? ""));
  if (!m || Number(m[1]) > 23) return null;
  return `${Number(m[1])}:${m[2] ?? "00"}`;
}

function plikIcs(w: Ostatnia, salon: SalonMaly | undefined, nazwaUslugi: string, opis: string) {
  const [h, mi] = w.godzina.split(":").map(Number);
  const [r, m, d] = w.data.split("-").map(Number);
  const start = new Date(new TZDate(r, m - 1, d, h, mi, STREFA).getTime());
  const koniec = new Date(start.getTime() + 45 * 60_000);
  const f = (x: Date) => x.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s: string) => s.replace(/[\\;,]/g, (c) => "\\" + c).replace(/\n/g, "\\n");
  const adres = salon ? `${salon.nazwa}, ${salon.ulica}, ${salon.kod} ${salon.miasto}` : "";
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Optyka Dobner//Wizyta//PL",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${w.id}@optyka-dobner`,
    `DTSTAMP:${f(new Date())}`,
    `DTSTART:${f(start)}`,
    `DTEND:${f(koniec)}`,
    `SUMMARY:${esc(`${nazwaUslugi}, ${salon?.nazwa ?? "Optyka"}`)}`,
    `LOCATION:${esc(adres)}`,
    `DESCRIPTION:${esc(`${opis}${salon ? ` Tel. ${salon.telefon}` : ""}`)}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

export function Rezerwacja({ kalendarz, salony, oprawki }: { kalendarz: KalendarzStartowy; salony: SalonMaly[]; oprawki: OprawkaMala[] }) {
  const jezyk = useJezyk();
  const S = useSlowa(slowaWizyty);
  const s = S.wizyta;
  const sw = useSlowa(slowaWspolne);
  const id = useId();

  /* dane z serwera; nowe propsy (router.refresh po zmianie w panelu) zastępują lokalne poprawki */
  const [kalProps, setKalProps] = useState(kalendarz);
  const [kal, setKal] = useState(kalendarz);
  if (kalendarz !== kalProps) {
    setKalProps(kalendarz);
    setKal(kalendarz);
  }

  const [salon, setSalon] = useState<SalonId>("skoczow");
  const [usluga, setUsluga] = useState<UslugaStrony>("badanie");
  const [wybranyDzien, setWybranyDzien] = useState<string | null>(null);
  const [wybranaGodzina, setGodzina] = useState<string | null>(null);
  const [kalOn, setKalOn] = useState(false);
  const [mies, setMies] = useState(() => kalendarz.jutro.slice(0, 8) + "01");
  const [fokusDnia, setFokusDnia] = useState<string | null>(null);
  const [oprawka, setOprawka] = useState<string | null>(null);
  const [widok, setWidok] = useState<Widok>("form");
  const [ostatnia, setOstatnia] = useState<Ostatnia | null>(null);
  const [komunikat, setKomunikat] = useState("");
  /* drugi krok */
  const [imie, setImie] = useState("");
  const [telefon, setTelefon] = useState("");
  const [email, setEmail] = useState("");
  const [zgoda, setZgoda] = useState(false);
  const [bledySerwera, setBledySerwera] = useState<Bledy>({});
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  const [wysyla, setWysyla] = useState(false);
  const klucz = useRef("");

  /* pochodne: poprawny dzień i godzina dla wybranego salonu (jak popraw() w rozpisce) */
  const kS = kal.salony[salon];
  const dzien = dzienWolny(kS, wybranyDzien) ? wybranyDzien : (wolneDniZ(kS, wybranyDzien, 1)[0] ?? wolneDniZ(kS, null, 1)[0] ?? null);
  const stanDnia = dzien && kS ? zKalendarza(kS, dzien) : null;
  const sloty = stanDnia?.godziny ?? [];
  const godzina = wybranaGodzina && sloty.some((q) => q.g === wybranaGodzina && q.wolne) ? wybranaGodzina : null;
  const szybkie = wolneDniZ(kS, null, 6);
  if (dzien && szybkie.length && !szybkie.includes(dzien)) szybkie[szybkie.length - 1] = dzien;
  const minMies = kal.jutro.slice(0, 8) + "01";
  const maxMies = kal.granica.slice(0, 8) + "01";
  const salonInfo = salony.find((x) => x.id === salon);
  const opr = oprawka ? (oprawki.find((o) => o.id === oprawka) ?? null) : null;

  /* elementy i ruch */
  const karta = useRef<HTMLDivElement>(null);
  const tresc = useRef<HTMLDivElement>(null);
  const dniBox = useRef<HTMLDivElement>(null);
  const godzBox = useRef<HTMLDivElement>(null);
  const kalBox = useRef<HTMLDivElement>(null);
  const imieRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const opDni = useRef<OpcjeWymiany>({ kier: 0, d0: 70 });
  const opGodz = useRef<OpcjeWymiany>({ kier: 0, d0: 90 });
  const opSiatki = useRef<OpcjeWymiany>({ kier: 0, d0: 40 });
  const doFokusu = useRef<string | null>(null);
  const zapamietaj = usePlynnaWysokosc(karta, tresc);
  useGladkie(karta);
  useWymiana(dniBox, `${salon}|${szybkie.join()}`, opDni);
  useWymiana(godzBox, `${salon}|${dzien}|${sloty.map((q) => (q.wolne ? 1 : 0)).join("")}`, opGodz);
  const migDni = useMigawka(dniBox);
  const migKal = useMigawka(kalBox);

  /* otwieranie i zamykanie kalendarza: szybkie dni gasną, kalendarz rośnie w ich miejscu (kalDom z rozpiski) */
  const kalPrzed = useRef(kalOn);
  useLayoutEffect(() => {
    if (kalPrzed.current === kalOn) return;
    kalPrzed.current = kalOn;
    const k = kalBox.current,
      dn = dniBox.current;
    if (!k || !dn || !ruchOk(karta.current)) return;
    if (kalOn) {
      puscDucha(migDni.current, dn, false);
      k.animate(
        [
          { opacity: 0, transform: "translateY(-10px) scale(.97)", filter: "blur(8px)" },
          { opacity: 1, transform: "none", filter: "blur(0)" },
        ],
        { duration: 600, easing: "cubic-bezier(.16,1,.3,1)" },
      );
      k.querySelectorAll(".wz-mies, tr, .wz-leg").forEach((r, i) => {
        const c = r.querySelectorAll("th,.wz-d");
        wejdz(c.length ? c : [r], 0, 60 + i * 34, 8);
      });
    } else {
      puscDucha(migKal.current, k, true);
      wejdz(dn.children, 0, 90);
    }
  }, [kalOn, migDni, migKal]);

  /* fokus po przerysowaniu (klawiatura w kalendarzu, wybór z kalendarza, nowy widok) */
  useLayoutEffect(() => {
    const cel = doFokusu.current;
    if (!cel) return;
    doFokusu.current = null;
    const el = karta.current?.querySelector<HTMLElement>(cel);
    el?.focus({ preventScroll: true });
  });

  const zmienSalon = (v: SalonId) => {
    if (v === salon || widok !== "form") return;
    const kier = SALONY.indexOf(v) > SALONY.indexOf(salon) ? 1 : -1;
    opDni.current = { kier, d0: 150 };
    opGodz.current = { kier, d0: 190 };
    opSiatki.current = { kier, d0: 150 };
    setKomunikat("");
    zapamietaj();
    setSalon(v);
  };

  const wybierzDzien = (k: string, zKal: boolean) => {
    if (!dzienWolny(kS, k) || (k === dzien && !zKal)) return;
    opDni.current = { kier: 0, d0: 60 };
    opGodz.current = { kier: 0, d0: 90 };
    setKomunikat("");
    zapamietaj();
    setWybranyDzien(k);
    if (zKal) {
      setKalOn(false);
      doFokusu.current = `.wz-dni [data-k="${k}"]`;
    }
  };

  const przelaczKal = (on: boolean) => {
    if (on === kalOn || widok !== "form") return;
    zapamietaj();
    if (on) {
      setMies((dzien ?? kal.jutro).slice(0, 8) + "01");
      setFokusDnia(null);
      if (document.activeElement?.classList.contains("wz-kal-x")) doFokusu.current = '.wz-kal .wz-d[tabindex="0"]';
      requestAnimationFrame(() => kalBox.current && pokazCaly(kalBox.current));
    } else doFokusu.current = ".wz-kal-x";
    setKalOn(on);
  };

  const zmienMiesiac = (kier: number, fokus?: string) => {
    const n = dodajMiesiace(mies, kier);
    if (n < minMies || n > maxMies) return;
    const mial = !!kalBox.current?.contains(document.activeElement) && !document.activeElement?.closest(".wz-strz");
    opSiatki.current = { kier, d0: 40 };
    zapamietaj();
    setMies(n);
    if (fokus) {
      setFokusDnia(fokus);
      doFokusu.current = `.wz-kal .wz-d[data-k="${fokus}"]`;
    } else if (mial) doFokusu.current = '.wz-kal .wz-d[tabindex="0"]';
  };

  const fokusKal = (d: string, przenies?: boolean) => {
    setFokusDnia(d);
    if (przenies) doFokusu.current = `.wz-kal .wz-d[data-k="${d}"]`;
  };

  /* ---------- drugi krok i zapis ---------- */
  const sprawdz = (): Bledy => {
    const b: Bledy = {};
    if (imie.trim().length < 2) b.imie = s.bledy.imie;
    if (!telefon.trim()) b.telefon = s.bledy.telefon;
    else if (!telefonPoprawny(telefon)) b.telefon = s.bledy.telefonZly;
    if (email.trim() && !emailPoprawny(email)) b.email = s.bledy.email;
    if (!zgoda) b.zgoda = s.bledy.zgoda;
    return b;
  };
  /* błędy pokazujemy od pierwszej próby wysłania i poprawiamy na żywo przy pisaniu */
  const bledy: Bledy = proba ? { ...bledySerwera, ...sprawdz() } : bledySerwera;
  const pole =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setBledySerwera({});
    };

  const dalej = () => {
    if (!godzina || !dzien) return;
    setBlad("");
    const mial = !!karta.current?.contains(document.activeElement);
    void morf(
      karta.current,
      () => {
        setWidok("dane");
        if (mial) doFokusu.current = "#" + CSS.escape(`${id}-imie`);
      },
      { naGore: true },
    );
  };

  const wroc = (fokus = true) => {
    void morf(karta.current, () => {
      setWidok("form");
      if (fokus) doFokusu.current = ".wz-godz [aria-pressed=true], .wz-godz button:not(:disabled)";
    });
  };

  /** Świeże wolne terminy salonu z serwera (po 409 albo dla czatu) */
  const odswiezSalon = async (sal: SalonId) => {
    try {
      const r = await api<OdpowiedzWolne>(`/api/wizyty/wolne?salon=${sal}&od=${kal.jutro}&dni=130`);
      setKal((k) => ({ ...k, salony: { ...k.salony, [sal]: { od: kal.jutro, dni: r.dni.map(kodDnia) } } }));
    } catch {
      /* zostaje stary kalendarz; serwer i tak pilnuje zajętych terminów */
    }
  };

  const zajmijLokalnie = (sal: SalonId, data: string, g: string) =>
    setKal((k) => {
      const ks = k.salony[sal];
      const i = roznicaDni(ks.od, data);
      const d = zKalendarza(ks, data);
      if (!d.otwarte) return k;
      const dni = [...ks.dni];
      dni[i] = kodDnia({ ...d, godziny: d.godziny.map((q) => (q.g === g ? { ...q, wolne: false } : q)) });
      return { ...k, salony: { ...k.salony, [sal]: { ...ks, dni } } };
    });

  const potwierdz = async (e: FormEvent) => {
    e.preventDefault();
    if (wysyla || !dzien || !godzina) return;
    setProba(true);
    const b = sprawdz();
    setBledySerwera({});
    setBlad("");
    const pierwszy = (["imie", "telefon", "email", "zgoda"] as const).find((k) => b[k]);
    if (pierwszy) {
      karta.current?.querySelector<HTMLElement>(`[name="${pierwszy}"]`)?.focus();
      return;
    }
    setWysyla(true);
    if (!klucz.current) klucz.current = nowyKlucz();
    try {
      const r = await api<{ wizyta: { id: string; salon: SalonId; data: string; godzina: string; usluga: UslugaId } }>("/api/wizyty", {
        dane: {
          salon,
          data: dzien,
          godzina,
          usluga,
          imie: imie.trim(),
          telefon: telefon.trim(),
          email: email.trim() || undefined,
          oprawkaId: oprawka ?? undefined,
          zgodaKontakt: true,
          jezyk,
          klucz: klucz.current,
        },
      });
      klucz.current = "";
      const w = r.wizyta;
      zajmijLokalnie(w.salon, w.data, w.godzina);
      szyna.emit("dane:zmiana", { kolekcja: "wizyty" });
      const mial = !!karta.current?.contains(document.activeElement);
      await morf(
        karta.current,
        () => {
          setOstatnia({ id: w.id, salon: w.salon, data: w.data, godzina: w.godzina, usluga, oprawka });
          setWidok("ok");
          setGodzina(null);
          setKalOn(false);
          setProba(false);
          setBledySerwera({});
          setZgoda(false);
          if (mial) doFokusu.current = ".wz-ok .stan";
        },
        { naGore: true },
      );
    } catch (err) {
      if (err instanceof BladZapytania) {
        if (err.status === 409) {
          klucz.current = "";
          await odswiezSalon(salon);
          setGodzina(null);
          setKomunikat(s.zajety);
          wroc(true);
        } else if (err.pola && Object.keys(err.pola).length) {
          const p = err.pola,
            nb: Bledy = {};
          if (p.imie) nb.imie = s.bledy.imie;
          if (p.telefon) nb.telefon = s.bledy.telefonZly;
          if (p.email) nb.email = s.bledy.email;
          if (p.zgodaKontakt) nb.zgoda = s.bledy.zgoda;
          setBledySerwera(nb);
          setBlad(Object.keys(nb).length ? "" : jezyk === "pl" ? err.blad : S.ogolne.blad);
        } else setBlad(err.status === 0 ? S.ogolne.siec : err.status === 429 ? S.ogolne.zaDuzo : jezyk === "pl" ? err.blad : S.ogolne.blad);
      } else setBlad(S.ogolne.blad);
    } finally {
      setWysyla(false);
    }
  };

  const kolejna = () => {
    void morf(karta.current, () => {
      setWidok("form");
      setOprawka(null);
      doFokusu.current = ".wz-uslugi button";
    });
  };

  const doKalendarza = () => {
    if (!ostatnia) return;
    const sal = salony.find((x) => x.id === ostatnia.salon);
    const blob = new Blob([plikIcs(ostatnia, sal, tekst(NAZWY_USLUG[ostatnia.usluga], jezyk), s.icsOpis)], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `wizyta-${ostatnia.data}.ics`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  /* ---------- API dla czatu i reszty strony ---------- */
  const stan = useRef({ widok, kal, oprawki, sw, jezyk });
  useEffect(() => {
    stan.current = { widok, kal, oprawki, sw, jezyk };
  });

  useEffect(() => {
    const aktywny = () => {
      const a = document.activeElement;
      return a && a !== document.body && a instanceof HTMLElement && a.offsetWidth ? a : null;
    };
    const prefill = (o: Partial<Zdarzenia["wizyta:pokaz"]>) => {
      const { oprawki: op } = stan.current;
      if (o.salon && (SALONY as readonly string[]).includes(o.salon)) setSalon(o.salon);
      if (czyUsluga(o.usluga)) setUsluga(o.usluga);
      else if (o.oprawka) setUsluga("przymiarka");
      if (o.oprawka !== undefined) setOprawka(o.oprawka && op.some((x) => x.id === o.oprawka) ? o.oprawka : null);
      if (o.data && /^\d{4}-\d{2}-\d{2}$/.test(o.data)) {
        setWybranyDzien(o.data);
        setMies(o.data.slice(0, 8) + "01");
      }
      const g = normGodzina(o.godzina);
      if (g) setGodzina(g);
      setKomunikat("");
    };
    const pokaz = (o: Zdarzenia["wizyta:pokaz"] = {}) => {
      prefill(o);
      if (stan.current.widok === "ok") setWidok("form");
      const zrodlo = o.zrodlo ?? aktywny();
      const sekcja = document.getElementById("wizyta");
      const r = sekcja?.getBoundingClientRect();
      const blisko = !!r && r.top < innerHeight * 0.6 && r.bottom > innerHeight * 0.4;
      skocz("wizyta", blisko ? {} : { etykieta: stan.current.sw.sekcje.wizyta, zrodlo });
    };
    const pobierzDni = async (sal: SalonId, od?: string, dni = 130) =>
      (await api<OdpowiedzWolne>(`/api/wizyty/wolne?salon=${sal}${od ? `&od=${od}` : ""}&dni=${dni}`)).dni;
    const wolneGodziny = async (sal: SalonId, data: string) => {
      const d = (await pobierzDni(sal, data, 1))[0];
      return d && d.data === data ? d.godziny.filter((q) => q.wolne).map((q) => q.g) : [];
    };
    const odpisz = szyna.on("wizyta:pokaz", (o) => pokaz(o));
    const wyrejestruj = zarejestruj("wizyta", {
      pokaz,
      wolne: wolneGodziny,
      wolneGodziny,
      wolneDni: async (sal, od, ile = 6) =>
        (await pobierzDni(sal, od))
          .filter((d) => d.otwarte && d.godziny.some((q) => q.wolne))
          .slice(0, Math.max(1, Math.min(60, ile)))
          .map((d) => d.data),
      async zarezerwuj(o) {
        const g = normGodzina(o.godzina);
        const u: UslugaStrony = czyUsluga(o.usluga) ? o.usluga : o.oprawka ? "przymiarka" : "badanie";
        if (!g) return { ok: false, opis: "Podaj godzinę, na przykład 10:30." };
        let wolne: string[] = [];
        try {
          wolne = await wolneGodziny(o.salon, o.data);
        } catch {
          return { ok: false, opis: "Nie udało się sprawdzić wolnych godzin. Spróbuj jeszcze raz." };
        }
        if (!wolne.includes(g)) {
          return {
            ok: false,
            opis: wolne.length ? `${g} nie jest wolna. Wolne tego dnia: ${wolne.join(", ")}.` : "Tego dnia nie ma wolnych godzin albo salon jest zamknięty.",
          };
        }
        if (o.imie && o.telefon && o.zgodaKontakt === true) {
          try {
            const r = await api<{ wizyta: { id: string; salon: SalonId; data: string; godzina: string; usluga: UslugaId } }>("/api/wizyty", {
              dane: {
                salon: o.salon,
                data: o.data,
                godzina: g,
                usluga: u,
                imie: o.imie,
                telefon: o.telefon,
                email: o.email || undefined,
                oprawkaId: o.oprawka,
                zgodaKontakt: true,
                jezyk: stan.current.jezyk,
                zrodlo: "czat",
                klucz: nowyKlucz(),
              },
            });
            zajmijLokalnie(r.wizyta.salon, r.wizyta.data, r.wizyta.godzina);
            szyna.emit("dane:zmiana", { kolekcja: "wizyty" });
            return { ok: true, opis: `Zapisane: ${r.wizyta.data}, ${r.wizyta.godzina}, ${NAZWY_USLUG[u].pl}.`, wizyta: r.wizyta };
          } catch (e) {
            return { ok: false, opis: e instanceof BladZapytania ? e.blad : "Nie udało się zapisać wizyty." };
          }
        }
        prefill({ salon: o.salon, usluga: u, oprawka: o.oprawka, data: o.data, godzina: g });
        setWidok("dane");
        skocz("wizyta", { etykieta: stan.current.sw.sekcje.wizyta });
        return { ok: false, opis: "Termin jest wpisany w formularz na stronie. Zostało podać imię i telefon i potwierdzić wizytę." };
      },
    });
    return () => {
      odpisz();
      wyrejestruj();
    };
  }, []);

  /* ---------- widoki ---------- */
  const uslugi = USLUGI_NA_STRONIE.map((u) => ({ u, n: tekst(NAZWY_USLUG[u], jezyk) }));
  const nazwaUslugi = tekst(NAZWY_USLUG[usluga], jezyk);

  const formularz = (
    <>
      <Zakladki
        etykieta={s.salon}
        opcje={salony.map((x) => ({ wartosc: x.id, etykieta: x.miasto }))}
        wartosc={salon}
        onZmiana={zmienSalon}
        rozciagnij
      />
      <div className="wz-krok">
        <p id={`${id}-po`}>{s.po}</p>
        <div className="wz-uslugi" role="group" aria-labelledby={`${id}-po`}>
          {uslugi.map(({ u, n }) => (
            <button key={u} type="button" className="wz-kafel sq" aria-pressed={usluga === u} onClick={() => setUsluga(u)}>
              {n}
            </button>
          ))}
        </div>
      </div>
      {opr && (
        <div className="wz-krok">
          <p>{s.przymiarka}</p>
          <div className="wz-oprawka sq">
            <span className="wz-oprawka-foto sq">
              <Image src={zdjecieKafla(opr)} alt="" width={176} height={132} sizes="88px" />
            </span>
            <span>
              <b>{opr.nazwa}</b>
              <small>{opr.stan[salon] > 0 ? opr.linia : s.oprawkaPrzywieziemy}</small>
            </span>
            <button
              type="button"
              className="wz-x"
              aria-label={s.usunOprawke(opr.nazwa)}
              onClick={() => {
                zapamietaj();
                setOprawka(null);
                doFokusu.current = ".wz-uslugi [aria-pressed=true]";
              }}
            >
              <Ikona nazwa="x" />
            </button>
          </div>
        </div>
      )}
      <div className="wz-krok">
        <div className="wz-glowa">
          <p id={`${id}-kiedy`}>{s.kiedy}</p>
          <button type="button" className="wz-kal-x" aria-expanded={kalOn} aria-controls="wz-kal" onClick={() => przelaczKal(!kalOn)}>
            <Ikona nazwa="kalendarz" />
            <ZmienTekst tekst={kalOn ? s.zwin : s.kalendarz} />
          </button>
        </div>
        <div ref={dniBox} className="wz-dni" role="group" aria-labelledby={`${id}-kiedy`} hidden={kalOn}>
          {szybkie.length ? (
            szybkie.map((k) => (
              <button key={k} type="button" className="wz-kafel sq" data-k={k} aria-label={dataDluga(k, jezyk)} aria-pressed={k === dzien} onClick={() => wybierzDzien(k, false)}>
                <small>{dzienKrotki(k, jezyk)}</small>
                <span>{dzienMiesiac(k)}</span>
              </button>
            ))
          ) : (
            <p className="wz-pusto cicho">{s.brakDni}</p>
          )}
        </div>
        <Kalendarz
          ref={kalBox}
          ukryty={!kalOn}
          jezyk={jezyk}
          s={s}
          kal={kS}
          klucz={`${salon}|${mies}`}
          opcje={opSiatki}
          mies={mies}
          minMies={minMies}
          maxMies={maxMies}
          dzis={kal.dzis}
          jutro={kal.jutro}
          granica={kal.granica}
          wybrany={dzien}
          fokus={fokusDnia}
          onMiesiac={zmienMiesiac}
          onWybierz={(d) => wybierzDzien(d, true)}
          onFokus={fokusKal}
          onZamknij={() => przelaczKal(false)}
        />
      </div>
      <div className="wz-krok">
        <p id={`${id}-ktora`} className="wz-ktora">
          {s.ktora} <ZmienTekst className="wz-dzien" tekst={dzien ? dataDluga(dzien, jezyk) : ""} />
        </p>
        {komunikat && (
          <p className="komunikat-bledu wz-blad-ogolny" role="alert" style={{ marginBottom: 12 }}>
            {komunikat}
          </p>
        )}
        <div ref={godzBox} className="wz-godz" role="group" aria-labelledby={`${id}-ktora`}>
          {sloty.some((q) => q.wolne) ? (
            sloty.map((q) => (
              <button
                key={q.g}
                type="button"
                className="wz-kafel sq"
                data-g={q.g}
                disabled={!q.wolne}
                aria-label={q.wolne ? undefined : `${q.g}, ${s.zajete}`}
                aria-pressed={q.g === godzina}
                onClick={() => {
                  setKomunikat("");
                  setGodzina(q.g);
                }}
              >
                {q.g}
              </button>
            ))
          ) : (
            <p className="wz-pusto cicho">{s.brak}</p>
          )}
        </div>
      </div>
      <Przycisk ref={odslaniaj} wariant="ciemny" className="wz-akcja" disabled={!godzina} onClick={dalej}>
        <ZmienTekst tekst={godzina ? s.umow(godzina) : s.wybierz} />
      </Przycisk>
    </>
  );

  const dane = dzien && godzina && (
    <form onSubmit={potwierdz} noValidate aria-label={s.twojTermin}>
      <div className="wz-termin sq">
        <b className="tab">{godzina}</b>
        <div>
          <p>
            {dataDlugaWielka(dzien, jezyk)}, {salonInfo?.miasto}
          </p>
          <p>
            {nazwaUslugi}
            {opr ? `, ${opr.nazwa}` : ""}
          </p>
        </div>
        <button type="button" className="wz-zmien" onClick={() => wroc(true)}>
          {s.zmien}
        </button>
      </div>
      <div className="wz-pola">
        <div className="wz-dwa">
          <Pole
            id={`${id}-imie`}
            nazwa="imie"
            etykieta={s.imie}
            wartosc={imie}
            onZmiana={pole(setImie)}
            blad={bledy.imie}
            autoComplete="name"
            wymagane
            poleRef={imieRef}
            maks={120}
          />
          <Pole
            id={`${id}-tel`}
            nazwa="telefon"
            etykieta={s.telefon}
            wartosc={telefon}
            onZmiana={pole(setTelefon)}
            blad={bledy.telefon}
            typ="tel"
            inputMode="tel"
            autoComplete="tel"
            wymagane
            maks={30}
          />
        </div>
        <Pole
          id={`${id}-email`}
          nazwa="email"
          etykieta={s.email}
          dopisek={s.opcjonalnie}
          wartosc={email}
          onZmiana={pole(setEmail)}
          blad={bledy.email}
          typ="email"
          inputMode="email"
          autoComplete="email"
        />
        <Zgoda id={`${id}-zgoda`} nazwa="zgoda" zaznaczona={zgoda} onZmiana={pole(setZgoda)} blad={bledy.zgoda}>
          {s.zgoda}
        </Zgoda>
        <p className="maly cicho wz-bez-zdrowia">{s.bezZdrowia}</p>
      </div>
      <p className="komunikat-bledu wz-blad-ogolny" role="alert">
        {blad}
      </p>
      <Przycisk ref={odslaniaj} type="submit" wariant="ciemny" className="wz-akcja" aria-disabled={wysyla || undefined}>
        <ZmienTekst tekst={wysyla ? s.zapisuje : s.potwierdz(godzina)} />
      </Przycisk>
    </form>
  );

  const ok = ostatnia && (
    <div className="wz-ok">
      <p className="stan" tabIndex={-1}>
        {s.ok}
      </p>
      <div className="tab wz-ok-g">{ostatnia.godzina}</div>
      <p className="lead">
        {dataDlugaWielka(ostatnia.data, jezyk)}
        <br />
        {salony.find((x) => x.id === ostatnia.salon)?.nazwa}{" "}
        <span className="razem">{tekst(salony.find((x) => x.id === ostatnia.salon)?.miastoMiejscownik ?? { pl: "", en: "", it: "" }, jezyk)}</span>
        <br />
        {tekst(NAZWY_USLUG[ostatnia.usluga], jezyk)}
        {ostatnia.oprawka ? `, ${oprawki.find((o) => o.id === ostatnia.oprawka)?.nazwa ?? ""}` : ""}
      </p>
      <p className="maly cicho">
        {s.zmiana}{" "}
        {(() => {
          const t = salony.find((x) => x.id === ostatnia.salon)?.telefon;
          return t ? (
            <a href={telHref(t)} className="razem">
              {t}
            </a>
          ) : null;
        })()}
      </p>
      <div className="wz-ok-b">
        <Przycisk wariant="ciemny" onClick={doKalendarza} ikonaPrzed={<Ikona nazwa="kalendarz" />}>
          {s.doKalendarza}
        </Przycisk>
        <Przycisk onClick={kolejna}>{s.kolejna}</Przycisk>
      </div>
    </div>
  );

  return (
    <div ref={karta} className="glass solid wz-karta" id="rez">
      <WarstwySzkla />
      <div ref={tresc} className="wz-tresc" key={widok}>
        {widok === "form" ? formularz : widok === "dane" ? (dane ?? formularz) : (ok ?? formularz)}
      </div>
    </div>
  );
}
