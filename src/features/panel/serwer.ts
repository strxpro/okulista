import "server-only";
import { BladApi, ok } from "@/server/api";
import { jawny, maDostep } from "@/server/auth";
import { baza, dopiszHistorie } from "@/server/baza";
import type { Pracownik, Ustawienia, Wizyta, WpisHistorii, ZamowienieHurt } from "@/server/typy";
import { sprzatnijZdjecia, zdjeciaWpisu } from "@/server/zdjecia-sprzatanie";
import { znacznik } from "@/lib/czas";
import { maMoc, ukryjMoce } from "@/features/soczewki/zasady-pytania";
import { newsletterPanelu } from "@/features/newsletter/serwer";
import type { Kolekcja, Obszar, SalonId } from "@/lib/typy-wspolne";
import type { KlientPanelu, OdpowiedzZmiany, OprawkaPanelu, PozycjaPanelu, PracownikPanelu, RezerwacjaPanelu, StanPanelu, WpisPanelu } from "./typy";

/*
 * Serwer panelu: stan dla zalogowanego pracownika (tylko jego obszary i salony) i historia zmian z cofaniem.
 *
 * Każda zmiana w API panelu: zapiszZmiany(ja, opis, [{kolekcja, id, przed, po}]) -> wpis w historii.
 *   Jedna zmiana: wpis {kolekcja, rekordId, przed, po} (przed = null znaczy "rekord dodany", po = null "rekord usunięty").
 *   Kilka zmian naraz (zatwierdź wszystkie, import, sprzedaż z automatem): wpis {kolekcja: pierwsza, po: {pnZmiany: [...]}}.
 * Cofnięcie (POST /api/panel/historia/[id]/cofnij) przywraca "przed", ale tylko gdy rekord dalej wygląda jak "po"
 * (ktoś go w międzyczasie zmienił -> 409 i nic się nie dzieje).
 */
export const OBSZAR_KOLEKCJI: Partial<Record<Kolekcja, Obszar>> = {
  wizyty: "wizyty",
  oprawki: "magazyn",
  magazyn: "magazyn",
  zamowienia_hurt: "zamowienia",
  zamowienia: "zamowienia",
  zapytania: "zamowienia",
  klienci: "klienci",
  pracownicy: "pracownicy",
  ustawienia: "ustawienia",
  wolne: "ustawienia",
};

export const kto = (ja: Pracownik) => ({ id: ja.id, nazwa: `${ja.imie} ${ja.nazwisko}`.trim() });

export function wymagajSalonu(ja: Pracownik, salon: SalonId | null | undefined) {
  if (salon && !ja.salony.includes(salon)) throw new BladApi(403, "Nie masz dostępu do tego salonu.");
}

const OTWARTE_HURT: ZamowienieHurt["status"][] = ["czeka", "zatwierdzone", "wyslane"];
export const czyOtwarteHurt = (h: ZamowienieHurt) => OTWARTE_HURT.includes(h.status);

