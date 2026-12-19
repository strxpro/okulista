import "server-only";
import { baza, noweId } from "@/server/baza";
import type { Oprawka, PozycjaMagazynu, Ustawienia, ZamowienieHurt } from "@/server/typy";
import { dataPl, dodajDni, dzienTygodnia, dzisiaj, minuty, teraz, znacznik } from "@/lib/czas";
import { godzinyWDniu } from "@/lib/godziny";
import { NAZWY_USLUG, SALONY, type SalonId } from "@/lib/typy-wspolne";
import { slowaTelegrama } from "@/i18n/telegram";
import { JEZYKI, type Jezyk } from "@/i18n/jezyki";
import { statystyki, type Zakres } from "./statystyki";
import { e, godz, iskry, jezykBota, liczba, los, MIASTO, proc, slowa, tygodniami, type Klawiatura, type SlowaTg, type Tresc } from "./wspolne";

/*
 * Treści wiadomości bota (HTML Telegrama) z prawdziwych danych strony: wizyty, magazyn, zamówienia u dostawców,
 * statystyki, raport i ustawienia. Bez imion klientów i bez danych o zdrowiu: wizyta to godzina i usługa.
 * Język = ustawienia.telegram.jezyk.
 */
export const GODZINY_W_BOCIE = ["07:00", "08:00", "09:00", "12:00", "16:00", "18:00", "20:00"];
const ZAMOWIENIA_OTWARTE: ZamowienieHurt["status"][] = ["czeka", "zatwierdzone", "wyslane"];
const DOSTAWCA_OPRAWEK = "Hurtownia oprawek";

export async function ustawieniaBota() {
  const u = await baza.czytaj("ustawienia");
  const j = jezykBota(u.telegram.jezyk);
  return { u, t: u.telegram, j, s: slowa(j) };
}

/* ---------- menu ---------- */
export type AkcjaMenu = "raport" | "wizyty" | "magazyn" | "zamowienia" | "statystyki" | "ustawienia" | "cofnij" | "pomoc" | "start";
const KLUCZE_MENU = ["raport", "wizyty", "magazyn", "zamowienia", "statystyki", "ustawienia", "cofnij"] as const;

export function klawiatura(s: SlowaTg): string[][] {
  return [
    [s.menu.raport, s.menu.wizyty],
    [s.menu.magazyn, s.menu.zamowienia],
    [s.menu.statystyki, s.menu.ustawienia],
    [s.menu.cofnij],
  ];
}
export function menuPodWiadomoscia(s: SlowaTg): Klawiatura {
  return [
    [
      { text: s.menu.raport, callback_data: "m:raport" },
      { text: s.menu.wizyty, callback_data: "m:wizyty" },
    ],
    [
      { text: s.menu.magazyn, callback_data: "m:magazyn" },
      { text: s.menu.zamowienia, callback_data: "m:zamowienia" },
    ],
    [
      { text: s.menu.statystyki, callback_data: "m:statystyki" },
      { text: s.menu.ustawienia, callback_data: "m:ustawienia" },
    ],
  ];
}

const KOMENDY: Record<string, AkcjaMenu> = {
  "/raport": "raport",
  "/wizyty": "wizyty",
  "/magazyn": "magazyn",
  "/zamowienia": "zamowienia",
  "/statystyki": "statystyki",
  "/ustawienia": "ustawienia",
  "/cofnij": "cofnij",
  "/pomoc": "pomoc",
  "/help": "pomoc",
  "/menu": "pomoc",
  "/start": "start",
};

/** Przycisk z klawiatury (w każdym z trzech języków) albo komenda. */
export function akcjaZTekstu(tekst: string): AkcjaMenu | null {
  const t = tekst.trim().toLowerCase();
  const komenda = t.split(/[\s@]/)[0];
  if (komenda.startsWith("/")) return KOMENDY[komenda] ?? "pomoc";
  for (const j of JEZYKI) {
    const m = slowaTelegrama[j].menu;
    for (const k of KLUCZE_MENU) if (m[k].toLowerCase() === t) return k;
  }
  if (/^(pomoc|help|aiuto|menu|co umiesz\??)$/.test(t)) return "pomoc";
  return null;
}

/* ---------- daty ---------- */
function dataSlownie(data: string, s: SlowaTg) {
  const [, m, d] = data.split("-").map(Number);
  return s.czas.data(d, m - 1);
}
const godzinaTeraz = () => {
  const n = teraz();
  return `${n.getHours()}:${String(n.getMinutes()).padStart(2, "0")}`;
};

