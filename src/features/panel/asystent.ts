"use client";

import { rejestr, type NarzedzieAsystenta } from "@/lib/szyna";
import { clamp } from "@/lib/ruch";
import { dodajDni, dzienTygodnia, minuty } from "@/lib/czas";
import { NAZWY_OBSZAROW, OBSZARY, OPIS_ROL, ROLE, type Rola, type SalonId } from "@/lib/typy-wspolne";
import type { Wizyta } from "@/server/typy";
import { BladZapytania } from "@/lib/api";
import { automat, domow, odwolaj, przesun, ustawienia, zatwierdzHurt, zatwierdzWszystkie, rezStatus } from "./akcje";
import { tgAkcja, tgM } from "./dane-zdalne";
import { bo, telNorm } from "./import";
import { czekajace, magazynAlarm, opisHurt, opisRez, stanW, usluga, wizytyDnia } from "./liczby";
import type { Sterownik } from "./sterownik";
import { NAZWY_ZAKLADEK, ZAKLADKI, czyZakladka, type Zakladka } from "./typy";
import { AKTYWNA, NAZWA_SALONU, dlugi, dzienTxt, wPolsce } from "./wspolne";
import { sloty, wolny } from "./widoki/wizyty";
import { wyniki } from "./widoki/szukaj";

/*
 * Asystent AI w rogu panelu. Czat (rejestr.czat.zamontujWPanelu) dostaje narzędzia tego ekranu: każde robi to samo,
 * co przycisk w panelu (te same akcje sterownika, te same uprawnienia na serwerze), a cel() wskazuje kontrolkę,
 * którą kursor-duch pokazuje przy "pokaż mi jak". Kontekst dla modelu nie zawiera danych o wzroku ani kontaktów klientów.
 */
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const wNorm = (g: unknown) => {
  const m = /(\d{1,2})[:.]?(\d{2})?/.exec(str(g));
  return m ? `${+m[1]}:${m[2] || "00"}` : null;
};
const salonZ = (v: unknown): SalonId | null => {
  const x = bo(v);
  return /biel|wapien/.test(x) ? "wapienica" : /skocz/.test(x) ? "skoczow" : null;
};
const tak = (v: unknown) => (typeof v === "boolean" ? v : /^(tak|t|1|on|wlacz|true|yes|y)/.test(bo(v).trim()));
const krotko = (imie: string) => imie.replace(/^(\S+)\s+(\S).*$/, "$1 $2.");