/* ---------- stan panelu ---------- */
export async function budujStan(ja: Pracownik): Promise<StanPanelu> {
  const moze = (o: Obszar) => maDostep(ja, o, "widzi");
  const mojeSalony = (s: SalonId) => ja.salony.includes(s);
  const stanSal = (st: Record<SalonId, number>) => Object.fromEntries(ja.salony.map((s) => [s, st[s]])) as Partial<Record<SalonId, number>>;
  const wzrok = moze("wzrok");

  const [salony, wolne, ustawienia, oprawki] = await Promise.all([baza.czytaj("salony"), baza.czytaj("wolne"), baza.czytaj("ustawienia"), baza.czytaj("oprawki")]);

  let wizyty: Wizyta[] | null = null;
  if (moze("wizyty")) {
    wizyty = (await baza.czytaj("wizyty")).filter((w) => mojeSalony(w.salon)).map((w) => ({ ...w }));
    wizyty.sort((a, b) => a.data.localeCompare(b.data) || minutyG(a.godzina) - minutyG(b.godzina));
  }

  let opr: OprawkaPanelu[] | null = null,
    pozycje: PozycjaPanelu[] | null = null,
    automat: StanPanelu["automat"] = null;
  if (moze("magazyn")) {
    opr = oprawki.map((o) => ({
      id: o.id,
      nazwa: o.nazwa,
      linia: o.linia,
      cena: o.cena,
      typ: o.typ,
      material: o.material,
      materialOpis: o.materialOpis.pl,
      nowosc: o.nowosc,
      aktywna: o.aktywna,
      kolory: o.kolory.map((k) => ({ slug: k.slug, nazwa: k.nazwa.pl, hex: k.hex })),
      stan: stanSal(o.stan),
      ...(o.foto ? { foto: o.foto } : {}),
    }));
    const m = await baza.czytaj("magazyn");
    pozycje = m.pozycje.map((p) => ({ ...p, nazwa: p.nazwa.pl, stan: stanSal(p.stan) }));
    automat = { ...m.automat };
  }

  let hurt: StanPanelu["hurt"] = null,
    rezerwacje: RezerwacjaPanelu[] | null = null,
    zapytania: StanPanelu["zapytania"] = null;
  if (moze("zamowienia") || moze("magazyn")) {
    hurt = (await baza.czytaj("zamowienia_hurt"))
      .filter((h) => mojeSalony(h.salon))
      .map((h) => ({ ...h }))
      .sort((a, b) => b.utworzono.localeCompare(a.utworzono));
  }
  if (moze("zamowienia")) {
    rezerwacje = (await baza.czytaj("zamowienia"))
      .filter((r) => mojeSalony(r.salon))
      .map((r) => {
        if (wzrok || !r.moce) return { ...r };
        const { moce, ...reszta } = r;
        void moce;
        return { ...reszta, moceUkryte: true };
      })
      .sort((a, b) => b.utworzono.localeCompare(a.utworzono));
    zapytania = (await baza.czytaj("zapytania"))
      .filter((z) => !z.salon || mojeSalony(z.salon))
      .map((z) => {
        if (wzrok || z.rodzaj !== "soczewki" || (!z.moce && !maMoc(z.wiadomosc))) return { ...z };
        const { moce, ...reszta } = z;
        void moce;
        return { ...reszta, wiadomosc: ukryjMoce(z.wiadomosc), moceUkryte: true };
      })
      .sort((a, b) => b.utworzono.localeCompare(a.utworzono));
  }

  let klienci: KlientPanelu[] | null = null;
  if (moze("klienci")) {
    klienci = (await baza.czytaj("klienci"))
      .filter((k) => mojeSalony(k.salon))
      .map((k) => {
        if (wzrok) return { ...k };
        const { wzrok: w, ...reszta } = k;
        return { ...reszta, wzrokUkryty: w.length > 0 };
      });
  }

  let pracownicy: PracownikPanelu[] | null = null;
  if (moze("pracownicy")) {
    const edytuje = maDostep(ja, "pracownicy", "edytuje");
    pracownicy = (await baza.czytaj("pracownicy")).map((p) => ({
      ...jawny(p),
      ...(edytuje && p.stan === "zaproszony" && p.zaproszenie ? { zaproszenieKod: p.zaproszenie.kod, zaproszenieDo: p.zaproszenie.wazneDo } : {}),
    }));
  }

  const historia = (await baza.czytaj("historia"))
    .filter((h) => maDostep(ja, "ustawienia", "widzi") || h.kto.id === ja.id || moze(OBSZAR_KOLEKCJI[h.kolekcja] ?? "ustawienia"))
    .slice(0, 60)
    .map((h): WpisPanelu => ({ id: h.id, t: h.t, kto: h.kto, kolekcja: h.kolekcja, akcja: h.akcja, opis: h.opis, cofnieto: h.cofnieto, moznaCofnac: moznaCofnac(ja, h) }));

  return {
    t: Date.now(),
    ja: jawny(ja),
    salony: [...salony].sort((a, b) => a.kolejnosc - b.kolejnosc),
    wolne: [...wolne],
    ustawienia: structuredClone(ustawienia) as StanPanelu["ustawienia"],
    katalog: oprawki.map((o) => ({ id: o.id, nazwa: o.nazwa, cena: o.cena, ...(o.foto ? { foto: o.foto } : {}) })),
    wizyty,
    oprawki: opr,
    pozycje,
    automat,
    hurt,
    rezerwacje,
    zapytania,
    klienci,
    newsletter: moze("klienci") ? await newsletterPanelu(maDostep(ja, "klienci", "edytuje")) : null,
    pracownicy,
    historia,
  };
}

const minutyG = (g: string) => {
  const [h, m] = g.split(":").map(Number);
  return h * 60 + (m || 0);
};

/* ---------- historia i cofanie ---------- */
export type Zmiana = { kolekcja: Kolekcja; id: string; przed: unknown; po: unknown };
type Paczka = { pnZmiany: Zmiana[] };
const czyPaczka = (v: unknown): v is Paczka => !!v && typeof v === "object" && Array.isArray((v as Paczka).pnZmiany);