/* ---------- wizyty ---------- */
type DzienWizyt = { otwarte: boolean; powod: "niedziela" | "wolne" | null; lista: { salon: SalonId; godzina: string; usluga: string }[] };

async function wizytyDnia(data: string, j: Jezyk): Promise<DzienWizyt> {
  const [salony, wolne, ust, wizyty] = await Promise.all([baza.czytaj("salony"), baza.czytaj("wolne"), baza.czytaj("ustawienia"), baza.czytaj("wizyty")]);
  const otwarte = salony.some((s) => godzinyWDniu(s, data, wolne, ust).godziny);
  const lista = wizyty
    .filter((w) => w.data === data && w.status !== "odwolana")
    .sort((a, b) => minuty(a.godzina) - minuty(b.godzina))
    .map((w) => ({ salon: w.salon, godzina: w.godzina, usluga: NAZWY_USLUG[w.usluga][j] }));
  return { otwarte, powod: otwarte ? null : dzienTygodnia(data) === 7 ? "niedziela" : "wolne", lista };
}

async function nastepnyDzienPracy(data: string): Promise<string> {
  const [salony, wolne, ust] = await Promise.all([baza.czytaj("salony"), baza.czytaj("wolne"), baza.czytaj("ustawienia")]);
  for (let i = 1; i < 15; i++) {
    const d = dodajDni(data, i);
    if (salony.some((s) => godzinyWDniu(s, d, wolne, ust).godziny)) return d;
  }
  return dodajDni(data, 1);
}

export async function tekstWizyty(): Promise<Tresc> {
  const { s, j } = await ustawieniaBota();
  const dzis = dzisiaj();
  const dt = dzienTygodnia(dzis) - 1;
  const w = [s.wizyty.naglowek(s.czas.dzien(dt), dataSlownie(dzis, s))];
  const D = await wizytyDnia(dzis, j);
  if (!D.otwarte) {
    const nd = await nastepnyDzienPracy(dzis);
    const N = await wizytyDnia(nd, j);
    w.push(s.wizyty.zamkniete(D.powod === "niedziela" ? s.wizyty.niedziela : s.wizyty.wolne));
    w.push("", s.wizyty.kolejny(s.czas.dzienDuzy(dzienTygodnia(nd) - 1), s.wizyty.liczba(N.lista.length), N.lista[0] ? godz(N.lista[0].godzina) : ""));
    return { tekst: w.join("\n") };
  }
  if (!D.lista.length) w.push(s.wizyty.brak);
  else w.push(s.wizyty.liczba(D.lista.length) + ": " + SALONY.map((x) => [x, D.lista.filter((v) => v.salon === x).length] as const).filter(([, n]) => n).map(([x, n]) => `${MIASTO[x]} ${n}`).join(", "));
  if (dt === 5) w.push(s.wizyty.sobota);
  for (const x of SALONY) {
    const L = D.lista.filter((v) => v.salon === x);
    if (!L.length) continue;
    w.push("", `<b>${MIASTO[x]}</b>`, ...L.map((v) => `<code>${godz(v.godzina).padStart(5, " ")}</code>  ${e(v.usluga)}`));
  }
  w.push("", `<i>${s.bezImion}</i>`);
  return { tekst: w.join("\n") };
}

/* ---------- magazyn ---------- */
type Niski = { typ: "o" | "m"; id: string; nazwa: string; salon: SalonId; stan: number; zamowienie: ZamowienieHurt["status"] | null };

async function niskieStany(): Promise<{ niskie: Niski[]; oprawki: readonly Oprawka[]; pozycje: readonly PozycjaMagazynu[]; prog: number; ilosc: number; automat: boolean }> {
  const [oprawki, mag, hurt] = await Promise.all([baza.czytaj("oprawki"), baza.czytaj("magazyn"), baza.czytaj("zamowienia_hurt")]);
  const zam = (id: string, salon: SalonId) => hurt.find((h) => ZAMOWIENIA_OTWARTE.includes(h.status) && h.salon === salon && h.pozycje.some((p) => p.id === id))?.status ?? null;
  const prog = mag.automat.prog;
  const niskie: Niski[] = [];
  for (const o of oprawki.filter((x) => x.aktywna))
    for (const sal of SALONY) if (o.stan[sal] <= prog) niskie.push({ typ: "o", id: o.id, nazwa: o.nazwa, salon: sal, stan: o.stan[sal], zamowienie: zam(o.id, sal) });
  for (const p of mag.pozycje)
    for (const sal of SALONY) if (p.stan[sal] <= prog) niskie.push({ typ: "m", id: p.id, nazwa: p.nazwa.pl, salon: sal, stan: p.stan[sal], zamowienie: zam(p.id, sal) });
  niskie.sort((a, b) => a.stan - b.stan || a.nazwa.localeCompare(b.nazwa, "pl"));
  return { niskie, oprawki, pozycje: mag.pozycje, prog, ilosc: mag.automat.ilosc, automat: mag.automat.wlaczony };
}

