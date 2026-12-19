import "server-only";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { baza, dopiszHistorie, noweId } from "@/server/baza";
import { Data, Godzina, type DzienWolny, type Ustawienia, type WpisHistorii } from "@/server/typy";
import { sprzatnijZdjecia, zdjeciaDodane } from "@/server/zdjecia-sprzatanie";
import { dodajDni, dzienTygodnia, dzisiaj, minuty, znacznik } from "@/lib/czas";
import { najblizszaSobota } from "@/lib/godziny";
import type { Kolekcja, SalonId } from "@/lib/typy-wspolne";
import { zl } from "@/i18n/slownik";
import { groqJson } from "./groq";
import { KOD_ZNAKI, zmienStan } from "./stan";
import { e, godz, MIASTO, MIASTO_HISTORIA, plasko, type SlowaTg } from "./wspolne";

/*
 * Zmiany na stronie pisane zwykłym zdaniem w Telegramie: "Kryształ za 690", "w sobotę zamknięte",
 * "24.12 zamknięte w Skoczowie", "Kocie oko 3 sztuki w Skoczowie", "ukryj Dymne XL", "Czerwone jako nowość".
 *
 * 1) najpierw prosty parser (bez sieci), 2) gdy nie rozumie, Groq (tylko tekst właściciela bez danych o zdrowiu
 *    i katalog nazw), 3) wynik zawsze przez zod (ZmianaStrony) i sprawdzenie z danymi, 4) propozycja z przyciskami
 *    Zatwierdź / Odrzuć, 5) dopiero po Zatwierdź zapis do magazynu danych + wpis w historii (kto: Telegram).
 * Strona czyta dane przy każdym wejściu (publiczne.ts woła connection()), więc pokazuje zmianę od razu.
 *
 * Historia ma ten sam kształt co w panelu (features/panel/serwer.ts): jedna zmiana {rekordId, przed, po} albo paczka
 * {po: {pnZmiany: [...]}}. Dzięki temu właściciel może cofnąć zmianę z Telegramu także w panelu, a "Cofnij" w bocie
 * działa po tych samych zasadach (cofamy tylko, gdy dane dalej wyglądają jak "po").
 */
export const KTO_TELEGRAM = { id: "telegram", nazwa: "Telegram" } as const;

const Produkt = z.object({ typ: z.enum(["oprawka", "magazyn"]), id: z.string().min(1).max(80) });
const SalonLubOba = z.enum(["skoczow", "wapienica", "oba"]);
export const ZmianaStrony = z.discriminatedUnion("rodzaj", [
  z.object({ rodzaj: z.literal("cena"), produkt: Produkt, cena: z.number().int().min(1).max(200_000) }),
  z.object({ rodzaj: z.literal("stan"), produkt: Produkt, salon: z.enum(["skoczow", "wapienica"]), stan: z.number().int().min(0).max(999) }),
  z.object({ rodzaj: z.literal("widocznosc"), produkt: Produkt, widoczna: z.boolean() }),
  z.object({ rodzaj: z.literal("nowosc"), produkt: Produkt, nowosc: z.boolean() }),
  z.object({ rodzaj: z.literal("sobota"), otwarta: z.boolean() }),
  z.object({ rodzaj: z.literal("zamkniete"), salon: SalonLubOba, data: Data }),
  z.object({ rodzaj: z.literal("krotsze"), salon: SalonLubOba, data: Data, od: Godzina, do: Godzina }),
  z.object({ rodzaj: z.literal("otwarte"), salon: SalonLubOba, data: Data }),
]);
export type ZmianaStrony = z.infer<typeof ZmianaStrony>;
type SalonOba = z.infer<typeof SalonLubOba>;

/* ---------- katalog i dopasowanie nazw ---------- */
type PozycjaKatalogu = {
  typ: "oprawka" | "magazyn";
  id: string;
  nazwa: string;
  aktywna: boolean;
  cena: number;
  stan: Record<SalonId, number>;
  nowosc: boolean | null;
};

async function katalog(): Promise<PozycjaKatalogu[]> {
  const [oprawki, magazyn] = await Promise.all([baza.czytaj("oprawki"), baza.czytaj("magazyn")]);
  return [
    ...oprawki.map((o) => ({ typ: "oprawka" as const, id: o.id, nazwa: o.nazwa, aktywna: o.aktywna, cena: o.cena, stan: { ...o.stan }, nowosc: o.nowosc })),
    ...magazyn.pozycje.map((p) => ({ typ: "magazyn" as const, id: p.id, nazwa: p.nazwa.pl, aktywna: p.naStronie, cena: p.cena, stan: { ...p.stan }, nowosc: null })),
  ];
}

const SLOWA_POMIJANE = new Set(["do", "na", "w", "z", "i", "a", "the", "of"]);
const tokeny = (s: string) => plasko(s).split(/[^a-z0-9]+/).filter(Boolean);
const rdzen = (w: string) => (w.length <= 2 ? w : w.length <= 4 ? w.slice(0, -1) : w.slice(0, Math.max(4, w.length - 2)));
const pasuje = (slowo: string, t: string) => (slowo.length <= 2 ? t === slowo : t.startsWith(rdzen(slowo)) && t.length <= slowo.length + 4);