export function zmianyWpisu(h: Pick<WpisHistorii, "kolekcja" | "rekordId" | "przed" | "po">): Zmiana[] | null {
  if (czyPaczka(h.po)) return h.po.pnZmiany;
  if (!h.rekordId || (h.przed === undefined && h.po === undefined)) return null;
  return [{ kolekcja: h.kolekcja, id: h.rekordId, przed: h.przed ?? null, po: h.po ?? null }];
}

function moznaCofnac(ja: Pracownik, h: WpisHistorii): boolean {
  if (h.cofnieto) return false;
  const z = zmianyWpisu(h);
  if (!z || !z.length) return false;
  if (h.kto.id !== ja.id && ja.rola !== "wlasciciel") return false;
  return z.every((x) => maDostep(ja, OBSZAR_KOLEKCJI[x.kolekcja] ?? "ustawienia", "edytuje"));
}

/* wyniki badań (dane o zdrowiu) nie trafiają do historii: karta klienta w historii jest bez pola wzrok */
function bezWzroku(v: unknown): unknown {
  if (!v || typeof v !== "object") return v ?? null;
  const { wzrok, ...reszta } = v as Record<string, unknown>;
  void wzrok;
  return reszta;
}
/* skrótów haseł też nie kopiujemy do historii */
function bezHasla(v: unknown): unknown {
  if (!v || typeof v !== "object") return v ?? null;
  const { haslo, ...reszta } = v as Record<string, unknown>;
  void haslo;
  return reszta;
}
const snap = (z: Zmiana): Zmiana =>
  z.kolekcja === "klienci"
    ? { ...z, przed: bezWzroku(z.przed), po: bezWzroku(z.po) }
    : z.kolekcja === "pracownicy"
      ? { ...z, przed: bezHasla(z.przed), po: bezHasla(z.po) }
      : z;

/** Zapisuje wpis historii dla jednej albo kilku zmian. Zwraca wpis (id do przycisku "Cofnij"). */
export async function zapiszZmiany(ja: Pracownik, opis: string, zmianyWe: Zmiana[], akcja?: WpisHistorii["akcja"]): Promise<WpisHistorii | null> {
  const zmiany = zmianyWe.map(snap);
  if (!zmiany.length) return null;
  const a = akcja ?? (zmiany.length === 1 ? (zmiany[0].przed == null ? "dodaj" : zmiany[0].po == null ? "usun" : "zmien") : "zmien");
  if (zmiany.length === 1) {
    const z = zmiany[0];
    return dopiszHistorie({ kto: kto(ja), kolekcja: z.kolekcja, rekordId: z.id, akcja: a, opis, przed: z.przed, po: z.po });
  }
  return dopiszHistorie({ kto: kto(ja), kolekcja: zmiany[0].kolekcja, akcja: a, opis, przed: null, po: { pnZmiany: zmiany } satisfies Paczka });
}

/* porównanie bez względu na kolejność kluczy (zod układa klucze po swojemu) */
function kanon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(kanon);
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(v as object).sort()) {
      const x = (v as Record<string, unknown>)[k];
      if (x !== undefined) o[k] = kanon(x);
    }
    return o;
  }
  return v;
}
const rowne = (a: unknown, b: unknown) => JSON.stringify(kanon(a ?? null)) === JSON.stringify(kanon(b ?? null));

type ZId = { id: string };
const KOLEKCJE_LIST = ["wizyty", "zapytania", "zamowienia", "zamowienia_hurt", "klienci", "pracownicy", "oprawki", "wolne"] as const;
type KolekcjaLista = (typeof KOLEKCJE_LIST)[number];
const czyLista = (k: Kolekcja): k is KolekcjaLista => (KOLEKCJE_LIST as readonly string[]).includes(k);

async function obecny(z: Zmiana): Promise<unknown> {
  if (z.kolekcja === "magazyn") {
    const m = await baza.czytaj("magazyn");
    return z.id === "automat" ? m.automat : (m.pozycje.find((p) => p.id === z.id) ?? null);
  }
  /* motyw panelu zmienia się bez historii: nie może blokować cofania innych ustawień */
  if (z.kolekcja === "ustawienia") {
    const u = await baza.czytaj("ustawienia");
    const po = z.po as Partial<Ustawienia> | null;
    return po && po.motywPanelu ? { ...u, motywPanelu: po.motywPanelu } : u;
  }
  if (czyLista(z.kolekcja)) {
    const lista = (await baza.czytaj(z.kolekcja)) as readonly ZId[];
    const r = lista.find((x) => x.id === z.id) ?? null;
    return z.kolekcja === "klienci" ? bezWzroku(r) : z.kolekcja === "pracownicy" ? bezHasla(r) : r;
  }
  return undefined;
}