export async function tekstMagazyn(): Promise<Tresc> {
  const { s } = await ustawieniaBota();
  const { niskie, oprawki, prog, ilosc, automat } = await niskieStany();
  const aktywne = oprawki.filter((o) => o.aktywna);
  const sztuki = aktywne.reduce((a, o) => a + o.stan.skoczow + o.stan.wapienica, 0);
  const w = [s.magazyn.naglowek, s.magazyn.podsumowanie(aktywne.length, sztuki)];
  const dopisek = (n: Niski) => (n.zamowienie === "czeka" ? ` (${s.magazyn.czekaNaZgode})` : n.zamowienie ? ` (${s.magazyn.domowione})` : "");
  const brak = niskie.filter((n) => n.stan === 0);
  const konczy = niskie.filter((n) => n.stan > 0);
  if (brak.length) w.push("", s.magazyn.brak, ...brak.slice(0, 10).map((n) => `${e(n.nazwa)}, ${MIASTO[n.salon]}${dopisek(n)}`));
  if (brak.length > 10) w.push(s.raport.iJeszcze(brak.length - 10).trim());
  if (konczy.length) w.push("", s.magazyn.konczySie, ...konczy.slice(0, 10).map((n) => `${e(n.nazwa)}, ${MIASTO[n.salon]}: ${s.magazyn.szt(n.stan)}${dopisek(n)}`));
  if (konczy.length > 10) w.push(s.raport.iJeszcze(konczy.length - 10).trim());
  if (!niskie.length) w.push("", s.magazyn.nicNieBrakuje);
  w.push("", automat ? s.magazyn.automat(ilosc, prog) : s.magazyn.automatWylaczony);
  const przyciski: Klawiatura = niskie
    .filter((n) => !n.zamowienie)
    .slice(0, 6)
    .map((n) => [{ text: s.magazyn.przyciskDomow(ilosc, n.nazwa, MIASTO[n.salon]).slice(0, 60), callback_data: `d:${n.salon === "skoczow" ? "s" : "w"}:${n.typ}:${n.id}`.slice(0, 64) }]);
  przyciski.push([{ text: s.menu.zamowienia, callback_data: "m:zamowienia" }]);
  return { tekst: w.join("\n"), przyciski };
}

/** Domówienie z przycisku: zamówienie u dostawcy od razu zatwierdzone (jak "Domów" w panelu). */
export async function domow(salon: SalonId, typ: "o" | "m", id: string): Promise<{ wynik: "ok"; nazwa: string; ilosc: number; zamowienie: ZamowienieHurt } | { wynik: "juz" | "brak" }> {
  const [oprawki, mag] = await Promise.all([baza.czytaj("oprawki"), baza.czytaj("magazyn")]);
  const rek =
    typ === "o"
      ? (() => {
          const o = oprawki.find((x) => x.id === id);
          return o ? { id: o.id, nazwa: o.nazwa, dostawca: DOSTAWCA_OPRAWEK } : null;
        })()
      : (() => {
          const p = mag.pozycje.find((x) => x.id === id);
          return p ? { id: p.id, nazwa: p.nazwa.pl, dostawca: p.dostawca } : null;
        })();
  if (!rek) return { wynik: "brak" };
  const ilosc = mag.automat.ilosc;
  const t = znacznik();
  const h: ZamowienieHurt = {
    id: noweId("h"),
    dostawca: rek.dostawca,
    salon,
    pozycje: [{ rodzaj: typ === "o" ? "oprawka" : "magazyn", id: rek.id, nazwa: rek.nazwa, ilosc }],
    status: "zatwierdzone",
    powod: "reczne",
    kto: "Telegram",
    utworzono: t,
    zmieniono: t,
  };
  const dodane = await baza.zmien("zamowienia_hurt", (l) => {
    if (l.some((x) => ZAMOWIENIA_OTWARTE.includes(x.status) && x.salon === salon && x.pozycje.some((p) => p.id === id))) return false;
    l.unshift(h);
    return true;
  });
  if (!dodane) return { wynik: "juz" };
  return { wynik: "ok", nazwa: rek.nazwa, ilosc, zamowienie: h };
}