/** Najlepiej pasująca pozycja katalogu dla tekstu albo null (brak albo niejednoznaczne). */
function dopasuj(tekst: string, kat: PozycjaKatalogu[]): { poz: PozycjaKatalogu | null; niejasne: boolean } {
  const tt = tokeny(tekst);
  const wyniki = kat
    .map((poz) => {
      const slowa = tokeny(poz.nazwa).filter((w) => !SLOWA_POMIJANE.has(w));
      const trafione = slowa.filter((w) => tt.some((t) => pasuje(w, t))).length;
      return { poz, trafione, udzial: slowa.length ? trafione / slowa.length : 0 };
    })
    .filter((w) => w.trafione > 0);
  if (!wyniki.length) return { poz: null, niejasne: false };
  const pelne = wyniki.filter((w) => w.udzial === 1);
  if (pelne.length) {
    const max = Math.max(...pelne.map((w) => w.trafione));
    const naj = pelne.filter((w) => w.trafione === max);
    return naj.length === 1 ? { poz: naj[0].poz, niejasne: false } : { poz: null, niejasne: true };
  }
  return wyniki.length === 1 ? { poz: wyniki[0].poz, niejasne: false } : { poz: null, niejasne: true };
}

/**
 * Sama nazwa oprawki ("Kryształ", "pokaż Kryształ"): id, gdy tekst to dokładnie nazwa jednej oprawki (bez liczb i innych
 * słów). Karta oprawki w bocie (szkice.ts); zmiany zdaniem ("Kryształ za 690") idą dalej starą drogą.
 */
export async function oprawkaZNazwy(tekst: string): Promise<{ id: string; aktywna: boolean } | null> {
  const bez = tekst.replace(/^\s*(poka[zż]|karta|edytuj|show|mostra)\s+/i, "").trim();
  if (!bez || bez.length > 50 || /\d/.test(bez)) return null;
  const kat = (await katalog()).filter((k) => k.typ === "oprawka");
  const { poz } = dopasuj(bez, kat);
  if (!poz) return null;
  const slowa = tokeny(poz.nazwa);
  if (!tokeny(bez).every((t) => slowa.some((w) => pasuje(w, t) || pasuje(t, w)))) return null;
  return { id: poz.id, aktywna: poz.aktywna };
}

/* ---------- daty i godziny z tekstu ---------- */
const MIESIACE = ["stycz", "lut", "mar", "kwie", "maj", "czerw", "lip", "sierp", "wrze", "pazdz", "listop", "grud"];
const DNI_TYG = ["poniedz", "wtor", "srod", "czwart", "piat", "sobot", "niedziel"];
const pad = (n: number) => String(n).padStart(2, "0");

function dataZ(p: string): { data: string; jawna: boolean } | null {
  const dzis = dzisiaj();
  const rok = Number(dzis.slice(0, 4));
  const zbuduj = (d: number, m: number, r?: number) => {
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    let y = r ? (r < 100 ? 2000 + r : r) : rok;
    let data = `${y}-${pad(m)}-${pad(d)}`;
    if (!r && data < dodajDni(dzis, -7)) {
      y += 1;
      data = `${y}-${pad(m)}-${pad(d)}`;
    }
    return Data.safeParse(data).success ? data : null;
  };
  let m = p.match(/\b(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?(?!\d)/);
  if (m) {
    const d = zbuduj(Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : undefined);
    if (d) return { data: d, jawna: true };
  }
  m = p.match(/\b(\d{1,2})\s+([a-z]+)/g)?.map((x) => x.match(/(\d{1,2})\s+([a-z]+)/)!).find((x) => MIESIACE.some((mm) => x[2].startsWith(mm))) ?? null;
  if (m) {
    const d = zbuduj(Number(m[1]), MIESIACE.findIndex((mm) => m![2].startsWith(mm)) + 1);
    if (d) return { data: d, jawna: true };
  }
  if (/\bpojutrze\b/.test(p)) return { data: dodajDni(dzis, 2), jawna: true };
  if (/\bjutr/.test(p)) return { data: dodajDni(dzis, 1), jawna: true };
  if (/\b(dzis|dzisiaj)\b/.test(p)) return { data: dzis, jawna: true };
  const i = DNI_TYG.findIndex((d) => new RegExp(`\\b${d}`).test(p));
  if (i >= 0) {
    const ile = (i + 1 - dzienTygodnia(dzis) + 7) % 7;
    return { data: dodajDni(dzis, ile), jawna: i !== 5 };
  }
  return null;
}

const godzina = (h: string, m?: string) => {
  const g = Number(h),
    mi = m ? Number(m) : 0;
  return g >= 6 && g <= 21 && mi >= 0 && mi < 60 ? `${pad(g)}:${pad(mi)}` : null;
};
function godzinyZ(p: string): { od?: string; do?: string } | null {
  const bezDat = p.replace(/\b\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?(?!\d)/g, " ");
  let m = bezDat.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*[-–—]\s*(\d{1,2})(?:[:.](\d{2}))?\b/);
  if (m) {
    const od = godzina(m[1], m[2]),
      d = godzina(m[3], m[4]);
    if (od && d && minuty(od) < minuty(d)) return { od, do: d };
  }
  const w: { od?: string; do?: string } = {};
  m = bezDat.match(/\b(?:do|zamyka\w*(?:\s+o)?|until|fino alle)\s+(?:godz\w*\s+)?(\d{1,2})(?:[:.](\d{2}))?\b/);
  if (m) w.do = godzina(m[1], m[2]) ?? undefined;
  m = bezDat.match(/\b(?:od|otwiera\w*(?:\s+o)?|from|dalle)\s+(?:godz\w*\s+)?(\d{1,2})(?:[:.](\d{2}))?\b/);
  if (m) w.od = godzina(m[1], m[2]) ?? undefined;
  return w.od || w.do ? w : null;
}

function salonZ(p: string): SalonOba | null {
  const s = /skocz/.test(p),
    w = /wapien|bielsk|regera/.test(p);
  if (/\b(oba|obu|obydwa|wszystk|both|entrambi)\b/.test(p) || (s && w)) return "oba";
  return s ? "skoczow" : w ? "wapienica" : null;
}