function wstaw<T extends ZId>(lista: T[], id: string, wartosc: unknown) {
  const i = lista.findIndex((r) => r.id === id);
  if (wartosc == null) {
    if (i >= 0) lista.splice(i, 1);
  } else if (i >= 0) lista[i] = wartosc as T;
  else lista.push(wartosc as T);
}

async function przywroc(z: Zmiana) {
  if (z.kolekcja === "magazyn") {
    await baza.zmien("magazyn", (m) => {
      if (z.id === "automat") m.automat = z.przed as typeof m.automat;
      else wstaw(m.pozycje, z.id, z.przed);
    });
    return;
  }
  if (z.kolekcja === "ustawienia") {
    const teraz = await baza.czytaj("ustawienia");
    await baza.zapisz("ustawienia", { ...(z.przed as Ustawienia), motywPanelu: teraz.motywPanelu });
    return;
  }
  if (z.kolekcja === "klienci") {
    /* karta wraca bez danych o wzroku z historii: zostają obecne wyniki, jeśli przywrócona karta ma na nie zgodę */
    await baza.zmien("klienci", (lista) => {
      const teraz = lista.find((r) => r.id === z.id);
      const p = z.przed as (Record<string, unknown> & { zgody?: { wzrok?: { zgoda?: boolean } } }) | null;
      wstaw(lista, z.id, p ? { ...p, wzrok: p.zgody?.wzrok?.zgoda && teraz ? teraz.wzrok : [] } : null);
    });
    return;
  }
  if (z.kolekcja === "pracownicy") {
    await baza.zmien("pracownicy", (lista) => {
      const teraz = lista.find((r) => r.id === z.id);
      const p = z.przed as Record<string, unknown> | null;
      wstaw(lista, z.id, p ? { ...p, haslo: teraz?.haslo ?? null } : null);
    });
    return;
  }
  if (czyLista(z.kolekcja)) {
    const k = z.kolekcja;
    await baza.zmien(k, (lista) => {
      wstaw(lista as ZId[], z.id, z.przed);
    });
  }
}

/** Cofa wpis historii. 404 gdy nie ma, 409 gdy już cofnięty albo ktoś później zmienił te same dane. */
export async function cofnijWpis(ja: Pracownik, id: string): Promise<WpisHistorii> {
  const h = (await baza.czytaj("historia")).find((x) => x.id === id);
  if (!h) throw new BladApi(404, "Nie ma już tej zmiany w historii.");
  if (h.cofnieto) throw new BladApi(409, "Ta zmiana jest już cofnięta.");
  const zmiany = zmianyWpisu(h);
  if (!zmiany) throw new BladApi(409, "Tej zmiany nie da się cofnąć.");
  if (!moznaCofnac(ja, h)) throw new BladApi(403, "Nie możesz cofnąć tej zmiany.");
  for (const z of zmiany) {
    const teraz = await obecny(z);
    if (teraz === undefined || !rowne(teraz, z.po)) throw new BladApi(409, "Te dane zmieniły się później, więc nie cofam, żeby niczego nie nadpisać.");
  }
  for (const z of [...zmiany].reverse()) await przywroc(z);
  const t = znacznik();
  await baza.zmien("historia", (lista) => {
    const w = lista.find((x) => x.id === id);
    if (w) w.cofnieto = t;
  });
  /* np. cofnięte "dodaj oprawkę" z Telegrama: jej zdjęcia (wszystkie warianty) znikają z magazynu, jeśli nic ich już nie wskazuje */
  await sprzatnijZdjecia(zdjeciaWpisu(h), "panel: cofniecie");
  return dopiszHistorie({ kto: kto(ja), kolekcja: h.kolekcja, akcja: "zmien", opis: `Cofnięte: ${h.opis}` });
}

/** Odpowiedź każdej zmiany: świeży stan panelu i wpis do przycisku "Cofnij". */
export async function odpowiedz(ja: Pracownik, wpis: WpisHistorii | null, status = 200) {
  const tresc: OdpowiedzZmiany = { stan: await budujStan(ja), wpis: wpis ? { id: wpis.id, opis: wpis.opis } : null };
  return ok(tresc, status);
}