/* ---------- zamówienia u dostawców ---------- */
const opisZam = (h: ZamowienieHurt) => h.pozycje.map((p) => `${p.ilosc} × ${p.nazwa}`).join(", ");

export async function tekstZamowienia(): Promise<Tresc> {
  const { s } = await ustawieniaBota();
  const hurt = await baza.czytaj("zamowienia_hurt");
  const czeka = hurt.filter((h) => h.status === "czeka");
  const tydzien = Date.now() - 7 * 86_400_000;
  const ok = hurt.filter((h) => (h.status === "zatwierdzone" || h.status === "wyslane") && Date.parse(h.zmieniono) > tydzien).slice(0, 5);
  const w = [s.zamowienia.naglowek];
  if (czeka.length) {
    w.push(s.zamowienia.czeka(czeka.length), "");
    w.push(...czeka.slice(0, 10).map((h, i) => `${i + 1}. ${e(opisZam(h))}, ${MIASTO[h.salon]}\n    <i>${e(h.dostawca)}, ${s.zamowienia.powod(h.powod)}</i>`));
  } else w.push(s.zamowienia.nic);
  if (ok.length) w.push("", s.zamowienia.ostatnio, ...ok.map((h) => `${e(opisZam(h))}, ${MIASTO[h.salon]}`));
  const przyciski: Klawiatura = czeka.slice(0, 5).map((h) => [{ text: s.zamowienia.przycisk(`${opisZam(h)}, ${MIASTO[h.salon]}`).slice(0, 60), callback_data: `z:${h.id}`.slice(0, 64) }]);
  if (czeka.length > 1) przyciski.push([{ text: s.zamowienia.wszystkie(czeka.length), callback_data: "z:*" }]);
  return { tekst: w.join("\n"), przyciski };
}

/** Zatwierdza zamówienia czekające na zgodę (jedno albo wszystkie). Zwraca rekordy przed/po do historii. */
export async function zatwierdzZamowienia(id: string | "*") {
  return baza.zmien("zamowienia_hurt", (l) => {
    const zm: { id: string; przed: ZamowienieHurt; po: ZamowienieHurt; opis: string }[] = [];
    for (const h of l) {
      if (h.status !== "czeka" || (id !== "*" && h.id !== id)) continue;
      const przed = structuredClone(h);
      h.status = "zatwierdzone";
      h.kto = "Telegram";
      h.zmieniono = new Date().toISOString();
      zm.push({ id: h.id, przed, po: structuredClone(h), opis: `${opisZam(h)}, ${MIASTO[h.salon]}` });
    }
    return { zm, bylo: l.some((h) => h.id === id) };
  });
}

/* ---------- statystyki ---------- */
const ZAKRESY: [Zakres, number][] = [
  ["7d", 7],
  ["30d", 30],
  ["90d", 90],
];