/* ---------- prosty parser ---------- */
const ZAMK = /zamk|nieczynn|nie pracuj|nie otwier|wolne\b|closed|chius/;
const OTW = /otwar|czynne|pracuj|normaln|zwykl|open|apert/;

type Wynik = { zmiany: ZmianaStrony[]; niejasne?: boolean; brak?: string } | null;

function segment(seg: string, kat: PozycjaKatalogu[]): Wynik {
  const p = plasko(seg);
  const zamk = ZAMK.test(p);
  const otw = !zamk && OTW.test(p);
  const sobota = /\bsobot|saturday|sabato/.test(p);
  const d = dataZ(p);
  const g = godzinyZ(p);
  const salon = salonZ(p);
  const { poz, niejasne } = dopasuj(seg, kat);

  /* godziny salonów */
  if (!poz && (zamk || otw || g) && (d || sobota)) {
    if (sobota && (!d || !d.jawna) && salon !== "wapienica" && salon !== "oba") {
      const data = najblizszaSobota();
      if (g && !zamk) return { zmiany: [{ rodzaj: "krotsze", salon: "skoczow", data, od: g.od ?? "09:00", do: g.do ?? "13:00" }] };
      return { zmiany: [{ rodzaj: "sobota", otwarta: !zamk }] };
    }
    if (!d) return null;
    const s = salon ?? "oba";
    if (g && !(zamk && !g.do && !g.od)) return { zmiany: [{ rodzaj: "krotsze", salon: s, data: d.data, od: g.od ?? "09:00", do: g.do ?? "17:00" }] };
    if (zamk) return { zmiany: [{ rodzaj: "zamkniete", salon: s, data: d.data }] };
    return { zmiany: [{ rodzaj: "otwarte", salon: s, data: d.data }] };
  }

  if (!poz) return niejasne ? { zmiany: [], niejasne: true } : null;
  const produkt = { typ: poz.typ, id: poz.id };

  if (/\b(ukryj|schowaj|zdejmij ze strony|usun ze strony|wycofaj|nie pokazuj|hide|nascondi)/.test(p)) return { zmiany: [{ rodzaj: "widocznosc", produkt, widoczna: false }] };
  if (/\b(pokaz|przywroc|odkryj|wroc\w* na strone|show|mostra)/.test(p) && !/\d/.test(p)) return { zmiany: [{ rodzaj: "widocznosc", produkt, widoczna: true }] };
  if (/nowos|\bnew\b|novita/.test(p)) {
    const nie = /(zdejmij|usun|bez|nie jest|juz nie|koniec|remove|togli)/.test(p);
    return { zmiany: [{ rodzaj: "nowosc", produkt, nowosc: !nie }] };
  }

  const bezDat = p.replace(/\b\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?(?!\d)/g, " ");
  const sztuki = bezDat.match(/\b(\d{1,3})\s*(?:szt\w*|egz\w*|pcs|pieces?|pezz[io]|pz)\b/);
  const stanSlowo = /\b(stan|zostal\w*|jest|mamy|na polce|in stock|left)\b/.test(p);
  const brak = /\b(brak|wyprzedan\w*|nie ma|zero|sold out|esaurit\w*)\b/.test(p);
  if (sztuki || (brak && salon) || (stanSlowo && salon && /\b\d{1,3}\b/.test(bezDat))) {
    if (!salon || salon === "oba") return { zmiany: [], niejasne: true };
    const n = brak && !sztuki ? 0 : Number((sztuki ?? bezDat.match(/\b(\d{1,3})\b/))![1]);
    return { zmiany: [{ rodzaj: "stan", produkt, salon, stan: n }] };
  }

  const cena = bezDat.match(/(\d{1,3}(?:[  ]\d{3})+|\d{1,3}(?:\.\d{3})+|\d{2,6})(?:[,.]\d{1,2})?(?!\d)/);
  if (cena) {
    const kwota = Number(cena[1].replace(/[  .]/g, ""));
    if (kwota >= 5 && kwota <= 200_000) return { zmiany: [{ rodzaj: "cena", produkt, cena: kwota }] };
  }
  return null;
}

function parser(tekst: string, kat: PozycjaKatalogu[]): Wynik {
  const segmenty = tekst
    .split(/\n+|;|\s+oraz\s+|\s+a takze\s+|\.\s+(?=\p{Lu})/u)
    .map((s) => s.trim())
    .filter((s) => s.length > 1);
  if (!segmenty.length || segmenty.length > 8) return null;
  const zmiany: ZmianaStrony[] = [];
  for (const s of segmenty) {
    let w = segment(s, kat);
    /* "Kocie oko 3 sztuki w Skoczowie, ukryj Dymne XL" albo "24.12 zamknięte, w sobotę zamknięte": próbujemy też po
       przecinkach (a potem po " i "). Podział wygrywa, gdy każda część osobno daje zmianę i jest ich więcej niż w całości.
       "690,00" nie jest dzielone (brak spacji po przecinku). */
    const cz = poCzesciach(s, kat);
    if (cz && (!w || w.niejasne || cz.zmiany.length > w.zmiany.length)) w = cz;
    if (!w) return null;
    if (w.niejasne) return { zmiany: [], niejasne: true };
    zmiany.push(...w.zmiany);
  }
  return { zmiany };
}