function dzienZ(t: unknown, dzis: string): string | null {
  const x = bo(t).trim();
  if (!x || /dzis|dzisiaj|today/.test(x)) return dzis;
  if (/pojutrze/.test(x)) return dodajDni(dzis, 2);
  if (/jutro|tomorrow/.test(x)) return dodajDni(dzis, 1);
  if (/^\d{4}-\d\d-\d\d$/.test(x)) return x;
  const m = /(\d{1,2})\.(\d{1,2})/.exec(x);
  if (m) {
    const rok = +dzis.slice(0, 4);
    const k = `${rok}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    return k < dzis ? `${rok + 1}${k.slice(4)}` : k;
  }
  const i = ["pon", "wt", "sr", "czw", "pia", "sob", "niedz"].findIndex((p) => x.startsWith(p));
  if (i >= 0) for (let k = 0; k < 8; k++) if (dzienTygodnia(dodajDni(dzis, k)) === i + 1) return dodajDni(dzis, k);
  return null;
}

export function zamontujAsystenta(s: Sterownik, el: HTMLElement): () => void {
  const W = () => s.el.widok;
  const $ = (sel: string) => W()?.querySelector(sel) ?? null;
  const dzis = () => s.dzis();
  const pokazZak = (z: Zakladka) => {
    const u = s.get().ui;
    if (u.zak !== z || u.q) s.idz(z);
  };
  const navBtn = (z: string) => s.el.nav?.querySelector(`[data-z="${z}"]`) ?? null;
  const bladZ = (e: unknown) => ({ blad: e instanceof BladZapytania ? e.blad : "Nie udało się." });

  const znajdzWiz = (kto: unknown, g?: unknown): Wizyta[] => {
    const q = bo(kto).replace(/\./g, "").trim().split(/\s+/).filter(Boolean);
    let L = (s.get().stan.wizyty ?? []).filter((w) => {
      if (!AKTYWNA(w.status) || w.data < dzis()) return false;
      const n = bo(w.imie).replace(/\./g, "").split(/\s+/);
      return q.every((t) => n.some((x) => x.startsWith(t) || t.startsWith(x)));
    });
    const gg = g ? wNorm(g) : null;
    if (gg) {
      const f = L.filter((w) => w.godzina === gg);
      if (f.length) L = f;
    }
    return L.sort((a, b) => a.data.localeCompare(b.data) || minuty(a.godzina) - minuty(b.godzina));
  };
  const opisW = (w: Wizyta) => `${krotko(w.imie)} ${w.godzina} ${dzienTxt(w.data, dzis())}, ${NAZWA_SALONU[w.salon]}`;
  const naWizyte = (w: Wizyta) => {
    const u = s.get().ui;
    if (u.zak !== "wizyty" || u.dz !== w.data || u.q || u.sal !== "oba") s.idz("wizyty", { dz: w.data, ui: { sal: "oba" } });
  };
  const znajdzOpr = (n: unknown) => {
    const q = bo(n).trim(),
      L = (s.get().stan.oprawki ?? []).filter((o) => o.aktywna);
    return L.find((o) => o.id === n) ?? L.find((o) => bo(o.nazwa) === q) ?? L.find((o) => bo(o.nazwa).includes(q) || q.includes(bo(o.nazwa))) ?? L.find((o) => q.split(/\s+/).every((t) => bo(`${o.nazwa} ${o.linia}`).includes(t)));
  };

  const KLUCZE = ["raporty", "dni", "godziny", "statystyki", "mile", "jezyk", "auto", "zatwierdzanie", "minimum", "ile_domawiac", "sobota", "czat", "ciemny"];

  const N: Record<string, NarzedzieAsystenta> = {
    przejdz_do_zakladki: {
      opis: "Otwiera zakładkę panelu: pulpit, wizyty, magazyn, zamowienia, klienci, pracownicy, statystyki albo ustawienia.",
      parametry: { type: "object", properties: { zakladka: { type: "string", enum: [...ZAKLADKI] } }, required: ["zakladka"] },
      cel: (a) => navBtn(czyZakladka(a.zakladka) ? a.zakladka : "pulpit"),
      krok: (a) => `otwieram zakładkę ${czyZakladka(a.zakladka) ? NAZWY_ZAKLADEK[a.zakladka] : ""}`,
      wystarczy: true,
      wykonaj: (a) => {
        if (!czyZakladka(a.zakladka)) return { blad: "Nie ma takiej zakładki." };
        if (!s.idz(a.zakladka)) return { blad: "Do tej zakładki to konto nie ma dostępu." };
        return { ok: true, zakladka: NAZWY_ZAKLADEK[a.zakladka] };
      },
    },
    znajdz: {
      opis: "Szuka w całym panelu: klienci, wizyty, oprawki, zamówienia, pracownicy i ustawienia. Pokazuje wyniki w panelu.",
      parametry: { type: "object", properties: { fraza: { type: "string", description: "Nazwisko, telefon, nazwa oprawki, godzina albo słowo." } }, required: ["fraza"] },
      cel: () => s.el.szuk,
      krok: (a) => `wpisuję „${str(a.fraza)}” w szukanie`,
      wykonaj: (a) => {
        const f = str(a.fraza);
        s.szukaj(f);
        const d = s.dostepne();
        const r = wyniki(f, s.get().stan, dzis(), (z) => d.includes(z));
        /* klientów i pracowników podajemy skrótem (imię i inicjał), bez telefonów i e-maili */
        return {
          ile: r.length,
          wyniki: r.slice(0, 15).map((x) => ({ gdzie: NAZWY_ZAKLADEK[x.g], co: x.g === "klienci" || x.g === "pracownicy" ? krotko(x.t) : x.t, szczegoly: x.g === "klienci" || x.g === "pracownicy" ? undefined : x.s })),
        };
      },
    },
    dodaj_klienta: {
      opis: "Dodaje kartę klienta. Zgody zaznaczaj tylko, gdy użytkownik wprost je potwierdził. Nie przyjmuj danych o wzroku.",
      parametry: {
        type: "object",
        properties: {
          imie: { type: "string" },
          nazwisko: { type: "string" },
          telefon: { type: "string" },
          email: { type: "string" },
          salon: { type: "string", enum: ["Skoczów", "Bielsko-Biała"] },
          zgoda_kontakt: { type: "boolean" },
          zgoda_wzrok: { type: "boolean" },
          notatka: { type: "string" },
        },
        required: ["imie"],
      },
      cel: () => {
        pokazZak("klienci");
        return $('[data-asystent="dodaj-klienta"]');
      },
      krok: () => "dodaję klienta",
      wykonaj: async (a) => {
        if (!s.moze("klienci", "edytuje")) return { blad: "To konto nie może dodawać klientów." };
        const ja = s.get().stan.ja;
        const sal = salonZ(a.salon);
        const dane = {
          imie: str(a.imie).trim(),
          nazwisko: str(a.nazwisko).trim(),
          telefon: a.telefon ? (telNorm(a.telefon) ?? str(a.telefon)) : "",
          email: str(a.email).trim().toLowerCase(),
          salon: sal && ja.salony.includes(sal) ? sal : ja.salony[0],
          zgodaKontakt: a.zgoda_kontakt === true,
          zgodaWzrok: a.zgoda_wzrok === true,
          notatka: str(a.notatka).trim().slice(0, 500),
        };
        try {
          const r = await s.wyslij("/api/panel/klienci", { dane, kolekcja: "klienci", rzuc: true });
          const k = r?.stan.klienci?.find((x) => x.imie === dane.imie && x.nazwisko === dane.nazwisko);
          s.idz("klienci", { ui: { kf: "wszyscy" } });
          if (k) s.podswietl(`[data-k="k-${k.id}"]`);
          return { ok: true, klient: `${dane.imie} ${dane.nazwisko}`.trim() };
        } catch (e) {
          return bladZ(e);
        }
      },
    },
    dodaj_pracownika: {
      opis: "Dodaje konto pracownika z rolą i tworzy link zaproszenia (w demo bez wysyłki). Role: wlasciciel, optometrysta, sprzedawca, recepcja. Potrzebny e-mail.",
      parametry: {
        type: "object",
        properties: {
          imie: { type: "string", description: "Imię i nazwisko" },
          email: { type: "string" },
          rola: { type: "string", enum: [...ROLE] },
          salony: { type: "array", items: { type: "string", enum: ["Skoczów", "Bielsko-Biała"] } },
          dwuetapowe: { type: "boolean" },
        },
        required: ["imie", "email", "rola"],
      },
      cel: () => {
        pokazZak("pracownicy");
        return $('[data-asystent="dodaj-pracownika"]');
      },
      krok: (a) => `dodaję pracownika jako ${(OPIS_ROL[a.rola as Rola] ?? OPIS_ROL.sprzedawca).nazwa.toLowerCase()}`,
      wykonaj: async (a) => {
        if (!s.moze("pracownicy", "edytuje")) return { blad: "To konto nie może dodawać pracowników." };
        const ja = s.get().stan.ja;
        const rola: Rola = (ROLE as readonly string[]).includes(str(a.rola)) ? (a.rola as Rola) : "sprzedawca";
        const sal = Array.isArray(a.salony) ? [...new Set(a.salony.map(salonZ).filter((x): x is SalonId => !!x && ja.salony.includes(x)))] : ja.salony;
        const email = str(a.email).trim().toLowerCase();
        if (!email) return { blad: "Potrzebny jest e-mail pracownika, na niego pójdzie zaproszenie." };
        try {
          const r = await s.wyslij("/api/panel/pracownicy", { dane: { imie: str(a.imie).trim(), email, rola, salony: sal.length ? sal : ja.salony, dwuetapowe: a.dwuetapowe !== false }, kolekcja: "pracownicy", rzuc: true });
          const p = r?.stan.pracownicy?.find((x) => x.email === email);
          s.idz("pracownicy");
          if (p) s.podswietl(`[data-k="p-${p.id}"]`);
          return {
            ok: true,
            pracownik: str(a.imie).trim(),
            rola: OPIS_ROL[rola].nazwa,
            uprawnienia: p ? Object.fromEntries(OBSZARY.map((o) => [NAZWY_OBSZAROW[o], ["brak", "widzi", "edytuje"][p.prawa[o] ?? 0]])) : undefined,
          };
        } catch (e) {
          return bladZ(e);
        }
      },
    },
    zmien_ustawienie: {
      opis: 'Zmienia ustawienie panelu. Klucze: raporty, statystyki, mile, auto, zatwierdzanie, sobota, czat, ciemny (tak albo nie); dni (np. "pn, śr, pt" albo "codziennie"); godziny (np. "8:00, 18:00"); jezyk (pl, en, it); minimum i ile_domawiac (liczba).',
      parametry: { type: "object", properties: { klucz: { type: "string", enum: KLUCZE }, wartosc: { type: "string" } }, required: ["klucz", "wartosc"] },
      cel: (a) => {
        const k = str(a.klucz);
        if (["auto", "zatwierdzanie", "minimum", "ile_domawiac"].includes(k) && s.get().ui.zak === "magazyn") return $(`[data-asystent="ustawienie-${k}"]`);
        pokazZak("ustawienia");
        return $(`[data-asystent="ustawienie-${k}"]`) ?? $('[data-u="raporty"]');
      },
      krok: (a) => `zmieniam ustawienie ${str(a.klucz)}`,
      wykonaj: async (a) => {
        const k = str(a.klucz),
          v = a.wartosc;
        let r: unknown = null;
        if (k === "ciemny") {
          await s.motyw(tak(v));
          return { ok: true, ciemny: tak(v) };
        }
        if (["auto", "zatwierdzanie", "minimum", "ile_domawiac"].includes(k)) {
          if (!s.moze("magazyn", "edytuje")) return { blad: "To konto nie może zmieniać reguł magazynu." };
          if (!s.get().stan.automat) return { blad: "Magazyn jest niedostępny dla tego konta." };
          const n = parseInt(str(v), 10);
          const z = k === "auto" ? { wlaczony: tak(v) } : k === "zatwierdzanie" ? { zatwierdzanie: tak(v) } : k === "minimum" ? { prog: clamp(Number.isFinite(n) ? n : 2, 0, 10) } : { ilosc: clamp(Number.isFinite(n) ? n : 3, 1, 20) };
          r = await automat(s, z);
        } else {
          if (!s.moze("ustawienia", "edytuje")) return { blad: "To konto nie może zmieniać ustawień." };
          if (k === "sobota") r = await ustawienia(s, { sobotaSkoczow: tak(v) });
          else if (k === "czat") r = await ustawienia(s, { czatWlaczony: tak(v) });
          else if (k === "raporty" || k === "statystyki" || k === "mile") r = await ustawienia(s, { telegram: { [k]: tak(v) } });
          else if (k === "jezyk") {
            const j = bo(v).slice(0, 2);
            const jezyk = j === "en" || j === "an" ? "en" : j === "it" || j === "wl" ? "it" : "pl";
            r = await ustawienia(s, { telegram: { jezyk } });
          } else if (k === "dni") {
            const x = bo(v);
            const dni = /codzien|kazdy|wszystk/.test(x)
              ? [1, 2, 3, 4, 5, 6, 7]
              : /robocz|pon.*pia|pn.*pt/.test(x)
                ? [1, 2, 3, 4, 5]
                : [
                    ["pn", "pon"],
                    ["wt"],
                    ["sr"],
                    ["cz"],
                    ["pt", "pia"],
                    ["sb", "sob"],
                    ["nd", "niedz"],
                  ]
                    .map((p, i) => (x.split(/[\s,;]+/).some((t) => p.some((q) => t.startsWith(q))) ? i + 1 : 0))
                    .filter(Boolean);
            if (!dni.length) return { blad: "Nie rozumiem dni. Na przykład: pn, śr, pt." };
            r = await ustawienia(s, { telegram: { dni } });
          } else if (k === "godziny") {
            const godziny = [...new Set((str(v).match(/\d{1,2}(?::\d{2})?/g) ?? []).map((g) => wNorm(g)!).filter(Boolean).map((g) => g.padStart(5, "0")))].slice(0, 6);
            if (!godziny.length) return { blad: "Nie rozumiem godzin. Na przykład: 8:00, 18:00." };
            r = await ustawienia(s, { telegram: { godziny } });
          } else return { blad: "Nie znam takiego ustawienia.", klucze: KLUCZE };
        }
        if (!r) return { blad: "Serwer tego nie przyjął." };
        const el2 = $(`[data-asystent="ustawienie-${k}"]`);
        if (el2) s.podswietl(el2.closest(".pn-ust") ?? el2);
        const nu = s.get().stan;
        return { ok: true, raporty: { ...nu.ustawienia.telegram }, magazyn: nu.automat ?? undefined, sobota: nu.ustawienia.sobotaSkoczow, czat: nu.ustawienia.czatWlaczony };
      },
    },
    przesun_wizyte: {
      opis: "Przesuwa wizytę na inną godzinę albo dzień w tym samym salonie. Godziny w tygodniu: 9:00, 9:45, 10:30, 11:15, 12:00, 12:45, 13:30, 14:15, 15:00, 15:45.",
      parametry: {
        type: "object",
        properties: {
          kto: { type: "string", description: 'Imię albo nazwisko z wizyty, np. "Anna K."' },
          obecna_godzina: { type: "string" },
          nowa_godzina: { type: "string", description: "np. 11:15" },
          dzien: { type: "string", description: "dziś, jutro, nazwa dnia albo RRRR-MM-DD; puste = ten sam dzień" },
        },
        required: ["kto", "nowa_godzina"],
      },
      cel: (a) => {
        const w = znajdzWiz(a.kto, a.obecna_godzina)[0];
        if (!w) return null;
        naWizyte(w);
        return $(`[data-asystent="przesun-wizyte-${w.id}"]`);
      },
      krok: (a) => `przesuwam wizytę na ${wNorm(a.nowa_godzina) ?? str(a.nowa_godzina)}`,
      wykonaj: async (a) => {
        if (!s.moze("wizyty", "edytuje")) return { blad: "To konto nie może przesuwać wizyt." };
        const L = znajdzWiz(a.kto, a.obecna_godzina);
        if (!L.length) return { blad: `Nie widzę wizyty „${str(a.kto)}”.`, wizyty: (s.get().stan.wizyty ?? []).filter((w) => AKTYWNA(w.status) && w.data >= dzis()).slice(0, 20).map(opisW) };
        if (L.length > 1 && !a.obecna_godzina && new Set(L.map((w) => w.imie)).size > 1) return { blad: "Pasuje kilka wizyt. Podaj obecną godzinę.", wizyty: L.map(opisW) };
        const w = L[0],
          p = wPolsce(Date.now()),
          k = a.dzien ? dzienZ(a.dzien, p.data) : w.data,
          g = wNorm(a.nowa_godzina);
        if (!k) return { blad: "Nie rozumiem dnia." };
        const st = s.get().stan;
        if (!g || !wolny(st, k, g, w.salon, w.id, p.data, p.min))
          return { blad: `${g ?? str(a.nowa_godzina)} w salonie ${NAZWA_SALONU[w.salon]} nie jest wolna.`, wolne: sloty(st, w.salon, k).filter((x) => wolny(st, k, x, w.salon, w.id, p.data, p.min)) };
        const r = await przesun(s, w, k, g);
        if (!r) return { blad: "Serwer nie przyjął zmiany." };
        s.idz("wizyty", { dz: k, ui: { sal: "oba" } });
        s.podswietl(`[data-k="w${w.id}"]`);
        return { ok: true, wizyta: `${krotko(w.imie)}, ${dzienTxt(k, p.data)}, ${g}, ${NAZWA_SALONU[w.salon]}`, cofniecie: "przycisk Cofnij w panelu" };
      },
    },
    odwolaj_wizyte: {
      opis: "Odwołuje wizytę. W panelu da się to cofnąć przyciskiem Cofnij.",
      parametry: { type: "object", properties: { kto: { type: "string" }, godzina: { type: "string" } }, required: ["kto"] },
      cel: (a) => {
        const w = znajdzWiz(a.kto, a.godzina)[0];
        if (!w) return null;
        naWizyte(w);
        return $(`[data-asystent="odwolaj-wizyte-${w.id}"]`);
      },
      krok: () => "odwołuję wizytę",
      wykonaj: async (a) => {
        if (!s.moze("wizyty", "edytuje")) return { blad: "To konto nie może odwoływać wizyt." };
        const L = znajdzWiz(a.kto, a.godzina);
        if (!L.length) return { blad: `Nie widzę wizyty „${str(a.kto)}”.` };
        if (L.length > 1 && !a.godzina) return { blad: "Pasuje kilka wizyt. Podaj godzinę.", wizyty: L.map(opisW) };
        const w = L[0];
        const r = await odwolaj(s, w, $(`[data-k="w${w.id}"]`) as HTMLElement | null);
        return r ? { ok: true, odwolana: opisW(w), cofniecie: "przycisk Cofnij w panelu" } : { blad: "Serwer nie przyjął zmiany." };
      },
    },
    zatwierdz_zamowienie: {
      opis: "Zatwierdza zamówienie u dostawcy czekające na zgodę albo potwierdza nową rezerwację klienta. Podaj fragment nazwy albo wszystkie=true (tylko zamówienia u dostawców).",
      parametry: { type: "object", properties: { co: { type: "string" }, wszystkie: { type: "boolean" } } },
      cel: (a) => {
        s.idz("zamowienia", { ui: { zf: "czekaja" } });
        const c = czekajace(s.get().stan);
        if (a.wszystkie) return $('[data-asystent="zatwierdz-wszystkie"]') ?? $("[data-zatwierdz]");
        const q = bo(a.co);
        const h = q ? c.hurt.find((x) => bo(opisHurt(x)).includes(q)) : c.hurt[0];
        const r = q ? c.rezerwacje.find((x) => bo(`${x.numer} ${opisRez(x)}`).includes(q)) : c.rezerwacje[0];
        const id = h?.id ?? r?.id;
        return id ? $(`[data-asystent="zatwierdz-${id}"]`) : null;
      },
      krok: () => "zatwierdzam zamówienie",
      wykonaj: async (a) => {
        if (!s.moze("zamowienia", "edytuje")) return { blad: "To konto nie może zatwierdzać zamówień." };
        const c = czekajace(s.get().stan);
        if (!c.hurt.length && !c.rezerwacje.length) return { blad: "Nic nie czeka na zgodę." };
        if (a.wszystkie) {
          if (!c.hurt.length) return { blad: "Żadne zamówienie u dostawcy nie czeka." };
          const r = await zatwierdzWszystkie(s);
          return r ? { ok: true, zatwierdzone: c.hurt.map(opisHurt) } : { blad: "Serwer nie przyjął zmiany." };
        }
        const q = bo(a.co);
        const h = q ? c.hurt.find((x) => bo(opisHurt(x)).includes(q)) : c.hurt.length === 1 && !c.rezerwacje.length ? c.hurt[0] : null;
        if (h) {
          const r = await zatwierdzHurt(s, h, $(`[data-k="h-${h.id}"]`) as HTMLElement | null);
          return r ? { ok: true, zatwierdzone: opisHurt(h) } : { blad: "Serwer nie przyjął zmiany." };
        }
        const rz = q ? c.rezerwacje.find((x) => bo(`${x.numer} ${opisRez(x)}`).includes(q)) : c.rezerwacje.length === 1 && !c.hurt.length ? c.rezerwacje[0] : null;
        if (rz) {
          const r = await rezStatus(s, rz, "potwierdzone");
          return r ? { ok: true, potwierdzona: `${rz.numer}: ${opisRez(rz)}` } : { blad: "Serwer nie przyjął zmiany." };
        }
        return { blad: "Które zamówienie?", czekaja: [...c.hurt.map(opisHurt), ...c.rezerwacje.map((x) => `${x.numer}: ${opisRez(x)}`)] };
      },
    },
    domow_oprawki: {
      opis: "Zamawia oprawki u dostawcy od razu (do salonu wybranego w zakładce Magazyn).",
      parametry: { type: "object", properties: { nazwa: { type: "string" }, ile: { type: "integer", minimum: 1, maximum: 20 }, salon: { type: "string", enum: ["Skoczów", "Bielsko-Biała"] } }, required: ["nazwa"] },
      cel: (a) => {
        const o = znajdzOpr(a.nazwa);
        s.idz("magazyn", { ui: { mf: "wszystkie" } });
        return o ? $(`[data-asystent="domow-${o.id}"]`) : null;
      },
      krok: (a) => `domawiam ${str(a.nazwa)}`,
      wykonaj: async (a) => {
        if (!s.moze("magazyn", "edytuje")) return { blad: "To konto nie może zamawiać towaru." };
        const o = znajdzOpr(a.nazwa);
        if (!o) return { blad: `Nie ma oprawki „${str(a.nazwa)}”.`, oprawki: (s.get().stan.oprawki ?? []).map((x) => x.nazwa) };
        const st = s.get();
        const sal = salonZ(a.salon);
        const salon = sal && st.stan.ja.salony.includes(sal) ? sal : st.stan.ja.salony.includes(st.ui.msal) ? st.ui.msal : st.stan.ja.salony[0];
        const ile = clamp(Number(a.ile) || st.stan.automat?.ilosc || 3, 1, 20);
        const r = await domow(s, "oprawka", o.id, salon, ile);
        if (!r) return { blad: "Serwer nie przyjął zamówienia." };
        s.podswietl(`[data-k="o-${o.id}"]`);
        return { ok: true, zamowione: `${ile} × ${o.nazwa}`, salon: NAZWA_SALONU[salon], stan_teraz: stanW(o.stan, salon) };
      },
    },
    wyslij_raport_telegram: {
      opis: "Wysyła próbny raport dnia na Telegram teraz (tylko do sparowanego czatu właściciela).",
      parametry: { type: "object", properties: {} },
      cel: () => {
        pokazZak("ustawienia");
        return $('[data-asystent="wyslij-raport"]') ?? $("#pn-tg");
      },
      krok: () => "wysyłam raport na Telegram",
      wykonaj: async () => {
        if (!s.moze("ustawienia", "edytuje")) return { blad: "To konto nie wysyła raportów." };
        return tgAkcja("test");
      },
    },
  };

  /* kontekst dla modelu: liczby i godziny, klienci tylko imieniem i inicjałem, bez kontaktów i bez danych o wzroku */
  const kontekst = () => {
    const st = s.get().stan,
      ui = s.get().ui,
      p = wPolsce(Date.now());
    const dz = st.wizyty ? wizytyDnia(st, p.data) : [];
    const dal = (st.wizyty ?? []).filter((w) => AKTYWNA(w.status) && w.data > p.data).sort((a, b) => a.data.localeCompare(b.data) || minuty(a.godzina) - minuty(b.godzina));
    const t = st.ustawienia.telegram;
    const tg = tgM.pobierz().stan;
    const L = [
      `Panel salonu Optyka Dobner. Dziś: ${dlugi(p.data)}, ${String(Math.floor(p.min / 60)).padStart(2, "0")}:${String(p.min % 60).padStart(2, "0")}. Otwarta zakładka: ${NAZWY_ZAKLADEK[ui.zak]}. Użytkownik: ${OPIS_ROL[st.ja.rola].nazwa}, salony: ${st.ja.salony.map((x) => NAZWA_SALONU[x]).join(", ")}.`,
      `Dostępne zakładki: ${s
        .dostepne()
        .map((z) => NAZWY_ZAKLADEK[z])
        .join(", ")}.`,
    ];
    if (st.wizyty) {
      L.push(`Wizyty dziś (${dz.length}): ${dz.map((w) => `${w.godzina} ${krotko(w.imie)}, ${usluga(w)}, ${NAZWA_SALONU[w.salon]}`).join("; ") || "brak"}.`);
      L.push(`Kolejne wizyty: ${dal.slice(0, 12).map((w) => `${dzienTxt(w.data, p.data)} ${w.godzina} ${krotko(w.imie)}, ${NAZWA_SALONU[w.salon]}`).join("; ") || "brak"}.`);
    }
    if (st.oprawki && st.automat) {
      const m = magazynAlarm(st);
      L.push(`Magazyn: automat ${st.automat.wlaczony ? "włączony" : "wyłączony"}, próg ${st.automat.prog}, domawiamy po ${st.automat.ilosc}. Kończy się: ${m.malo.map((o) => o.nazwa).join(", ") || "nic"}. Brak na półce: ${m.brak.map((o) => o.nazwa).join(", ") || "nic"}.`);
    }
    if (st.rezerwacje) {
      const c = czekajace(st);
      L.push(`Czeka na zgodę: ${[...c.hurt.map(opisHurt), ...c.rezerwacje.map((r) => `rezerwacja ${r.numer}: ${opisRez(r)}`)].join("; ") || "nic"}. Nowe pytania ze strony: ${c.zapytania.length}.`);
    }
    if (st.klienci) L.push(`Klienci: ${st.klienci.length} kart, bez zgody na kontakt ${st.klienci.filter((k) => !k.zgody.kontakt.zgoda).length}. Danych osobowych klientów tu nie ma, do szukania jest narzędzie znajdz.`);
    if (st.pracownicy) L.push(`Pracownicy: ${st.pracownicy.map((x) => `${x.id === st.ja.id ? "użytkownik" : krotko(`${x.imie} ${x.nazwisko}`)} jako ${OPIS_ROL[x.rola].nazwa}`).join(", ")}.`);
    L.push(
      `Raporty Telegram: ${t.raporty ? "włączone" : "wyłączone"}, dni ${t.dni.map((d) => ["pn", "wt", "śr", "czw", "pt", "sob", "nd"][d - 1]).join(", ")}, godziny ${t.godziny.join(", ")}, statystyki ${t.statystyki ? "tak" : "nie"}, coś miłego ${t.mile ? "tak" : "nie"}, język ${t.jezyk}. Bot ${tg ? (tg.polaczony ? "połączony" : "niepołączony") : "nieznany stan"}.`,
    );
    L.push(`Sobota w Skoczowie: ${st.ustawienia.sobotaSkoczow ? "otwarte 9:00 do 13:00" : "zamknięte"}. Bielsko-Biała w soboty zamknięte.`);
    return L.join("\n");
  };

  let odmontuj: (() => void) | null = null;
  let zywy = true;
  const montuj = () => {
    const f = rejestr.czat?.zamontujWPanelu;
    if (!zywy || odmontuj || !f) return !!odmontuj;
    try {
      odmontuj = f(el, { narzedzia: N, kontekst });
    } catch {
      odmontuj = null;
    }
    return !!odmontuj;
  };
  /* czat może zarejestrować się później niż panel: czekamy na niego */
  let t = 0;
  if (!montuj()) t = window.setInterval(() => montuj() && clearInterval(t), 600);
  return () => {
    zywy = false;
    clearInterval(t);
    odmontuj?.();
    odmontuj = null;
  };
}