export async function tekstStatystyki(zakres: Zakres = "7d"): Promise<Tresc> {
  const { s } = await ustawieniaBota();
  const S = await statystyki(zakres);
  const dz = S.odwiedziny.dni.map((x) => x.unikalni);
  const okres = `${dataSlownie(S.od, s)}–${dataSlownie(S.do, s)}`;
  const w = [s.statystyki.naglowek(S.dni), okres + (S.przykladowe ? `, <i>${s.przykladowe}</i>` : ""), ""];
  w.push(`${s.statystyki.wejscia}: <b>${liczba(S.odwiedziny.wejscia)}</b>  ${proc(S.odwiedziny.zmiana_unikalni, true)}`);
  w.push(`<code>${iskry(S.dni <= 30 ? dz : tygodniami(dz))}</code>` + (S.dni > 30 ? `  ${s.statystyki.tygodniami}` : ""));
  w.push(`${s.statystyki.odslony}: ${liczba(S.odwiedziny.odslony)}`);
  w.push(`${s.statystyki.rezerwacje}: <b>${liczba(S.rezerwacje.suma)}</b>  ${proc(S.rezerwacje.zmiana, true)}`);
  w.push(`${s.statystyki.zapytania}: <b>${liczba(S.zapytania.suma)}</b>`);
  if (S.odbior.suma) w.push(`${s.statystyki.odbior}: ${liczba(S.odbior.suma)}`);
  w.push(s.statystyki.czat(liczba(S.czat.rozmowy), S.czat.do_salonu));
  w.push(s.statystyki.konwersja(proc(S.konwersja.rezerwacje)));
  const zr = S.zrodla.filter((x) => x.odwiedziny > 0).sort((a, b) => b.odwiedziny - a.odwiedziny).slice(0, 4);
  if (zr.length) w.push("", s.statystyki.skad, zr.map((x) => `${s.statystyki.zrodla[x.klucz as keyof typeof s.statystyki.zrodla] ?? x.nazwa} ${proc(x.udzial)}`).join(", "));
  const ur = S.urzadzenia.filter((x) => x.odwiedziny > 0);
  if (ur.length) w.push(s.statystyki.naCzym, ur.map((x) => `${s.statystyki.urzadzenia[x.klucz as keyof typeof s.statystyki.urzadzenia] ?? x.nazwa} ${proc(x.udzial)}`).join(", "));
  const top = S.oprawki.filter((o) => o.wyswietlenia > 0).slice(0, 3);
  if (top.length) w.push("", s.statystyki.najczesciej, ...top.map((x, i) => `${i + 1}. ${e(x.nazwa)}, ${liczba(x.wyswietlenia)}${i === 0 ? ` ${s.statystyki.wyswietlen(x.wyswietlenia)}` : ""}`));
  const dt = S.rezerwacje.dni_tygodnia.reduce((a, x, i) => (x.liczba > a.n ? { i, n: x.liczba } : a), { i: -1, n: 0 });
  const gd = S.rezerwacje.godziny.reduce((a, x, i) => (x.liczba > a.n ? { i, n: x.liczba } : a), { i: -1, n: 0 });
  if (dt.i >= 0 && gd.i >= 0) w.push("", s.statystyki.najwiecej(s.czas.dzienBiernik(dt.i), `${9 + gd.i}:00`, `${10 + gd.i}:00`));
  const przyciski: Klawiatura = [
    ZAKRESY.map(([k, n]) => ({ text: (S.zakres === k ? "● " : "") + s.statystyki.zakres(n), callback_data: `st:${k}` })),
    [{ text: s.menu.raport, callback_data: "m:raport" }],
  ];
  return { tekst: w.join("\n"), przyciski };
}