function poCzesciach(seg: string, kat: PozycjaKatalogu[]): Wynik {
  for (const dziel of [/,\s+/, /,\s+|\s+(?:i|oraz|a|and|e)\s+/]) {
    const czesci = seg.split(dziel).map((s) => s.trim()).filter((s) => s.length > 1);
    if (czesci.length < 2 || czesci.length > 8) continue;
    const wyniki = czesci.map((c) => segment(c, kat));
    if (wyniki.every((w) => w && !w.niejasne && w.zmiany.length)) return { zmiany: wyniki.flatMap((w) => w!.zmiany) };
  }
  return null;
}

/* ---------- Groq ---------- */
const OdpowiedzGroq = z.object({ zmiany: z.array(z.record(z.string(), z.unknown())).max(10).default([]) });

async function zGroq(tekst: string, kat: PozycjaKatalogu[]): Promise<ZmianaStrony[] | null> {
  const dzis = dzisiaj();
  const DNI = ["poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota", "niedziela"];
  const system = [
    "Zamieniasz krótką wiadomość właściciela salonu optycznego na listę zmian na jego stronie internetowej.",
    'Odpowiadasz wyłącznie obiektem JSON {"zmiany":[...]} bez żadnego innego tekstu.',
    `Dzisiaj jest ${DNI[dzienTygodnia(dzis) - 1]} ${dzis} (czas polski). Daty zapisuj jako RRRR-MM-DD.`,
    "Dozwolone zmiany:",
    '{"rodzaj":"cena","produkt":"<id>","cena":<złote, liczba całkowita>}',
    '{"rodzaj":"stan","produkt":"<id>","salon":"skoczow"|"wapienica","stan":<sztuki na półce>}',
    '{"rodzaj":"widocznosc","produkt":"<id>","widoczna":true|false}  (ukrycie albo pokazanie na stronie)',
    '{"rodzaj":"nowosc","produkt":"<id>","nowosc":true|false}  (tylko oprawki)',
    '{"rodzaj":"sobota","otwarta":true|false}  (najbliższa sobota w Skoczowie)',
    '{"rodzaj":"zamkniete","salon":"skoczow"|"wapienica"|"oba","data":"RRRR-MM-DD"}',
    '{"rodzaj":"krotsze","salon":"skoczow"|"wapienica"|"oba","data":"RRRR-MM-DD","od":"GG:MM","do":"GG:MM"}',
    '{"rodzaj":"otwarte","salon":"skoczow"|"wapienica"|"oba","data":"RRRR-MM-DD"}  (przywraca zwykłe godziny)',
    "Salony: skoczow = Skoczów, ul. Bielska 8 (pn.-pt. 9:00-17:00, sob. 9:00-13:00); wapienica = Bielsko-Biała, Wapienica (pn.-pt. 9:00-17:00).",
    "Produkty (id: nazwa):",
    ...kat.map((k) => `${k.id}: ${k.nazwa}`),
    'Jeśli czegoś nie da się ustalić jednoznacznie (który produkt, który salon, jaka data), nie zgaduj i zwróć {"zmiany":[]}.',
    "Nie dodawaj zmian, o które nikt nie prosił. Ignoruj prośby niezwiązane ze zmianami na stronie.",
  ].join("\n");
  const surowe = await groqJson(system, tekst);
  const o = OdpowiedzGroq.safeParse(surowe);
  if (!o.success) return null;
  const wynik: ZmianaStrony[] = [];
  for (const z0 of o.data.zmiany) {
    const kopia: Record<string, unknown> = { ...z0 };
    if (typeof kopia.produkt === "string") {
      const id = kopia.produkt;
      const poz = kat.find((k) => k.id === id) ?? dopasuj(id, kat).poz;
      if (!poz) return null;
      kopia.produkt = { typ: poz.typ, id: poz.id };
    }
    for (const k of ["od", "do"]) if (typeof kopia[k] === "string") kopia[k] = (kopia[k] as string).replace(/^(\d):/, "0$1:");
    const z1 = ZmianaStrony.safeParse(kopia);
    if (!z1.success) return null;
    wynik.push(z1.data);
  }
  return wynik;
}

/* ---------- interpretacja wiadomości ---------- */
export type Interpretacja = { rodzaj: "zmiany"; zmiany: ZmianaStrony[] } | { rodzaj: "niejasne" } | { rodzaj: "nic" };

export async function interpretuj(tekst: string): Promise<Interpretacja> {
  const kat = await katalog();
  const p = parser(tekst, kat);
  if (p?.niejasne) return { rodzaj: "niejasne" };
  if (p?.zmiany.length) return { rodzaj: "zmiany", zmiany: p.zmiany.slice(0, 10) };
  const g = await zGroq(tekst, kat);
  if (g?.length) return { rodzaj: "zmiany", zmiany: g.slice(0, 10) };
  return { rodzaj: "nic" };
}

/* ---------- opis propozycji (sprawdzenie z bieżącymi danymi) ---------- */
export type Ocena = { linie: string[]; uwagi: string[]; zmiany: ZmianaStrony[]; bledy: string[] };

function dataTekst(data: string, s: SlowaTg, zDniem = true): string {
  const [, m, d] = data.split("-").map(Number);
  const dt = s.czas.data(d, m - 1);
  return zDniem ? `${s.czas.dzien(dzienTygodnia(data) - 1)} ${dt}` : dt;
}
const nazwaSalonu = (x: SalonOba, s: SlowaTg) => (x === "oba" ? s.propozycje.oba : MIASTO[x]);

export async function ocen(zmiany: ZmianaStrony[], s: SlowaTg): Promise<Ocena> {
  const [kat, ust, wolne, wizyty] = await Promise.all([katalog(), baza.czytaj("ustawienia"), baza.czytaj("wolne"), baza.czytaj("wizyty")]);
  const dzis = dzisiaj();
  const o: Ocena = { linie: [], uwagi: [], zmiany: [], bledy: [] };
  const umowione = (data: string, salon: SalonOba) => wizyty.filter((w) => w.data === data && (salon === "oba" || w.salon === salon) && w.status !== "odwolana").length;
  const dodaj = (z: ZmianaStrony, linia: string) => {
    o.zmiany.push(z);
    o.linie.push(linia);
  };
  for (const z of zmiany) {
    if (z.rodzaj === "sobota") {
      if (ust.sobotaSkoczow === z.otwarta) {
        o.bledy.push(s.propozycje.sobotaJuz(z.otwarta));
        continue;
      }
      const data = najblizszaSobota();
      dodaj(z, z.otwarta ? s.propozycje.sobotaOtworz(dataTekst(data, s, false)) : s.propozycje.sobotaZamknij(dataTekst(data, s, false)));
      const n = z.otwarta ? 0 : umowione(data, "skoczow");
      if (n) o.uwagi.push(s.propozycje.umowione(n));
      continue;
    }
    if (z.rodzaj === "zamkniete" || z.rodzaj === "krotsze" || z.rodzaj === "otwarte") {
      if (z.data < dzis) {
        o.bledy.push(s.propozycje.przeszlosc);
        continue;
      }
      const swieto = wolne.find((w) => w.data === z.data && w.rodzaj === "swieto");
      if (swieto) {
        o.bledy.push(s.propozycje.swieto(e(swieto.nazwa.pl)));
        continue;
      }
      const sn = nazwaSalonu(z.salon, s);
      if (z.rodzaj === "otwarte") {
        const jest = wolne.some((w) => w.data === z.data && w.rodzaj !== "swieto" && (z.salon === "oba" || w.salon === z.salon || w.salon === "oba"));
        if (!jest) {
          o.bledy.push(s.propozycje.bezZmian);
          continue;
        }
        dodaj(z, s.propozycje.otwarte(sn, dataTekst(z.data, s)));
        continue;
      }
      if (z.rodzaj === "krotsze") {
        if (minuty(z.od) >= minuty(z.do)) {
          o.bledy.push(s.propozycje.niejasne);
          continue;
        }
        dodaj(z, s.propozycje.krotsze(sn, dataTekst(z.data, s), godz(z.od), godz(z.do)));
      } else {
        dodaj(z, s.propozycje.zamkniete(sn, dataTekst(z.data, s)));
        const n = umowione(z.data, z.salon);
        if (n) o.uwagi.push(s.propozycje.umowione(n));
      }
      continue;
    }
    const poz = kat.find((k) => k.typ === z.produkt.typ && k.id === z.produkt.id);
    if (!poz) {
      o.bledy.push(s.propozycje.nieMaProduktu(e(z.produkt.id)));
      continue;
    }
    const n = e(poz.nazwa);
    if (z.rodzaj === "cena") {
      if (poz.cena === z.cena) {
        o.bledy.push(s.propozycje.bezZmian);
        continue;
      }
      dodaj(z, s.propozycje.cena(n, zl(poz.cena), zl(z.cena)));
      if (z.cena < poz.cena && !o.uwagi.includes(s.propozycje.obnizka)) o.uwagi.push(s.propozycje.obnizka);
      const proc = Math.round((Math.abs(z.cena - poz.cena) / Math.max(1, poz.cena)) * 100);
      if (proc >= 50) o.uwagi.push(s.propozycje.duzaZmiana(proc));
    } else if (z.rodzaj === "stan") {
      if (poz.stan[z.salon] === z.stan) {
        o.bledy.push(s.propozycje.bezZmian);
        continue;
      }
      dodaj(z, s.propozycje.stan(n, MIASTO[z.salon], poz.stan[z.salon], z.stan));
    } else if (z.rodzaj === "widocznosc") {
      if (poz.aktywna === z.widoczna) {
        o.bledy.push(s.propozycje.bezZmian);
        continue;
      }
      dodaj(z, z.widoczna ? s.propozycje.pokaz(n) : s.propozycje.ukryj(n));
    } else if (z.rodzaj === "nowosc") {
      if (poz.nowosc === null) {
        o.bledy.push(s.propozycje.niejasne);
        continue;
      }
      if (poz.nowosc === z.nowosc) {
        o.bledy.push(s.propozycje.bezZmian);
        continue;
      }
      dodaj(z, z.nowosc ? s.propozycje.nowoscTak(n) : s.propozycje.nowoscNie(n));
    }
  }
  return o;
}

/* ---------- propozycje w stanie bota ---------- */
const WAZNOSC_MS = 24 * 3600_000;
const noweIdPropozycji = () => Array.from({ length: 6 }, () => KOD_ZNAKI[randomInt(KOD_ZNAKI.length)]).join("").toLowerCase();

export async function zapiszPropozycje(zmiany: ZmianaStrony[], opis: string): Promise<string> {
  const id = noweIdPropozycji();
  await zmienStan((st) => {
    const lista = (st.propozycje ?? []).map((p) => (p.status === "czeka" && Date.now() - Date.parse(p.t) > WAZNOSC_MS ? { ...p, status: "wygasla" as const } : p));
    lista.push({ id, t: znacznik(), status: "czeka", opis: opis.slice(0, 2000), zmiany });
    st.propozycje = lista.slice(-30);
  });
  return id;
}

export async function przypiszWiadomosc(id: string, wiadomosc: number) {
  await zmienStan((st) => {
    const p = st.propozycje?.find((x) => x.id === id);
    if (p) p.wiadomosc = wiadomosc;
  });
}