/* ---------- raport ---------- */
export async function tekstRaport(rodzaj: "plan" | "test" | "teraz"): Promise<Tresc> {
  const { s, t, j } = await ustawieniaBota();
  const dzis = dzisiaj();
  const dt = dzienTygodnia(dzis) - 1;
  const w = [rodzaj === "plan" ? s.raport.plan(s.czas.dzienBiernik(dt), dataSlownie(dzis, s)) : rodzaj === "test" ? s.raport.test(dataSlownie(dzis, s), godzinaTeraz()) : s.raport.teraz(dataSlownie(dzis, s), godzinaTeraz())];

  const D = await wizytyDnia(dzis, j);
  let nd: string | null = null;
  if (!D.otwarte) {
    nd = await nastepnyDzienPracy(dzis);
    const N = await wizytyDnia(nd, j);
    w.push("", s.raport.dzis, s.raport.zamkniete(s.czas.dzienDuzy(dzienTygodnia(nd) - 1), s.wizyty.liczba(N.lista.length)));
  } else {
    const salony = SALONY.map((x) => [x, D.lista.filter((v) => v.salon === x).length] as const)
      .filter(([, n]) => n)
      .map(([x, n]) => `${MIASTO[x]} ${n}`)
      .join(", ");
    const L = D.lista;
    w.push("", s.raport.dzis, (L.length ? s.raport.wizyty(s.wizyty.liczba(L.length), salony) : s.wizyty.brak.replace(/\.$/, "")) + (L.length ? s.raport.skrajne(godz(L[0].godzina), godz(L[L.length - 1].godzina)) : "."));
  }

  const { niskie } = await niskieStany();
  if (niskie.length) {
    const lista = (x: Niski[], zIloscia: boolean) => {
      const n = x.slice(0, 4).map((v) => `${e(v.nazwa)}, ${MIASTO[v.salon]}${zIloscia ? ` (${v.stan})` : ""}`);
      return n.join("; ") + (x.length > 4 ? s.raport.iJeszcze(x.length - 4) : "");
    };
    const brak = niskie.filter((v) => v.stan === 0),
      konczy = niskie.filter((v) => v.stan > 0);
    w.push("", s.raport.magazyn);
    if (brak.length) w.push(s.raport.brak(lista(brak, false)));
    if (konczy.length) w.push(s.raport.konczySie(lista(konczy, true)));
  }

  const czeka = (await baza.czytaj("zamowienia_hurt")).filter((h) => h.status === "czeka");
  w.push("", s.raport.doZgody, czeka.length ? s.raport.czeka(czeka.length, czeka.map((h) => e(opisZam(h))).join("; ")) : s.raport.nicNieCzeka);

  const dobaTemu = Date.now() - 24 * 3600_000;
  const [wiz, zap, rez] = await Promise.all([baza.czytaj("wizyty"), baza.czytaj("zapytania"), baza.czytaj("zamowienia")]);
  const nW = wiz.filter((x) => (x.zrodlo === "strona" || x.zrodlo === "czat") && Date.parse(x.utworzono) > dobaTemu).length;
  const nZ = zap.filter((x) => Date.parse(x.utworzono) > dobaTemu).length;
  const nR = rez.filter((x) => Date.parse(x.utworzono) > dobaTemu).length;
  w.push("", s.raport.zeStrony, s.raport.nowe(nW, nZ, nR));

  let S: Awaited<ReturnType<typeof statystyki>> | null = null;
  if (t.statystyki || t.mile) S = await statystyki("7d");
  if (t.statystyki && S) {
    w.push("", s.raport.strona(liczba(S.odwiedziny.wejscia), proc(S.odwiedziny.zmiana_unikalni, true), S.rezerwacje.suma, S.zapytania.suma, S.czat.rozmowy));
    w.push(`<code>${iskry(S.odwiedziny.dni.map((x) => x.unikalni))}</code>`);
    const top = S.oprawki.filter((o) => o.wyswietlenia > 0).slice(0, 3);
    if (top.length) w.push(s.raport.najczesciej(top.map((o) => e(o.nazwa)).join(", ")));
    if (S.przykladowe) w.push(`<i>${s.przykladowe}</i>`);
  }
  if (t.mile && S) {
    let zdanie: string;
    if (!D.otwarte && nd) {
      const ile = Math.round((dataPl(nd).getTime() - dataPl(dzis).getTime()) / 86_400_000);
      zdanie = s.raport.mileWolne(ile === 1 ? s.czas.jutro : s.czas.wDzien(dzienTygodnia(nd) - 1));
    } else if (dt === 5) zdanie = s.raport.mileSobota;
    else {
      const top = S.oprawki.filter((o) => o.wyswietlenia > 0);
      const i = Math.floor(los("mile", dzis) * 8);
      zdanie = s.raport.mile(i, top[0]?.nazwa ?? "Kryształ", top[1]?.nazwa ?? "Kocie oko");
      if (dt === 0) zdanie = `${s.raport.milePoniedzialek} ${zdanie}`;
    }
    w.push("", `<i>${e(zdanie)}</i>`);
  }
  const przyciski: Klawiatura = [
    [
      { text: s.menu.wizyty, callback_data: "m:wizyty" },
      { text: s.menu.zamowienia, callback_data: "m:zamowienia" },
    ],
    [
      { text: s.menu.statystyki, callback_data: "m:statystyki" },
      { text: s.menu.ustawienia, callback_data: "m:ustawienia" },
    ],
  ];
  return { tekst: w.join("\n"), przyciski };
}

/* ---------- ustawienia i następny raport ---------- */
const NAZWY_JEZYKOW: Record<Jezyk, string> = { pl: "Polski", en: "English", it: "Italiano" };

export function listaDni(dni: number[], s: SlowaTg): string {
  if (!dni.length) return s.ustawienia.zaden;
  const d = [...dni].sort((a, b) => a - b);
  if (d.length >= 3 && d.every((x, i) => i === 0 || x === d[i - 1] + 1)) return `${s.czas.dzienKrotki(d[0] - 1)}–${s.czas.dzienKrotki(d[d.length - 1] - 1)}`;
  return d.map((x) => s.czas.dzienKrotki(x - 1)).join(", ");
}