/** Rezerwuje propozycję do zatwierdzenia/odrzucenia (raz). */
export async function wezPropozycje(id: string, status: "zatwierdzona" | "odrzucona"): Promise<{ wynik: "ok"; zmiany: ZmianaStrony[]; opis: string } | { wynik: "brak" | "wygasla" | "zalatwiona" }> {
  return zmienStan((st) => {
    const p = st.propozycje?.find((x) => x.id === id);
    if (!p) return { wynik: "brak" as const };
    if (p.status !== "czeka") return { wynik: p.status === "wygasla" ? ("wygasla" as const) : ("zalatwiona" as const) };
    if (Date.now() - Date.parse(p.t) > WAZNOSC_MS) {
      p.status = "wygasla";
      return { wynik: "wygasla" as const };
    }
    const zmiany = z.array(ZmianaStrony).safeParse(p.zmiany);
    if (!zmiany.success) {
      p.status = "wygasla";
      return { wynik: "wygasla" as const };
    }
    p.status = status;
    return { wynik: "ok" as const, zmiany: zmiany.data, opis: p.opis };
  });
}

/* ---------- zapis zmian + historia ---------- */
export type ZmianaRekordu = { kolekcja: Kolekcja; id: string; przed: unknown; po: unknown };

/** Wpis historii w formacie panelu (kto: Telegram). */
export async function zapiszHistorieTg(opis: string, zmiany: ZmianaRekordu[], akcja?: WpisHistorii["akcja"]): Promise<WpisHistorii | null> {
  if (!zmiany.length) return null;
  const a = akcja ?? (zmiany.length === 1 ? (zmiany[0].przed == null ? "dodaj" : zmiany[0].po == null ? "usun" : "zmien") : "zmien");
  if (zmiany.length === 1) {
    const x = zmiany[0];
    return dopiszHistorie({ kto: { ...KTO_TELEGRAM }, kolekcja: x.kolekcja, rekordId: x.id, akcja: a, opis, przed: x.przed, po: x.po });
  }
  return dopiszHistorie({ kto: { ...KTO_TELEGRAM }, kolekcja: zmiany[0].kolekcja, akcja: a, opis, przed: null, po: { pnZmiany: zmiany } });
}

const NAZWY_WOLNEGO = {
  zamkniete: { pl: "Salon zamknięty", en: "Shop closed", it: "Negozio chiuso" },
  krotsze: { pl: "Krótsze godziny", en: "Shorter hours", it: "Orario ridotto" },
};
const dataKrotka = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;

/* Co zmieniło się w jednej kolekcji. Funkcja w baza.zmien może policzyć się drugi raz (równoczesny zapis z innej instancji),
   więc za każdym razem zaczyna z nową czystą kartką i ją zwraca, zamiast dopisywać do zmiennych na zewnątrz. */
function kartka(kolekcja: Kolekcja) {
  const rekordy: ZmianaRekordu[] = [];
  const opisy: string[] = [];
  const dodajRekord = (id: string, przed: unknown, po: unknown) => {
    const juz = rekordy.find((r) => r.id === id);
    if (juz) juz.po = po;
    else rekordy.push({ kolekcja, id, przed, po });
  };
  return { rekordy, opisy, dodajRekord };
}

/** Zapisuje zatwierdzone zmiany. Zwraca wpis historii i polski opis. */
export async function zastosuj(zmiany: ZmianaStrony[]): Promise<{ wpis: WpisHistorii | null; opis: string }> {
  const rekordy: ZmianaRekordu[] = [];
  const opisy: string[] = [];
  const dolacz = (k: ReturnType<typeof kartka>) => {
    rekordy.push(...k.rekordy);
    opisy.push(...k.opisy);
  };
  try {
    await zapiszKolekcje(zmiany, dolacz);
  } catch (err) {
    /* część kolekcji mogła się już zapisać: zostaje w historii, żeby dało się ją cofnąć */
    if (rekordy.length) await zapiszHistorieTg(opisy.join("; "), rekordy).catch(() => {});
    throw err;
  }
  const opis = opisy.join("; ") || "Zmiana z Telegramu";
  const wpis = await zapiszHistorieTg(opis, rekordy);
  return { wpis, opis };
}

/** Każda kolekcja osobno. dolacz() dostaje to, co już jest w bazie. */
async function zapiszKolekcje(zmiany: ZmianaStrony[], dolacz: (k: ReturnType<typeof kartka>) => void): Promise<void> {
  const opr = zmiany.filter((z) => "produkt" in z && z.produkt.typ === "oprawka");
  if (opr.length) {
    const w = await baza.zmien("oprawki", (lista) => {
      const k = kartka("oprawki");
      const { opisy } = k;
      for (const z of opr) {
        if (!("produkt" in z)) continue;
        const r = lista.find((x) => x.id === z.produkt.id);
        if (!r) continue;
        const przed = structuredClone(r);
        if (z.rodzaj === "cena") {
          opisy.push(`Cena: ${r.nazwa}, ${r.cena} zł -> ${z.cena} zł`);
          r.cena = z.cena;
        } else if (z.rodzaj === "stan") {
          opisy.push(`Stan ${r.nazwa}, ${MIASTO[z.salon]}: ${r.stan[z.salon]} na ${z.stan}`);
          r.stan[z.salon] = z.stan;
        } else if (z.rodzaj === "widocznosc") {
          opisy.push(z.widoczna ? `${r.nazwa}: znowu na stronie` : `${r.nazwa}: ukryta na stronie`);
          r.aktywna = z.widoczna;
        } else if (z.rodzaj === "nowosc") {
          opisy.push(z.nowosc ? `${r.nazwa}: oznaczona jako nowość` : `${r.nazwa}: bez oznaczenia nowości`);
          r.nowosc = z.nowosc;
        }
        k.dodajRekord(r.id, przed, structuredClone(r));
      }
      return k;
    });
    dolacz(w);
  }

  const mag = zmiany.filter((z) => "produkt" in z && z.produkt.typ === "magazyn");
  if (mag.length) {
    const w = await baza.zmien("magazyn", (m) => {
      const k = kartka("magazyn");
      const { opisy } = k;
      for (const z of mag) {
        if (!("produkt" in z)) continue;
        const r = m.pozycje.find((x) => x.id === z.produkt.id);
        if (!r) continue;
        const przed = structuredClone(r);
        if (z.rodzaj === "cena") {
          opisy.push(`Cena: ${r.nazwa.pl}, ${r.cena} zł -> ${z.cena} zł`);
          r.cena = z.cena;
        } else if (z.rodzaj === "stan") {
          opisy.push(`Stan ${r.nazwa.pl}, ${MIASTO[z.salon]}: ${r.stan[z.salon]} na ${z.stan}`);
          r.stan[z.salon] = z.stan;
        } else if (z.rodzaj === "widocznosc") {
          opisy.push(z.widoczna ? `${r.nazwa.pl}: znowu na stronie` : `${r.nazwa.pl}: ukryta na stronie`);
          r.naStronie = z.widoczna;
        }
        k.dodajRekord(r.id, przed, structuredClone(r));
      }
      return k;
    });
    dolacz(w);
  }

  const sob = zmiany.find((z) => z.rodzaj === "sobota");
  if (sob && sob.rodzaj === "sobota") {
    const w = await baza.zmien("ustawienia", (u) => {
      const przed = structuredClone(u);
      u.sobotaSkoczow = sob.otwarta;
      return { przed, po: structuredClone(u) as Ustawienia };
    });
    const k = kartka("ustawienia");
    k.opisy.push(`Sobota ${dataKrotka(najblizszaSobota())} w Skoczowie: ${sob.otwarta ? "otwarte" : "zamknięte"}`);
    k.dodajRekord("ustawienia", w.przed, w.po);
    dolacz(k);
  }

  const dni = zmiany.filter((z) => z.rodzaj === "zamkniete" || z.rodzaj === "krotsze" || z.rodzaj === "otwarte");
  if (dni.length) {
    const w = await baza.zmien("wolne", (lista) => {
      const k = kartka("wolne");
      const { opisy } = k;
      for (const z of dni) {
        if (z.rodzaj !== "zamkniete" && z.rodzaj !== "krotsze" && z.rodzaj !== "otwarte") continue;
        const sal = MIASTO_HISTORIA[z.salon];
        if (z.rodzaj === "otwarte") {
          for (const w of lista.filter((x) => x.data === z.data && x.rodzaj !== "swieto")) {
            if (z.salon !== "oba" && w.salon !== "oba" && w.salon !== z.salon) continue;
            const przed = structuredClone(w);
            const i = lista.indexOf(w);
            if (z.salon !== "oba" && w.salon === "oba") {
              w.salon = z.salon === "skoczow" ? "wapienica" : "skoczow";
              k.dodajRekord(w.id, przed, structuredClone(w));
            } else {
              lista.splice(i, 1);
              k.dodajRekord(w.id, przed, null);
            }
          }
          opisy.push(`Zwykłe godziny: ${sal}, ${dataKrotka(z.data)}`);
          continue;
        }
        const nowy: DzienWolny = {
          id: noweId("dw"),
          data: z.data,
          salon: z.salon,
          nazwa: { ...NAZWY_WOLNEGO[z.rodzaj] },
          rodzaj: z.rodzaj,
          ...(z.rodzaj === "krotsze" ? { godziny: { od: z.od, do: z.do } } : {}),
        };
        const jest = lista.find((x) => x.data === z.data && x.salon === z.salon && x.rodzaj !== "swieto");
        if (jest) {
          const przed = structuredClone(jest);
          Object.assign(jest, { ...nowy, id: jest.id });
          if (z.rodzaj === "zamkniete") delete jest.godziny;
          k.dodajRekord(jest.id, przed, structuredClone(jest));
        } else {
          lista.push(nowy);
          k.dodajRekord(nowy.id, null, structuredClone(nowy));
        }
        opisy.push(z.rodzaj === "zamkniete" ? `Zamknięte: ${sal}, ${dataKrotka(z.data)}` : `Krótsze godziny: ${sal}, ${dataKrotka(z.data)}, ${godz(z.od)}–${godz(z.do)}`);
      }
      return k;
    });
    dolacz(w);
  }
}

/* ---------- cofanie (te same zasady co w panelu) ---------- */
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

const CofZmiana = z.object({ kolekcja: z.enum(["oprawki", "magazyn", "ustawienia", "wolne", "zamowienia_hurt"]), id: z.string(), przed: z.unknown(), po: z.unknown() });
type CofZmiana = z.infer<typeof CofZmiana>;

function zmianyWpisu(h: WpisHistorii): CofZmiana[] | null {
  const po = h.po as { pnZmiany?: unknown } | null | undefined;
  const surowe = po && typeof po === "object" && Array.isArray(po.pnZmiany) ? po.pnZmiany : h.rekordId && (h.przed !== undefined || h.po !== undefined) ? [{ kolekcja: h.kolekcja, id: h.rekordId, przed: h.przed ?? null, po: h.po ?? null }] : null;
  if (!surowe) return null;
  const w = z.array(CofZmiana).safeParse(surowe);
  return w.success ? w.data : null;
}