/**
 * Następny raport: najbliższa pora z ustawień, która jeszcze nie minęła i nie była wysłana.
 * Zwraca znacznik ISO i opis ("jutro o 8:00") w języku s.
 */
export function nastepny(t: Ustawienia["telegram"], polaczony: boolean, wyslane: readonly string[], s: SlowaTg): { kiedy: string; opis: string } | null {
  if (!t.raporty || !polaczony || !t.dni.length || !t.godziny.length) return null;
  const dzis = dzisiaj();
  const teraz_ = Date.now();
  for (let i = 0; i < 9; i++) {
    const d = dodajDni(dzis, i);
    const dt = dzienTygodnia(d);
    if (!t.dni.includes(dt)) continue;
    for (const g of [...t.godziny].sort()) {
      const [h, m] = g.split(":").map(Number);
      const kiedy = dataPl(d);
      kiedy.setHours(h, m, 0, 0);
      if (kiedy.getTime() <= teraz_ || wyslane.includes(`${d} ${g}`)) continue;
      const kto = i === 0 ? s.czas.dzis : i === 1 ? s.czas.jutro : s.czas.wDzien(dt - 1) + (i >= 7 ? `, ${dataSlownie(d, s)},` : "");
      return { kiedy: new Date(kiedy.getTime()).toISOString(), opis: s.czas.oGodzinie(kto, godz(g)) };
    }
  }
  return null;
}

export async function tekstUstawienia(): Promise<Tresc> {
  const { s, t } = await ustawieniaBota();
  const st = await baza.czytaj("telegram");
  const n = nastepny(t, !!st.czat, st.raporty, s);
  const co = [s.ustawienia.elementy.wizyty, s.ustawienia.elementy.magazyn, s.ustawienia.elementy.zamowienia, ...(t.statystyki ? [s.ustawienia.elementy.statystyki] : []), ...(t.mile ? [s.ustawienia.elementy.mile] : [])];
  const w = [
    s.ustawienia.naglowek,
    s.ustawienia.raporty(t.raporty),
    s.ustawienia.dni(listaDni(t.dni, s)),
    s.ustawienia.godziny([...t.godziny].sort().map(godz).join(", ")),
    s.ustawienia.wRaporcie(co.join(", ")),
    n ? s.ustawienia.nastepny(n.opis) : !t.raporty ? s.ustawienia.nastepnyWylaczone : s.ustawienia.nastepnyBrakDni,
    s.ustawienia.powiadomienia(t.powiadomienia === true),
    s.ustawienia.jezyk(NAZWY_JEZYKOW[jezykBota(t.jezyk)]),
    "",
    s.ustawienia.info,
  ];
  const k = (wl: boolean, tekst: string, cb: string) => ({ text: (wl ? "● " : "○ ") + tekst, callback_data: cb });
  const dniP = Array.from({ length: 7 }, (_, i) => k(t.dni.includes(i + 1), s.czas.dzienPrzycisk(i), `u:d:${i + 1}`));
  const godzP = GODZINY_W_BOCIE.map((g) => k(t.godziny.includes(g), godz(g), `u:g:${g}`));
  const inne = t.godziny.filter((g) => !GODZINY_W_BOCIE.includes(g));
  const przyciski: Klawiatura = [
    [{ text: t.raporty ? s.ustawienia.przyciskWlaczone : s.ustawienia.przyciskWylaczone, callback_data: "u:rap" }],
    dniP.slice(0, 4),
    dniP.slice(4),
    godzP.slice(0, 4),
    godzP.slice(4),
    ...(inne.length ? [inne.map((g) => k(true, godz(g), `u:g:${g}`))] : []),
    [k(t.statystyki, s.ustawienia.przyciskStatystyki, "u:st"), k(t.mile, s.ustawienia.przyciskMile, "u:mi"), k(t.powiadomienia === true, s.ustawienia.przyciskPowiadomienia, "u:pw")],
    JEZYKI.map((x) => k(t.jezyk === x, x.toUpperCase(), `u:j:${x}`)),
    [{ text: s.ustawienia.przyciskTest, callback_data: "u:test" }],
  ];
  return { tekst: w.join("\n"), przyciski };
}

export async function tekstPomoc(): Promise<Tresc> {
  const { s } = await ustawieniaBota();
  return { tekst: s.pomoc, przyciski: menuPodWiadomoscia(s) };
}