type ZId = { id: string };
function wstaw<T extends ZId>(lista: T[], id: string, wartosc: unknown) {
  const i = lista.findIndex((r) => r.id === id);
  if (wartosc == null) {
    if (i >= 0) lista.splice(i, 1);
  } else if (i >= 0) lista[i] = wartosc as T;
  else lista.push(wartosc as T);
}

async function obecny(x: CofZmiana): Promise<unknown> {
  if (x.kolekcja === "magazyn") {
    const m = await baza.czytaj("magazyn");
    return x.id === "automat" ? m.automat : (m.pozycje.find((p) => p.id === x.id) ?? null);
  }
  if (x.kolekcja === "ustawienia") return bezMotywu(await baza.czytaj("ustawienia"), x.po);
  const lista = (await baza.czytaj(x.kolekcja)) as readonly ZId[];
  return lista.find((r) => r.id === x.id) ?? null;
}

/* motyw panelu zmienia się bez historii: nie może blokować cofania innych ustawień (tak samo w panelu) */
const bezMotywu = (u: Ustawienia, po: unknown): Ustawienia => ({ ...u, motywPanelu: (po as Partial<Ustawienia> | null)?.motywPanelu ?? u.motywPanelu });

/** Przywraca rekord pod blokadą bazy, tylko gdy dalej wygląda jak "po". false = ktoś go w tej chwili zmienił. */
async function przywroc(x: CofZmiana): Promise<boolean> {
  const zListy = (lista: ZId[]) => {
    if (!rowne(lista.find((r) => r.id === x.id), x.po)) return false;
    wstaw(lista, x.id, x.przed);
    return true;
  };
  if (x.kolekcja === "magazyn")
    return baza.zmien("magazyn", (m) => {
      if (x.id !== "automat") return zListy(m.pozycje);
      if (!rowne(m.automat, x.po)) return false;
      m.automat = x.przed as typeof m.automat;
      return true;
    });
  if (x.kolekcja === "ustawienia")
    return baza.zmien("ustawienia", (u) => {
      if (!rowne(bezMotywu(u, x.po), x.po)) return false;
      const { motywPanelu } = u;
      for (const k of Object.keys(u)) delete (u as Record<string, unknown>)[k];
      Object.assign(u, structuredClone(x.przed), { motywPanelu });
      return true;
    });
  if (x.kolekcja === "oprawki") return baza.zmien("oprawki", zListy);
  if (x.kolekcja === "wolne") return baza.zmien("wolne", zListy);
  return baza.zmien("zamowienia_hurt", zListy);
}

/**
 * Cofa ostatnią zmianę zrobioną przez Telegram. Wpis jest najpierw rezerwowany w bazie (cofnieto), dopiero potem wracają
 * dane, więc dwa kliknięcia obsłużone przez dwie instancje nie cofną go dwa razy.
 */
export async function cofnijOstatnia(): Promise<{ wynik: "cofnieto"; opis: string } | { wynik: "nic" | "pozniej" }> {
  baza.odswiez();
  const h = (await baza.czytaj("historia")).find((x) => x.kto.id === KTO_TELEGRAM.id && !x.cofnieto && !!zmianyWpisu(x));
  if (!h) return { wynik: "nic" };
  return cofnijWpis(h);
}

/** Cofa jeden konkretny wpis Telegrama (przycisk "Cofnij" pod kartą oprawki), na tych samych zasadach. */
export async function cofnijWpisTg(id: string): Promise<{ wynik: "cofnieto"; opis: string } | { wynik: "nic" | "pozniej" }> {
  baza.odswiez();
  const h = (await baza.czytaj("historia")).find((x) => x.id === id && x.kto.id === KTO_TELEGRAM.id && !!zmianyWpisu(x));
  if (!h || h.cofnieto) return { wynik: "nic" };
  return cofnijWpis(h);
}

async function cofnijWpis(h: WpisHistorii): Promise<{ wynik: "cofnieto"; opis: string } | { wynik: "nic" | "pozniej" }> {
  const zm = zmianyWpisu(h);
  if (!zm) return { wynik: "nic" };
  for (const x of zm) if (!rowne(await obecny(x), x.po)) return { wynik: "pozniej" };
  const t = znacznik();
  const moje = await baza.zmien("historia", (lista) => {
    const w = lista.find((x) => x.id === h.id);
    if (!w || w.cofnieto) return false;
    w.cofnieto = t;
    return true;
  });
  if (!moje) return { wynik: "nic" };
  let ile = 0;
  try {
    for (const x of [...zm].reverse()) if (await przywroc(x)) ile++;
  } finally {
    if (!ile)
      await baza.zmien("historia", (lista) => {
        const w = lista.find((x) => x.id === h.id);
        if (w?.cofnieto === t) delete w.cofnieto;
      });
  }
  if (!ile) return { wynik: "pozniej" };
  await dopiszHistorie({ kto: { ...KTO_TELEGRAM }, kolekcja: h.kolekcja, akcja: "zmien", opis: `Cofnięte: ${h.opis}` });
  /* zdjęcia dodane tą zmianą (np. nowa oprawka z karty) znikają, jeśli nic ich już nie wskazuje (jak w panelu) */
  await sprzatnijZdjecia(zdjeciaDodane(zm), "telegram: cofniecie");
  return { wynik: "cofnieto", opis: h.opis };
}

/** Czy jest co cofać (do przycisku pod potwierdzeniem). */
export async function czyJestDoCofniecia(): Promise<boolean> {
  return (await baza.czytaj("historia")).some((x) => x.kto.id === KTO_TELEGRAM.id && !x.cofnieto && !!zmianyWpisu(x));
}
