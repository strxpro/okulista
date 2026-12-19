import "server-only";
import { createHash, randomInt } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { baza } from "@/server/baza";
import { Czas, Kolor, StanSalonow, type Oprawka, type StanTelegrama } from "@/server/typy";
import { magazynZdjec, plikiZdjecia } from "@/server/zdjecia";
import { sprzatnijZdjecia } from "@/server/zdjecia-sprzatanie";
import { dzisiaj, znacznik } from "@/lib/czas";
import { slug } from "@/lib/utils";
import { t, zl } from "@/i18n/slownik";
import { slowaKarty } from "@/i18n/telegram-karta";
import { akcja, BladTg, odpowiedzKlik, pobierzPlik, popraw, poprawPodpis, usunWiadomosc, wyslij, wyslijZdjecie } from "./api";
import { maKluczGroq, modelWizyjny } from "./groq";
import { BladZdjecia, dociagnij, jpegKarty, kadruj, przygotuj, ramkaOk, type Przygotowane, type Ramka, type Warianty } from "./obrobka";
import {
  KSZTALTY,
  kolorZNazwy,
  ksztaltZNazwy,
  kolorZPalety,
  najblizszyKolor,
  nazwaOpisowa,
  opisMaterialu,
  opisZSzablonu,
  slowaWyszukiwarki,
  wagaSzacunkowa,
  type KolorOprawki,
  type Ksztalt,
} from "./opisy";
import { zPodpisu, type ZPodpisu } from "./podpis";
import { innyOpis, polaZTekstu, przetlumacz, ramkaZRozpoznania, rozpoznaj, type Rozpoznanie, type WynikRozpoznania } from "./rozpoznanie";
import { czytajStan, zmienStan } from "./stan";
import { ustawieniaBota } from "./teksty";
import { e, log, poOdpowiedzi, sen, type Klawiatura, type Przycisk } from "./wspolne";
import { cofnijWpisTg, zapiszHistorieTg } from "./zmiany";

/*
 * Karta oprawki w bocie Telegram: właściciel wysyła 1-4 zdjęcia (album) z podpisem albo bez, bot obrabia zdjęcia,
 * rozpoznaje oprawkę (Groq, gdy jest), czyta podpis ("Ray-Ban Clubmaster 590 zł, 2 w Skoczowie") i wysyła JEDNĄ kartę:
 * zdjęcie po obróbce, podpis z danymi i przyciski, które edytują tę samą wiadomość. "Dodaj na stronę" zapisuje oprawkę
 * z wpisem w historii (kto: Telegram), więc cofanie w bocie i w panelu działa jak przy innych zmianach.
 * Ta sama karta dla istniejącej oprawki ("Kryształ", "pokaż Kryształ"): cena, stan, nowość, ukrycie, opis, "Zapisz zmiany".
 *
 * Zasady serverless (ARCH.md, rozdział telegram): stan kart leży w kolekcji "telegram" (szkice), każda zmiana idzie przez
 * zmienStan (kolejka w procesie, wersja w Supabase), więc szybkie kliknięcia się nie gubią. Kartę edytuje naraz jedno
 * zapytanie (dzierżawa "edytor"): pisze najnowszą wersję i sprawdza, czy w międzyczasie nie przyszła nowsza. Seria
 * kliknięć daje więc kilka edycji, nie po jednej na kliknięcie, a karta zawsze kończy na ostatnim stanie. Edycja tylko,
 * gdy tekst albo przyciski naprawdę się zmieniły. Zero zegarów: wygasanie (24 h) sprawdza każda wiadomość właściciela.
 */
const WAZNOSC_MS = 24 * 3600_000;
const MAKS_OTWARTYCH = 3;
const MAKS_ZDJEC = 4;
export const MAKS_BAJTOW = 12 * 1024 * 1024;
/* dzierżawa odnawia się przy każdej edycji; dłuższa niż limit jednego zapytania do Telegrama (15 s) */
const DZIERZAWA_MS = 30_000;
/* przerwa między kolejnymi edycjami tej samej karty: seria kliknięć składa się w jedną edycję, poniżej limitów Telegrama */
const ODSTEP_EDYCJI_MS = 350;
const ALBUM_MS = 1500;
const CZEKA_NA_ZDJECIE_MS = 15 * 60_000;

/* ---------- schemat karty (w stanie bota: StanTelegrama.szkice) ---------- */
const T3 = z.object({ pl: z.string().max(500), en: z.string().max(500), it: z.string().max(500) });
const Pola = z.object({
  nazwa: z.string().max(60),
  cena: z.number().int().min(0).max(200_000),
  typ: z.enum(["korekcyjne", "przeciwsloneczne"]).nullable(),
  dla: z.enum(["damskie", "meskie", "unisex"]).nullable(),
  material: z.enum(["metal", "acetat"]).nullable(),
  tytan: z.boolean().default(false),
  ksztalt: z.enum(KSZTALTY as [Ksztalt, ...Ksztalt[]]).nullable(),
  kolory: z.array(Kolor).max(3),
  materialOpis: T3,
  opis: T3,
  opisZrodlo: z.enum(["szablon", "groq", "wlasny", "oprawka"]),
  wymiar: z.string().max(20),
  waga: z.number().int().min(1).max(200),
  wagaZnana: z.boolean(),
  stan: StanSalonow,
  stanZnany: z.boolean(),
  nowosc: z.boolean(),
  aktywna: z.boolean(),
  slowaModelu: z.string().max(300).default(""),
});
type Pola = z.infer<typeof Pola>;
const STATUSY = ["zbiera", "obrabia", "czeka", "zapisuje", "dodana", "zapisana", "odrzucona", "wygasla", "cofnieta", "blad"] as const;
const Szkic = z.object({
  id: z.string().regex(/^[a-z0-9]{8}$/),
  rodzaj: z.enum(["nowa", "istniejaca", "czekaNaZdjecie"]),
  t: Czas,
  status: z.enum(STATUSY),
  grupa: z.string().max(64).optional(),
  zdjecia: z.array(z.object({ mid: z.number().int(), fileId: z.string().max(256), plik: z.string().max(80).optional() })).max(MAKS_ZDJEC).default([]),
  podpis: z.string().max(1000).default(""),
  wiadomosc: z.number().int().optional(),
  zdjecieKarty: z.boolean().default(true),
  oprawkaId: z.string().max(80).optional(),
  bazowa: Pola.optional(),
  wpis: z.string().max(60).optional(),
  podsumowanie: z.string().max(600).optional(),
  wersja: z.number().int().default(0),
  pokazana: z.number().int().default(-1),
  odcisk: z.string().max(40).optional(),
  edytor: z.object({ kto: z.string().max(16), do: z.number() }).optional(),
  /* kiedy (ms) ostatnio poszła edycja tej karty: odstęp liczy się między zapytaniami, nie tylko w jednej pętli */
  edytowano: z.number().optional(),
  pytanie: z.object({ mid: z.number().int(), o: z.enum(["nazwa", "opis", "cena"]) }).optional(),
  rozpoznano: z.enum(["tak", "brak"]).default("brak"),
  /* bez rozpoznania, bo Groq kazał zwolnić (429): karta mówi "za moment spróbuję" i ma "Rozpoznaj ponownie" */
  rozpoznanieLimit: z.boolean().default(false),
  /* jedno ponowienie w tle jest zaplanowane (karta obiecuje "spróbuję sam"); po próbie bez wyniku karta zostaje z przyciskiem */
  ponowienie: z.boolean().default(false),
  /* kiedy (ms) kliknięto "Rozpoznaj ponownie": drugi klik w tym czasie nie pyta Groq drugi raz */
  rozpoznaje: z.number().optional(),
  /* pola, z którymi karta wyszła (bez zmian właściciela) i kolor z heurystyki: późne rozpoznanie uzupełnia tylko to,
     czego właściciel nie ruszył */
  startowe: Pola.optional(),
  kolorHeur: z.string().max(20).optional(),
  /* tło zdjęcia: wygaszone (nierówne tło, np. drewno) albo pierwsza karta = prośba o jasne, gładkie tło na karcie */
  wskazTlo: z.boolean().default(false),
  nieOprawka: z.boolean().default(false),
  wariant: z.number().int().default(0),
  poprzednie: z.array(z.string().max(500)).max(6).default([]),
  pola: Pola.optional(),
});
type Szkic = z.infer<typeof Szkic>;
type StatusSzkicu = Szkic["status"];
const OTWARTE: ReadonlySet<StatusSzkicu> = new Set<StatusSzkicu>(["zbiera", "obrabia", "czeka", "zapisuje"]);
const otwarta = (s: Szkic) => s.rodzaj !== "czekaNaZdjecie" && OTWARTE.has(s.status);

function lista(st: StanTelegrama): Szkic[] {
  return (st.szkice ?? []).flatMap((x) => {
    const w = Szkic.safeParse(x);
    return w.success ? [w.data] : [];
  });
}
/* otwarte zostają zawsze, zamknięte najwyżej 3 dni i razem nie więcej niż 12 */
function przytnij(l: Szkic[]): Szkic[] {
  const teraz = Date.now();
  const zostaja = l.filter((s) => otwarta(s) || (s.rodzaj === "czekaNaZdjecie" ? s.status === "czeka" && teraz - Date.parse(s.t) < CZEKA_NA_ZDJECIE_MS : teraz - Date.parse(s.t) < 3 * 86_400_000));
  const otw = zostaja.filter(otwarta);
  const reszta = zostaja.filter((s) => !otwarta(s)).slice(-Math.max(0, 12 - otw.length));
  return zostaja.filter((s) => otw.includes(s) || reszta.includes(s));
}
/** Zmiana listy kart w stanie bota. fn może policzyć się drugi raz (Supabase), więc nie robi nic na zewnątrz. */
const zmienSzkice = <W>(fn: (l: Szkic[]) => W) =>
  zmienStan((st) => {
    const l = lista(st);
    const w = fn(l);
    st.szkice = przytnij(l);
    return w;
  });
const zmienSzkic = <W>(id: string, fn: (s: Szkic) => W) => zmienSzkice((l) => {
  const s = l.find((x) => x.id === id);
  return s ? fn(s) : null;
});
const noweId = () => Array.from({ length: 8 }, () => "abcdefghijkmnpqrstuvwxyz23456789"[randomInt(32)]).join("");
const skrot = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 16);
const adresStrony = () => (process.env.ADRES_STRONY || "http://localhost:3000").replace(/\/+$/, "");
const linkOprawki = (id: string) => `${adresStrony()}/oprawki/${id}`;

async function slowaK() {
  const { j } = await ustawieniaBota();
  return t(slowaKarty, j);
}
type SlowaK = Awaited<ReturnType<typeof slowaK>>;

/* ---------- wygląd karty ---------- */
const SALON_KARTY = { skoczow: "Skoczów", wapienica: "Wapienica" } as const;

function pytania(p: Pola, sk: SlowaK): string[] {
  const q: string[] = [];
  if (!p.stanZnany) q.push(sk.pytania.stan);
  if (!p.typ) q.push(sk.pytania.typ);
  if (!p.dla) q.push(sk.pytania.dla);
  if (!p.material) q.push(sk.pytania.material);
  if (!p.cena) q.push(sk.pytania.cena);
  return q;
}

function liczbaZmian(s: Szkic): number {
  if (!s.bazowa || !s.pola) return 0;
  const a = s.bazowa,
    b = s.pola;
  return [a.cena !== b.cena, a.stan.skoczow !== b.stan.skoczow, a.stan.wapienica !== b.stan.wapienica, a.nowosc !== b.nowosc, a.aktywna !== b.aktywna, a.opis.pl !== b.opis.pl].filter(Boolean).length;
}

function podpisKarty(s: Szkic, sk: SlowaK): string {
  const p = s.pola!;
  const nowa = s.rodzaj === "nowa";
  const naglowek = nowa ? sk.naglowekNowa : `${sk.naglowekIstniejaca}${p.aktywna ? "" : `, <i>${sk.ukryta}</i>`}`;
  const cechy = [p.cena ? zl(p.cena) : sk.cenaBrak, p.typ ? sk.typ[p.typ] : "", p.dla ? sk.dla[p.dla] : "", p.material ? sk.material[p.material] : ""].filter(Boolean).join(" · ");
  const suma = p.stan.skoczow + p.stan.wapienica;
  const stan = !p.stanZnany ? sk.stanNieznany : suma === 0 ? sk.naZamowienie : sk.stan(p.stan.skoczow, p.stan.wapienica);
  const zdjec = s.zdjecia.filter((z) => z.plik).length;
  const q = pytania(p, sk);
  const linie = [
    naglowek,
    `<b>${e(p.nazwa)}</b>`,
    cechy,
    p.kolory.length ? sk.kolor(p.kolory.map((k) => e(k.nazwa.pl)).join(", ")) : "",
    [p.wymiar ? sk.wymiar(e(p.wymiar)) : sk.wymiarBrak, sk.waga(p.waga, !p.wagaZnana)].join(" · "),
    stan,
    [sk.nowosc(p.nowosc), nowa && zdjec > 1 ? sk.zdjec(zdjec) : "", !nowa && liczbaZmian(s) ? sk.zmiany(liczbaZmian(s)) : ""].filter(Boolean).join(" · "),
  ].filter(Boolean);
  const dol = [
    q.length ? `${sk.pytanie} ${q.join(" ")}` : "",
    nowa && s.nieOprawka ? `<i>${sk.nieOprawka}</i>` : "",
    nowa && s.rozpoznano === "brak" && s.rozpoznanieLimit
      ? `<i>${s.ponowienie ? sk.bezRozpoznaniaLimit : sk.bezRozpoznaniaLimitRecznie}</i>`
      : nowa && s.rozpoznano === "brak" && q.length
        ? `<i>${sk.bezRozpoznania}</i>`
        : "",
    p.opisZrodlo === "wlasny" && !p.opis.en && !p.opis.it ? `<i>${sk.opisBezTlumaczenia}</i>` : "",
    nowa && s.wskazTlo ? `<i>${sk.tlo}</i>` : "",
    `<i>${sk.wskazowka}</i>`,
  ].filter(Boolean);
  const gora = linie.join("\n");
  const reszta = dol.join("\n");
  /* podpis zdjęcia: najwyżej 1024 znaki; skracamy tylko opis */
  const miejsce = 1000 - gora.length - reszta.length - 20;
  let opis = p.opis.pl;
  if (opis.length > miejsce) opis = `${opis.slice(0, Math.max(40, miejsce - 1)).replace(/\s+\S*$/, "")}…`;
  return [gora, "", `<i>${e(opis)}</i>`, "", reszta].join("\n").slice(0, 1024);
}

const k = (id: string, a: string): string => `k:${id}:${a}`;
const p_ = (text: string, callback_data: string): Przycisk => ({ text, callback_data });

function przyciskiKarty(s: Szkic, sk: SlowaK): Klawiatura {
  const p = s.pola!;
  const id = s.id;
  const P = sk.przycisk;
  const r: Klawiatura = [
    [p_("−50", k(id, "c-50")), p_("−10", k(id, "c-10")), p_(p.cena ? zl(p.cena) : sk.cenaBrak, k(id, "cw")), p_("+10", k(id, "c+10")), p_("+50", k(id, "c+50"))],
    [p_("−", k(id, "s-")), p_(`${SALON_KARTY.skoczow} ${p.stan.skoczow}`, k(id, "sk")), p_("+", k(id, "s+"))],
    [p_("−", k(id, "w-")), p_(`${SALON_KARTY.wapienica} ${p.stan.wapienica}`, k(id, "wa")), p_("+", k(id, "w+"))],
  ];
  const suma = p.stan.skoczow + p.stan.wapienica;
  r.push([p_(`${P.wSalonie}${p.stanZnany && suma > 0 ? " ✓" : ""}`, k(id, "jest")), p_(`${P.naZamowienie}${p.stanZnany && suma === 0 ? " ✓" : ""}`, k(id, "zam"))]);
  if (s.rodzaj === "nowa") {
    const przel: Przycisk[] = [];
    if (p.typ) przel.push(p_(`${p.typ === "korekcyjne" ? P.korekcyjne : P.przeciwsloneczne} ⇄`, k(id, "t")));
    if (p.dla) przel.push(p_(`${p.dla === "damskie" ? P.damskie : p.dla === "meskie" ? P.meskie : P.unisex} ⇄`, k(id, "d")));
    if (p.material) przel.push(p_(`${p.material === "metal" ? P.metal : P.acetat} ⇄`, k(id, "m")));
    if (przel.length) r.push(przel);
    if (!p.typ) r.push([p_(P.korekcyjne, k(id, "t=k")), p_(P.przeciwsloneczne, k(id, "t=p"))]);
    if (!p.dla) r.push([p_(P.damskie, k(id, "d=d")), p_(P.meskie, k(id, "d=m")), p_(P.unisex, k(id, "d=u"))]);
    if (!p.material) r.push([p_(P.metal, k(id, "m=m")), p_(P.acetat, k(id, "m=a"))]);
    r.push([p_(P.nowosc(p.nowosc), k(id, "n")), p_(P.innyOpis, k(id, "o"))]);
    r.push([p_(P.zmienNazwe, k(id, "en")), p_(P.zmienOpis, k(id, "eo"))]);
    if (s.rozpoznano === "brak" && maKluczGroq()) r.push([p_(P.rozpoznaj, k(id, "r"))]);
    r.push([p_(P.dodaj, k(id, "ok")), p_(P.odrzuc, k(id, "x"))]);
  } else {
    r.push([p_(P.nowosc(p.nowosc), k(id, "n")), p_(p.aktywna ? P.ukryj : P.pokaz, k(id, "h"))]);
    r.push([p_(P.zmienOpis, k(id, "eo")), p_(P.innyOpis, k(id, "o"))]);
    r.push([p_(P.zapisz, k(id, "ok")), p_(P.zamknij, k(id, "x"))]);
  }
  return r;
}

/** Tekst i przyciski karty w każdym stanie (także po dodaniu, odrzuceniu, wygaśnięciu). */
function wyglad(s: Szkic, sk: SlowaK): { tekst: string; przyciski: Klawiatura } {
  const nazwa = e(s.pola?.nazwa ?? "");
  const cofnij = [[p_(sk.przycisk.cofnij, k(s.id, "cof"))]];
  switch (s.status) {
    case "dodana":
      return { tekst: sk.koniec.dodano(`<b>${nazwa}</b>`, linkOprawki(s.oprawkaId ?? "")), przyciski: cofnij };
    case "zapisana":
      return { tekst: sk.koniec.zapisano(`<b>${nazwa}</b>`, linkOprawki(s.oprawkaId ?? ""), e(s.podsumowanie ?? "")), przyciski: cofnij };
    case "odrzucona":
      return { tekst: s.rodzaj === "nowa" ? sk.koniec.odrzucono : sk.koniec.zamknieto, przyciski: [] };
    case "wygasla":
      return { tekst: sk.koniec.wygasla, przyciski: [] };
    case "cofnieta":
      return { tekst: s.rodzaj === "nowa" ? sk.koniec.cofnieto : sk.koniec.cofnietoZmiany, przyciski: [] };
    case "blad":
      return { tekst: sk.komunikat.bladZdjecia, przyciski: [] };
    default:
      return { tekst: podpisKarty(s, sk), przyciski: przyciskiKarty(s, sk) };
  }
}

/**
 * Doprowadza kartę w Telegramie do najnowszej wersji. Naraz pisze jedno zapytanie (dzierżawa); inne tylko podbijają
 * wersję i wychodzą, a piszący po każdej edycji sprawdza, czy nie ma nowszej. Edycja tylko, gdy coś się zmieniło.
 */
async function odswiezKarte(czat: number, id: string): Promise<void> {
  const ja = noweId();
  const sk = await slowaK();
  for (let i = 0; i < 40; i++) {
    const teraz = Date.now();
    const w0 = await zmienSzkic(id, (s) => {
      if (!s.wiadomosc || !s.pola) return null;
      if (s.pokazana >= s.wersja) {
        if (s.edytor?.kto === ja) delete s.edytor;
        return null;
      }
      if (s.edytor && s.edytor.kto !== ja && s.edytor.do > teraz) return null;
      s.edytor = { kto: ja, do: teraz + DZIERZAWA_MS };
      /* poprzednia edycja (z tego albo innego zapytania) była przed chwilą: czekamy z dzierżawą w ręku, a kliknięcia
         z tego czasu tylko podbijają wersję, więc seria składa się w jedną edycję */
      return { s: structuredClone(s), czekaj: Math.max(0, (s.edytowano ?? 0) + ODSTEP_EDYCJI_MS - teraz) };
    });
    if (!w0) return;
    if (w0.czekaj > 0) {
      await sen(w0.czekaj);
      continue;
    }
    const w = w0.s;
    const { tekst, przyciski } = wyglad(w, sk);
    const odcisk = skrot(tekst + JSON.stringify(przyciski));
    let ok = true;
    const edycja = odcisk !== w.odcisk;
    if (edycja) {
      try {
        if (w.zdjecieKarty) await poprawPodpis(czat, w.wiadomosc!, tekst, przyciski);
        else await popraw(czat, w.wiadomosc!, tekst, przyciski);
      } catch (err) {
        ok = false;
        log("karta: edycja", err instanceof Error ? err.message.slice(0, 120) : "?");
      }
    }
    const po = Date.now();
    const dalej = await zmienSzkic(id, (s) => {
      if (edycja) s.edytowano = po;
      if (ok) {
        s.pokazana = Math.max(s.pokazana, w.wersja);
        s.odcisk = odcisk;
      }
      /* nic nowszego (albo błąd): dzierżawa wolna od razu, następne kliknięcie edytuje samo */
      const nowsza = ok && s.wersja > s.pokazana;
      if (!nowsza && s.edytor?.kto === ja) delete s.edytor;
      return nowsza;
    });
    if (!dalej) return;
  }
  await zmienSzkic(id, (s) => {
    if (s.edytor?.kto === ja) delete s.edytor;
  });
}

/* ---------- pola z podpisu i rozpoznania ---------- */
const wielka = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function koloryZ(r: Rozpoznanie | null, kolorHeur: string): KolorOprawki[] {
  const wynik: KolorOprawki[] = [];
  for (const k0 of r?.kolory ?? []) {
    const pal = kolorZNazwy(k0.pl);
    const kol = pal ? kolorZPalety(pal) : { slug: slug(k0.pl) || "kolor", nazwa: { pl: wielka(k0.pl), en: wielka(k0.en), it: wielka(k0.it) }, hex: k0.hex.toLowerCase() };
    if (/^[a-z0-9][a-z0-9_-]*$/.test(kol.slug) && !wynik.some((x) => x.slug === kol.slug)) wynik.push(kol);
  }
  return wynik.length ? wynik.slice(0, 3) : [kolorZPalety(najblizszyKolor(kolorHeur))];
}

function polaStartowe(zp: ZPodpisu, r: Rozpoznanie | null, kolorHeur: string, przetlumaczony: { en: string; it: string } | null): Pola {
  /* kolor nazwany w podpisie właściciela ("Lotnicze srebrne") wygrywa z modelem */
  const zPodpisu =
    (zp.nazwa ?? "")
      .split(/[\s,;.]+/)
      .map((w) => (w.length > 2 ? kolorZNazwy(w) : null))
      .find((k) => k) ?? null;
  const pierwszy = zPodpisu ? kolorZPalety(zPodpisu) : null;
  /* bez modelu drugi kolor z heurystyki byłby zgadywaniem (tło), więc wtedy tylko kolor z podpisu */
  const kolory = pierwszy ? [pierwszy, ...(r?.kolory.length ? koloryZ(r, kolorHeur).filter((k) => k.slug !== pierwszy.slug) : [])].slice(0, 3) : koloryZ(r, kolorHeur);
  const typ = zp.typ ?? r?.typ ?? null;
  const dla = zp.dla ?? r?.dla ?? null;
  const material = zp.material ?? r?.material ?? null;
  const tytan = zp.tytan ?? r?.tytan ?? false;
  const ksztalt = r?.ksztalt ?? ksztaltZNazwy(zp.nazwa ?? "");
  /* model nie widzi oprawki (kot, pusty stół): jego nazwa i opisy mówiłyby o tym, co jest na zdjęciu, nie o oprawce */
  const nieOprawka = r?.czyOprawka === false;
  const nazwa = (zp.nazwa ?? (nieOprawka ? null : r?.nazwa) ?? nazwaOpisowa(kolory[0], ksztalt)).slice(0, 60);
  const stanZnany = !!(zp.naZamowienie || zp.stan || zp.wSalonie);
  const stan = zp.naZamowienie ? { skoczow: 0, wapienica: 0 } : zp.stan ? { skoczow: zp.stan.skoczow ?? 0, wapienica: zp.stan.wapienica ?? 0 } : zp.wSalonie ? { skoczow: 1, wapienica: 0 } : { skoczow: 0, wapienica: 0 };
  /* model widział inny kolor niż ten z podpisu: jego teksty mówiłyby o złym kolorze, więc szablon (i "Inny opis" pod ręką) */
  const kolorInny = !!zPodpisu && (r?.kolory ?? []).length > 0 && kolorZNazwy(r?.kolory[0]?.pl ?? "")?.pl !== zPodpisu.pl;
  const zModelu = (!zp.material || zp.material === r?.material) && !kolorInny && !nieOprawka;
  const materialOpis = r?.materialOpis && zModelu ? r.materialOpis : opisMaterialu(material ?? "acetat", kolory[0]?.nazwa.pl, tytan);
  const opisModelu = kolorInny || nieOprawka ? null : (r?.opis ?? null);
  let opis = opisModelu ?? opisZSzablonu({ material, kolor: kolory[0]?.nazwa.pl, ksztalt, typ }, 0);
  let opisZrodlo: Pola["opisZrodlo"] = opisModelu ? "groq" : "szablon";
  if (zp.opis) {
    /* bez tłumaczenia puste en/it: strona pokaże wtedy opis właściciela po polsku (tekst() w slownik.ts), a nie inny
       tekst z szablonu, który mówiłby co innego niż polski */
    opis = { pl: zp.opis, en: przetlumaczony?.en ?? "", it: przetlumaczony?.it ?? "" };
    opisZrodlo = "wlasny";
  }
  return {
    nazwa,
    cena: zp.cena ?? 0,
    typ,
    dla,
    material,
    tytan,
    ksztalt,
    kolory,
    materialOpis,
    opis,
    opisZrodlo,
    wymiar: zp.wymiar ?? "",
    waga: zp.waga ?? wagaSzacunkowa(material, typ),
    wagaZnana: !!zp.waga,
    stan,
    stanZnany,
    nowosc: zp.nowosc ?? true,
    aktywna: true,
    slowaModelu: nieOprawka ? "" : (r?.slowa ?? "").slice(0, 300),
  };
}

/** Ramka do kadru: od modelu (wie, co jest oprawką), dociągnięta do brzegów; bez modelu sama heurystyka. */
function ramkaDoKadru(p: Przygotowane, r: Rozpoznanie | null): Ramka {
  const g = ramkaZRozpoznania(r, p.podglad.w, p.podglad.h);
  const wynik = ramkaOk(g) ? dociagnij(p, g) : p.ramka;
  const f = (x: Ramka | null) => (x ? [x.x, x.y, x.w, x.h].map((v) => v.toFixed(2)).join(",") : "-");
  log("kadr", `model ${f(g)}`, `heurystyka ${f(p.ramka)}`, `wynik ${f(wynik)}`);
  return wynik;
}

/**
 * Późne rozpoznanie na karcie, którą właściciel mógł już zmieniać: każde pole, które stoi tak jak przy wysłaniu karty
 * (startowe), bierze wartość z rozpoznania; to, co właściciel zmienił (przyciskiem albo odpowiedzią), zostaje.
 * Opis od modelu zastępuje tylko opis z szablonu i tylko gdy cechy, o których mówi, zostały te same.
 */
function scal(teraz: Pola, startowe: Pola, swieze: Pola): Pola {
  const rowne = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const wynik: Pola = structuredClone(teraz);
  const w = wynik as Record<keyof Pola, unknown>;
  for (const kl of Object.keys(swieze) as (keyof Pola)[]) {
    if (kl === "opis" || kl === "opisZrodlo" || kl === "materialOpis" || kl === "waga") continue;
    if (rowne(teraz[kl], startowe[kl])) w[kl] = structuredClone(swieze[kl]);
  }
  const cechyJakWModelu = wynik.material === swieze.material && wynik.typ === swieze.typ && wynik.tytan === swieze.tytan && rowne(wynik.kolory, swieze.kolory);
  if (teraz.opisZrodlo === "szablon" && rowne(teraz.opis, startowe.opis) && cechyJakWModelu) {
    wynik.opis = swieze.opis;
    wynik.opisZrodlo = swieze.opisZrodlo;
  } else if (wynik.opisZrodlo === "szablon") {
    wynik.opis = opisZSzablonu({ material: wynik.material, kolor: wynik.kolory[0]?.nazwa.pl, ksztalt: wynik.ksztalt, typ: wynik.typ }, 0);
  }
  wynik.materialOpis =
    rowne(teraz.materialOpis, startowe.materialOpis) && cechyJakWModelu
      ? swieze.materialOpis
      : opisMaterialu(wynik.material ?? "acetat", wynik.kolory[0]?.nazwa.pl, wynik.tytan && wynik.material === "metal");
  if (!wynik.wagaZnana) wynik.waga = wagaSzacunkowa(wynik.material, wynik.typ);
  return wynik;
}

/** Pola opisu po zmianie cech (materiał, typ): opis z szablonu idzie za cechami, własny i od Groq zostaje. */
function przeliczOpisy(p: Pola) {
  p.materialOpis = opisMaterialu(p.material ?? "acetat", p.kolory[0]?.nazwa.pl, p.tytan && p.material === "metal");
  if (p.opisZrodlo === "szablon") p.opis = opisZSzablonu({ material: p.material, kolor: p.kolory[0]?.nazwa.pl, ksztalt: p.ksztalt, typ: p.typ }, 0);
  if (!p.wagaZnana) p.waga = wagaSzacunkowa(p.material, p.typ);
}

/* ---------- zdjęcia od właściciela ---------- */
export type ZdjecieWiadomosci = { mid: number; fileId: string; rozmiar?: number; grupa?: string; podpis: string };

export async function zdjecieOdWlasciciela(czat: number, z0: ZdjecieWiadomosci): Promise<void> {
  const start = Date.now();
  const sk = await slowaK();
  await sprzatnij(czat);
  if (z0.rozmiar && z0.rozmiar > MAKS_BAJTOW) {
    await wyslij(czat, sk.komunikat.zaDuzeZdjecie);
    return;
  }
  const teraz = znacznik();
  type Decyzja = { co: "nic" } | { co: "dolaczone" } | { co: "pozne"; id: string } | { co: "limit"; n: number } | { co: "nowy"; id: string; album: boolean };
  const d = await zmienSzkice((l): Decyzja => {
    if (z0.grupa) {
      const s = l.find((x) => x.rodzaj === "nowa" && x.grupa === z0.grupa);
      if (s) {
        if (s.zdjecia.some((x) => x.mid === z0.mid) || s.zdjecia.length >= MAKS_ZDJEC) return { co: "nic" };
        s.zdjecia.push({ mid: z0.mid, fileId: z0.fileId });
        if (!s.podpis && z0.podpis) s.podpis = z0.podpis.slice(0, 1000);
        if (s.status === "zbiera") return { co: "dolaczone" };
        if (s.status === "obrabia" || s.status === "czeka") return { co: "pozne", id: s.id };
        return { co: "nic" };
      }
    }
    const otw = l.filter(otwarta).length;
    if (otw >= MAKS_OTWARTYCH) return { co: "limit", n: otw };
    let podpis = z0.podpis;
    /* "dodaj oprawkę Ray-Ban 590 zł", a zdjęcie przyszło osobno bez podpisu */
    const czeka = [...l].reverse().find((x) => x.rodzaj === "czekaNaZdjecie" && x.status === "czeka" && Date.now() - Date.parse(x.t) < CZEKA_NA_ZDJECIE_MS);
    if (czeka) {
      if (!podpis) podpis = czeka.podpis;
      czeka.status = "odrzucona";
    }
    const s: Szkic = Szkic.parse({
      id: noweId(),
      rodzaj: "nowa",
      t: teraz,
      status: z0.grupa ? "zbiera" : "obrabia",
      grupa: z0.grupa,
      zdjecia: [{ mid: z0.mid, fileId: z0.fileId }],
      podpis: podpis.slice(0, 1000),
    });
    l.push(s);
    return { co: "nowy", id: s.id, album: !!z0.grupa };
  });
  if (d.co === "limit") {
    await wyslij(czat, sk.komunikat.zaDuzo(d.n));
    return;
  }
  if (d.co === "nic" || d.co === "dolaczone") return;
  await akcja(czat, "upload_photo");
  if (d.co === "pozne") {
    await dolaczZdjecie(czat, d.id, z0);
    return;
  }
  if (d.album) {
    /* reszta albumu przychodzi osobnymi aktualizacjami w ciągu ułamka sekundy: dajemy im chwilę na dopisanie się */
    await sen(ALBUM_MS);
    await zmienSzkic(d.id, (s) => {
      if (s.status === "zbiera") s.status = "obrabia";
    });
  }
  await przetworz(czat, d.id, start);
}

/**
 * Zapis wariantów jednego zdjęcia; nazwa = slug nazwy oprawki + hasz treści i id karty. Id karty w haszu: to samo zdjęcie
 * wysłane dwa razy daje dwa komplety plików, więc Odrzuć, Cofnij albo wygaśnięcie jednej karty nie zabiera zdjęć oprawce
 * dodanej z drugiej. Nazwa dalej wskazuje zawsze tę samą treść (pamięć "immutable").
 */
async function wgraj(w: Warianty, nazwaRobocza: string, idKarty: string): Promise<string> {
  const hasz = createHash("sha256").update(w.hasz).update(idKarty).digest("hex").slice(0, 12);
  const plik = `${slug(nazwaRobocza).slice(0, 40).replace(/-+$/, "") || "oprawka"}-${hasz}`;
  const m = magazynZdjec();
  await Promise.all(w.pliki.map((x) => m.zapisz(`${plik}${x.przyrostek}.webp`, x.dane, "image/webp")));
  return plik;
}

async function usunPliki(pliki: string[]) {
  if (!pliki.length) return;
  try {
    await magazynZdjec().usun(pliki.flatMap(plikiZdjecia));
  } catch (err) {
    log("zdjecia: usuwanie", err instanceof Error ? err.message.slice(0, 100) : "?");
  }
}

async function przetworz(czat: number, id: string, start: number): Promise<void> {
  const sk = await slowaK();
  const s0 = (await zmienSzkic(id, (s) => (s.status === "obrabia" ? structuredClone(s) : null))) as Szkic | null;
  if (!s0) return;
  const zdjecia = [...s0.zdjecia].sort((a, b) => a.mid - b.mid);
  const wgrane: string[] = [];
  try {
    const t0 = Date.now();
    const dane = await Promise.all(zdjecia.map((z1) => pobierzPlik(z1.fileId, MAKS_BAJTOW)));
    const t1 = Date.now();
    const p0 = await przygotuj(dane[0]);
    const t2 = Date.now();
    const zp = zPodpisu(s0.podpis);
    /* model patrzy na pierwsze zdjęcie, a w tym czasie obrabiają się pozostałe z albumu (ich kadr nie zależy od modelu) */
    type ZModelu = [WynikRozpoznania, { en: string; it: string } | null];
    const modelP = Promise.all([rozpoznaj(p0.podglad, s0.podpis), zp.opis ? przetlumacz(zp.opis) : Promise.resolve(null)])
      .then((x): { x: ZModelu; t: number } => ({ x, t: Date.now() }))
      .catch((): { x: ZModelu; t: number } => ({ x: [{ r: null }, null], t: Date.now() }));
    /* reszta albumu naraz: dekodowanie i webp w sharp (wątki libuv) zachodzą na pętle po pikselach innego zdjęcia */
    const resztaP: Promise<Warianty[]> = Promise.all(
      dane.slice(1).map(async (d) => {
        const p = await przygotuj(d);
        return kadruj(p, p.ramka);
      }),
    );
    resztaP.catch(() => undefined); /* błąd i tak wychodzi niżej przy await; tu tylko, żeby nie był "nieobsłużony" */
    const {
      x: [{ r, limitSek }, tl],
      t: t3,
    } = await modelP;
    const pola = polaStartowe(zp, r, p0.kolor, tl);
    const pierwsze = await kadruj(p0, ramkaDoKadru(p0, r));
    const reszta = await resztaP;
    const t4 = Date.now();
    const wyniki: { mid: number; plik: string; karta: Buffer }[] = [];
    for (const [i, w] of [pierwsze, ...reszta].entries()) {
      const plik = await wgraj(w, pola.nazwa, id);
      wgrane.push(plik);
      wyniki.push({ mid: zdjecia[i].mid, plik, karta: w.karta });
    }
    log("karta oprawki: czasy", `pobranie ${t1 - t0} ms, przygotowanie ${t2 - t1} ms, model ${t3 - t2} ms, kadr ${t4 - Math.max(t3, t2)} ms, zapis ${Date.now() - t4} ms`);
    const rozpoznano: Szkic["rozpoznano"] = r ? "tak" : "brak";
    /* ponowienie w tle planujemy przed zapisem karty: jej tekst obiecuje "spróbuję sam" tylko, gdy to naprawdę nastąpi */
    const budzetPonowienia = !r && limitSek !== undefined ? budzetNaPonowienie(limitSek, start) : null;
    const wygaszone = [pierwsze, ...reszta].some((w) => w.tlo === "wygaszone");
    const gotowa = await zmienSzkice((l) => {
      const s = l.find((x) => x.id === id);
      if (!s || s.status !== "obrabia") return null;
      s.zdjecia = s.zdjecia.map((z1) => ({ ...z1, plik: wyniki.find((w) => w.mid === z1.mid)?.plik ?? z1.plik }));
      s.pola = pola;
      s.startowe = structuredClone(pola);
      s.kolorHeur = p0.kolor;
      s.rozpoznano = rozpoznano;
      s.rozpoznanieLimit = !r && limitSek !== undefined;
      s.ponowienie = budzetPonowienia !== null;
      s.nieOprawka = r?.czyOprawka === false;
      /* prośba o jasne, gładkie tło: gdy tła nie dało się podmienić albo to pierwsza karta od dawna (lista: 3 dni) */
      s.wskazTlo = wygaszone || !l.some((x) => x.rodzaj === "nowa" && x.id !== id && x.wiadomosc);
      s.poprzednie = [pola.opis.pl];
      s.status = "czeka";
      s.wersja++;
      return structuredClone(s);
    });
    if (!gotowa) {
      await usunPliki(wgrane);
      return;
    }
    await akcja(czat, "upload_photo");
    const { tekst, przyciski } = wyglad(gotowa, sk);
    const mid = await wyslijZdjecie(czat, wyniki[0].karta, tekst, przyciski);
    await zmienSzkic(id, (s) => {
      s.wiadomosc = mid;
      s.pokazana = Math.max(s.pokazana, gotowa.wersja);
      s.odcisk = skrot(tekst + JSON.stringify(przyciski));
      s.edytowano = Date.now();
    });
    log("karta oprawki", `${wyniki.length} zdj.`, r ? "rozpoznana" : limitSek !== undefined ? `bez rozpoznania (limit, ${limitSek} s)` : "bez rozpoznania");
    /* w międzyczasie mogło dojść spóźnione zdjęcie z albumu */
    await odswiezKarte(czat, id);
    if (limitSek !== undefined && budzetPonowienia !== null) zaplanujPonowienie(czat, id, gotowa.wersja, p0.podglad, tl, limitSek, start);
    else if (limitSek !== undefined) log("karta oprawki: bez ponowienia", `retry-after ${limitSek} s`);
  } catch (err) {
    log("karta oprawki: obrobka", err instanceof Error ? err.message.slice(0, 120) : "?");
    await zmienSzkic(id, (s) => {
      s.status = "blad";
    });
    await usunPliki(wgrane);
    /* konkretny powód, gdy go znamy: za małe (miniatura), za duże (ponad 12 MB w pobieraniu albo ponad 60 Mpx) */
    const powod =
      err instanceof BladZdjecia ? (err.rodzaj === "male" ? sk.komunikat.zaMaleZdjecie : sk.komunikat.zaDuzeZdjecie) : err instanceof BladTg && err.kod === 413 ? sk.komunikat.zaDuzeZdjecie : sk.komunikat.bladZdjecia;
    await wyslij(czat, powod).catch(() => {});
  }
}

/* ---------- rozpoznanie po limicie Groq ---------- */
/* webhook ma maxDuration 60 s (route.ts); ponowienie musi się zmieścić z zapasem w tym samym wywołaniu */
const BUDZET_MS = 55_000;
const PONOWIENIE_MAKS_S = 40;
const POLA_ROWNE = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Ile ms zostanie na ponowne rozpoznanie po odczekaniu retry-after (null = nie zmieści się w wywołaniu albo limit za długi). */
function budzetNaPonowienie(sek: number, start: number): number | null {
  const zostanie = BUDZET_MS - (Date.now() - start) - (sek * 1000 + 300);
  return sek > PONOWIENIE_MAKS_S || zostanie < 8_000 ? null : Math.min(20_000, zostanie);
}

/**
 * Karta wyszła bez rozpoznania, bo Groq kazał zwolnić (429): jedno ponowienie w tle po retry-after (after(), w tym
 * samym wywołaniu, do ok. 40 s). Karta zmienia się tylko, jeśli właściciel nic w niej nie zmienił. Dłuższy limit =
 * bez ponowienia (karta od razu mówi, że można kliknąć "Rozpoznaj ponownie"). Próba bez wyniku zdejmuje z karty obietnicę.
 */
function zaplanujPonowienie(czat: number, id: string, wersja: number, podglad: Przygotowane["podglad"], tl: { en: string; it: string } | null, sek: number, start: number) {
  poOdpowiedzi("karta oprawki: ponowienie", async () => {
    let w: Awaited<ReturnType<typeof rozpoznajPonownie>> | "za pozno" = "za pozno";
    try {
      /* budżet liczony jeszcze raz: wysłanie karty mogło potrwać */
      const ms = budzetNaPonowienie(sek, start);
      if (ms !== null) {
        await sen(sek * 1000 + 300);
        w = await rozpoznajPonownie(czat, id, { podglad, tl, wersja, ms });
      }
    } finally {
      log("karta oprawki: ponowienie", w);
      if (w !== "tak") {
        const zmiana = await zmienSzkic(id, (x) => {
          if (!x.ponowienie) return false;
          x.ponowienie = false;
          if (x.status === "czeka") x.wersja++;
          return x.status === "czeka";
        });
        if (zmiana) await odswiezKarte(czat, id);
      }
    }
  });
}

/**
 * Rozpoznanie dla karty bez niego: w tle po limicie (wersja = tylko gdy karta stoi tak, jak wyszła) albo z przycisku
 * "Rozpoznaj ponownie" (bez wersji: scal() bierze z rozpoznania tylko pola, których właściciel nie zmienił).
 */
async function rozpoznajPonownie(
  czat: number,
  id: string,
  o: { podglad?: Przygotowane["podglad"]; tl?: { en: string; it: string } | null; wersja?: number; ms: number },
): Promise<"tak" | "limit" | "brak" | "zmieniona"> {
  const mozna = (x: Szkic) =>
    x.status === "czeka" && x.rodzaj === "nowa" && x.rozpoznano === "brak" && !!x.pola && !!x.startowe && (o.wersja === undefined || x.wersja === o.wersja || POLA_ROWNE(x.pola, x.startowe));
  const s0 = lista(await czytajStan()).find((x) => x.id === id);
  if (!s0 || !mozna(s0)) return "zmieniona";
  let podglad = o.podglad;
  let kolorHeur = s0.kolorHeur;
  if (!podglad) {
    const pierwsze = [...s0.zdjecia].sort((a, b) => a.mid - b.mid)[0];
    if (!pierwsze) return "brak";
    const p = await przygotuj(await pobierzPlik(pierwsze.fileId, MAKS_BAJTOW));
    podglad = p.podglad;
    kolorHeur ??= p.kolor;
  }
  const { r, limitSek } = await rozpoznaj(podglad, s0.podpis, o.ms);
  if (!r) return limitSek !== undefined ? "limit" : "brak";
  const swieze = polaStartowe(zPodpisu(s0.podpis), r, kolorHeur ?? "#808080", o.tl ?? null);
  const ok = await zmienSzkic(id, (x) => {
    if (!mozna(x)) return false;
    x.pola = scal(x.pola!, x.startowe!, swieze);
    x.startowe = swieze;
    x.rozpoznano = "tak";
    x.rozpoznanieLimit = false;
    x.ponowienie = false;
    x.nieOprawka = r.czyOprawka === false;
    if (x.pola.opisZrodlo === "groq") x.poprzednie = [...x.poprzednie, x.pola.opis.pl].slice(-6);
    x.wersja++;
    return true;
  });
  if (!ok) return "zmieniona";
  await odswiezKarte(czat, id);
  return "tak";
}

/** Zdjęcie z albumu, które przyszło, gdy karta już się robiła: obrabia się samo i dopisuje do karty. */
async function dolaczZdjecie(czat: number, id: string, z0: ZdjecieWiadomosci) {
  try {
    const prz = await przygotuj(await pobierzPlik(z0.fileId, MAKS_BAJTOW));
    const s0 = (await czytajStan()).szkice?.map((x) => Szkic.safeParse(x)).find((x) => x.success && x.data.id === id);
    const nazwa = s0?.success ? (s0.data.pola?.nazwa ?? "oprawka") : "oprawka";
    const plik = await wgraj(await kadruj(prz, prz.ramka), nazwa, id);
    const ok = await zmienSzkic(id, (s) => {
      if (!OTWARTE.has(s.status)) return false;
      const z1 = s.zdjecia.find((x) => x.mid === z0.mid);
      if (!z1) return false;
      z1.plik = plik;
      s.wersja++;
      return true;
    });
    if (!ok) await usunPliki([plik]);
    else await odswiezKarte(czat, id);
  } catch (err) {
    log("karta oprawki: zdjecie z albumu", err instanceof Error ? err.message.slice(0, 120) : "?");
    await zmienSzkic(id, (s) => {
      s.zdjecia = s.zdjecia.filter((x) => x.mid !== z0.mid || !!x.plik);
    });
  }
}

/* ---------- "dodaj oprawkę" bez zdjęcia ---------- */
export async function dodawanieBezZdjecia(czat: number, tekst: string): Promise<void> {
  const sk = await slowaK();
  /* \p{L} zamiast \w: "oprawkę" kończy się polską literą */
  const reszta = tekst.replace(/^\s*(dodaj(\s+now[aąey])?\s+(oprawk\p{L}*|okular\p{L}*|model\p{L}*)|now[aey]\s+(oprawk\p{L}*|okular\p{L}*)|add(\s+a)?(\s+new)?\s+frames?|aggiungi(\s+una)?\s+montatura)\s*[:,-]?\s*/iu, "").trim();
  if (reszta) {
    await zmienSzkice((l) => {
      l.push(Szkic.parse({ id: noweId(), rodzaj: "czekaNaZdjecie", t: znacznik(), status: "czeka", podpis: reszta.slice(0, 1000) }));
    });
  }
  await wyslij(czat, reszta ? sk.komunikat.czekamNaZdjecie : sk.komunikat.prosZdjecie);
}

/* ---------- karta istniejącej oprawki ---------- */
function polaZOprawki(o: Oprawka): Pola {
  return {
    nazwa: o.nazwa.slice(0, 60),
    cena: o.cena,
    typ: o.typ,
    dla: o.dla,
    material: o.material,
    tytan: /tytan|titan/i.test(o.materialOpis.pl),
    ksztalt: null,
    kolory: o.kolory.slice(0, 3),
    materialOpis: { ...o.materialOpis },
    opis: { ...o.opis },
    opisZrodlo: "oprawka",
    wymiar: o.wymiar.slice(0, 20),
    waga: Math.min(200, Math.max(1, o.waga)),
    wagaZnana: true,
    stan: { ...o.stan },
    stanZnany: true,
    nowosc: o.nowosc,
    aktywna: o.aktywna,
    slowaModelu: "",
  };
}

async function jpegOprawki(o: Oprawka): Promise<Buffer | null> {
  try {
    if (o.foto?.pliki[0]) {
      const d = await magazynZdjec().czytaj(`${o.foto.pliki[0]}.webp`);
      return d ? await jpegKarty(d) : null;
    }
    return await jpegKarty(await readFile(path.join(process.cwd(), "public", "oprawki", `${o.id}.webp`)));
  } catch {
    /* na Vercelu pliku z public/ nie ma w funkcji: ten sam plik z naszej własnej domeny */
    const adres = process.env.ADRES_STRONY;
    if (!adres || o.foto) return null;
    try {
      const r = await fetch(`${adres.replace(/\/+$/, "")}/oprawki/${encodeURIComponent(o.id)}.webp`, { signal: AbortSignal.timeout(5000), cache: "no-store" });
      return r.ok ? await jpegKarty(new Uint8Array(await r.arrayBuffer())) : null;
    } catch {
      return null;
    }
  }
}

export async function kartaOprawki(czat: number, id: string): Promise<void> {
  const sk = await slowaK();
  await sprzatnij(czat);
  const o = (await baza.czytaj("oprawki")).find((x) => x.id === id);
  if (!o) {
    await wyslij(czat, sk.komunikat.nieMaTakiej);
    return;
  }
  /* jedna otwarta karta na oprawkę: stara się zamyka */
  const stare = await zmienSzkice((l) => {
    const st = l.filter((x) => x.rodzaj === "istniejaca" && x.oprawkaId === id && OTWARTE.has(x.status));
    for (const x of st) {
      x.status = "odrzucona";
      x.wersja++;
    }
    return st.map((x) => x.id);
  });
  for (const x of stare) await odswiezKarte(czat, x);
  const pola = polaZOprawki(o);
  const s: Szkic = Szkic.parse({ id: noweId(), rodzaj: "istniejaca", t: znacznik(), status: "czeka", oprawkaId: id, pola, bazowa: structuredClone(pola), wersja: 1, poprzednie: [pola.opis.pl] });
  await akcja(czat, "upload_photo");
  const jpeg = await jpegOprawki(o);
  const { tekst, przyciski } = wyglad(s, sk);
  const mid = jpeg ? await wyslijZdjecie(czat, jpeg, tekst, przyciski) : await wyslij(czat, tekst, { przyciski });
  await zmienSzkice((l) => {
    l.push({ ...s, wiadomosc: mid, zdjecieKarty: !!jpeg, pokazana: s.wersja, odcisk: skrot(tekst + JSON.stringify(przyciski)), edytowano: Date.now() });
  });
}

/* ---------- kliknięcia pod kartą ---------- */
const BRAK_ODP = "";

function brakuje(s: Szkic, sk: SlowaK): string[] {
  const p = s.pola!;
  const b = sk.dymek.brak;
  if (s.rodzaj !== "nowa") return [];
  return [!p.nazwa.trim() ? b.nazwa : "", !p.cena ? b.cena : "", !p.typ ? b.typ : "", !p.dla ? b.dla : "", !p.material ? b.material : "", !p.stanZnany ? b.stan : "", !s.zdjecia.some((z1) => z1.plik) ? b.zdjecie : ""].filter(Boolean);
}

/** Proste zmiany pól (cena, stan, przełączniki). Zwraca dymek i czy coś się zmieniło. Czysta funkcja na kopii karty. */
function zmienPole(s: Szkic, a: string, sk: SlowaK): { dymek: string; zmiana: boolean } | null {
  const p = s.pola!;
  const przed = JSON.stringify(p);
  let dymek = BRAK_ODP;
  const m = /^c([+-]\d+)$/.exec(a);
  if (m) {
    p.cena = Math.min(200_000, Math.max(0, p.cena + Number(m[1])));
    dymek = sk.dymek.cena(zl(p.cena));
  } else if (a === "s+" || a === "s-" || a === "w+" || a === "w-") {
    const salon = a[0] === "s" ? "skoczow" : "wapienica";
    p.stan[salon] = Math.min(999, Math.max(0, p.stan[salon] + (a[1] === "+" ? 1 : -1)));
    p.stanZnany = true;
    dymek = sk.dymek.stan(SALON_KARTY[salon], p.stan[salon]);
  } else if (a === "sk" || a === "wa") {
    const salon = a === "sk" ? "skoczow" : "wapienica";
    dymek = sk.dymek.stan(SALON_KARTY[salon], p.stan[salon]);
  } else if (a === "jest") {
    if (p.stan.skoczow + p.stan.wapienica === 0) p.stan.skoczow = 1;
    p.stanZnany = true;
    dymek = p.stan.skoczow === 1 && p.stan.wapienica === 0 ? sk.dymek.wSalonie : sk.dymek.ustawione;
  } else if (a === "zam") {
    p.stan = { skoczow: 0, wapienica: 0 };
    p.stanZnany = true;
    dymek = sk.dymek.naZamowienie;
  } else if (a === "t" || a === "t=k" || a === "t=p") {
    p.typ = a === "t=k" ? "korekcyjne" : a === "t=p" ? "przeciwsloneczne" : p.typ === "korekcyjne" ? "przeciwsloneczne" : "korekcyjne";
    przeliczOpisy(p);
    dymek = sk.typ[p.typ];
  } else if (a === "d" || a.startsWith("d=")) {
    const kolej: NonNullable<Pola["dla"]>[] = ["unisex", "damskie", "meskie"];
    p.dla = a === "d=d" ? "damskie" : a === "d=m" ? "meskie" : a === "d=u" ? "unisex" : kolej[(kolej.indexOf(p.dla ?? "meskie") + 1) % 3];
    dymek = sk.dla[p.dla];
  } else if (a === "m" || a === "m=m" || a === "m=a") {
    p.material = a === "m=m" ? "metal" : a === "m=a" ? "acetat" : p.material === "metal" ? "acetat" : "metal";
    przeliczOpisy(p);
    dymek = sk.material[p.material];
  } else if (a === "n") {
    p.nowosc = !p.nowosc;
    dymek = sk.nowosc(p.nowosc);
  } else if (a === "h" && s.rodzaj === "istniejaca") {
    p.aktywna = !p.aktywna;
    dymek = p.aktywna ? sk.przycisk.pokaz : sk.przycisk.ukryj;
  } else return null;
  const zmiana = JSON.stringify(p) !== przed;
  if (zmiana) s.wersja++;
  return { dymek, zmiana };
}

export async function klikKarty(idKliku: string, czat: number, dane: string): Promise<void> {
  const [, id = "", a = ""] = dane.split(":");
  const sk = await slowaK();
  let dymek = BRAK_ODP;
  let odpowiedziano = false;
  const odpowiedz = async (tekst: string) => {
    if (odpowiedziano) return;
    odpowiedziano = true;
    await odpowiedzKlik(idKliku, tekst);
  };
  try {
    const stan = await czytajStan();
    const s = lista(stan).find((x) => x.id === id);
    if (!s || !s.pola) {
      dymek = sk.dymek.zamknieta;
      return;
    }
    if (a === "cof") {
      await odpowiedz(BRAK_ODP);
      await cofnijKarte(czat, s, sk);
      return;
    }
    if (s.status === "wygasla") {
      dymek = sk.dymek.wygasla;
      return;
    }
    if (s.status !== "czeka") {
      dymek = s.status === "zapisuje" ? sk.dymek.zajeta : sk.dymek.zamknieta;
      return;
    }
    if (Date.now() - Date.parse(s.t) > WAZNOSC_MS) {
      await sprzatnij(czat);
      dymek = sk.dymek.wygasla;
      return;
    }

    if (a === "cw" || a === "en" || a === "eo") {
      await odpowiedz(BRAK_ODP);
      const o = a === "cw" ? "cena" : a === "en" ? "nazwa" : "opis";
      const pyt = o === "cena" ? sk.komunikat.pytanieCena : o === "nazwa" ? sk.komunikat.pytanieNazwa : sk.komunikat.pytanieOpis;
      const pole = o === "cena" ? sk.komunikat.poleCena : o === "nazwa" ? sk.komunikat.poleNazwa : sk.komunikat.poleOpis;
      const mid = await wyslij(czat, `<b>${e(s.pola.nazwa)}</b>\n${pyt}`, { wymusOdpowiedz: pole });
      const stare = await zmienSzkic(id, (x) => {
        const poprzednie = x.pytanie?.mid;
        x.pytanie = { mid, o };
        return poprzednie;
      });
      if (stare) await usunWiadomosc(czat, stare);
      return;
    }
    if (a === "o") {
      await odpowiedz(sk.dymek.piszeOpis);
      await akcja(czat, "typing");
      await nowyOpis(czat, s);
      return;
    }
    if (a === "r") {
      /* jedno rozpoznanie naraz na kartę; dymek dopiero z wynikiem (kółko na przycisku = trwa, do ok. 10 s) */
      const teraz = Date.now();
      const moge = await zmienSzkic(id, (x) => {
        if (x.status !== "czeka" || x.rozpoznano !== "brak" || (x.rozpoznaje && teraz - x.rozpoznaje < 30_000)) return false;
        x.rozpoznaje = teraz;
        return true;
      });
      if (!moge) {
        dymek = s.rozpoznano === "tak" ? sk.dymek.bezZmian : sk.dymek.rozpoznaje;
        return;
      }
      try {
        const w = await rozpoznajPonownie(czat, id, { ms: 9000 });
        dymek = w === "tak" ? sk.dymek.rozpoznano : w === "zmieniona" ? sk.dymek.bezZmian : sk.dymek.nieRozpoznano;
      } finally {
        await zmienSzkic(id, (x) => {
          if (x.rozpoznaje === teraz) delete x.rozpoznaje;
        });
      }
      return;
    }
    if (a === "ok") {
      if (s.rodzaj === "nowa") {
        const b = brakuje(s, sk);
        if (b.length) {
          dymek = sk.dymek.brakuje(b.join(", "));
          return;
        }
      }
      dymek = await zapisz(czat, s, sk);
      return;
    }
    if (a === "x") {
      const w = await zmienSzkic(id, (x) => {
        if (x.status !== "czeka") return null;
        x.status = "odrzucona";
        x.wersja++;
        return x.zdjecia.flatMap((z1) => (z1.plik ? [z1.plik] : []));
      });
      if (!w) {
        dymek = sk.dymek.zamknieta;
        return;
      }
      await odpowiedz(s.rodzaj === "nowa" ? sk.dymek.odrzucono : sk.dymek.zamknieto);
      if (s.rodzaj === "nowa") await usunPliki(w);
      if (s.pytanie) await usunWiadomosc(czat, s.pytanie.mid);
      await odswiezKarte(czat, id);
      return;
    }
    const w = await zmienSzkic(id, (x) => (x.status === "czeka" && x.pola ? zmienPole(x, a, sk) : null));
    if (!w) {
      dymek = BRAK_ODP;
      return;
    }
    await odpowiedz(w.zmiana ? w.dymek : w.dymek || sk.dymek.bezZmian);
    if (w.zmiana) await odswiezKarte(czat, id);
  } catch (err) {
    log("karta: klik", err instanceof Error ? err.message.slice(0, 120) : "?");
    dymek = sk.dymek.blad;
  } finally {
    await odpowiedz(dymek);
  }
}

async function nowyOpis(czat: number, s: Szkic) {
  const p = s.pola!;
  const wariant = s.wariant + 1;
  let nowy: { pl: string; en: string; it: string } | null = null;
  let zrodlo: Pola["opisZrodlo"] = "szablon";
  if (maKluczGroq()) {
    nowy = await innyOpis(
      { nazwa: p.nazwa, typ: p.typ, dla: p.dla, material: p.material, materialOpis: p.materialOpis.pl, kolory: p.kolory.map((k1) => k1.nazwa.pl), ksztalt: p.ksztalt },
      s.poprzednie,
    );
    if (nowy) zrodlo = "groq";
  }
  if (!nowy) {
    /* szablon: kolejny wariant, inny niż obecny */
    for (let i = 0; i < 6 && (!nowy || nowy.pl === p.opis.pl); i++) nowy = opisZSzablonu({ material: p.material, kolor: p.kolory[0]?.nazwa.pl, ksztalt: p.ksztalt, typ: p.typ }, wariant + i);
  }
  const gotowy = nowy!;
  await zmienSzkic(s.id, (x) => {
    if (x.status !== "czeka" || !x.pola) return;
    x.pola.opis = gotowy;
    x.pola.opisZrodlo = zrodlo;
    x.wariant = wariant;
    x.poprzednie = [...x.poprzednie, gotowy.pl].slice(-6);
    x.wersja++;
  });
  await odswiezKarte(czat, s.id);
}

/* ---------- zapis ---------- */
function linia(p: Pola): string {
  return p.typ === "przeciwsloneczne" ? "Przeciwsłoneczne" : p.materialOpis.pl;
}

function doOprawki(s: Szkic, id: string): Oprawka {
  const p = s.pola!;
  const pliki = s.zdjecia
    .filter((z1) => z1.plik)
    .sort((a, b) => a.mid - b.mid)
    .map((z1) => z1.plik!);
  return {
    id,
    nazwa: p.nazwa.trim(),
    linia: linia(p),
    cena: p.cena,
    typ: p.typ!,
    dla: p.dla!,
    material: p.material!,
    materialOpis: { ...p.materialOpis },
    opis: { ...p.opis },
    wymiar: p.wymiar,
    waga: p.waga,
    kolory: p.kolory.length ? p.kolory : [kolorZPalety(najblizszyKolor("#777777"))],
    stan: { ...p.stan },
    nowosc: p.nowosc,
    popularnosc: 1,
    slowa: slowaWyszukiwarki({ nazwa: p.nazwa, ksztalt: p.ksztalt, typ: p.typ, dla: p.dla, material: p.material, kolory: p.kolory, dodatkowe: p.slowaModelu }),
    aktywna: true,
    dodano: dzisiaj(),
    foto: { pliki },
  };
}

function wolneId(nazwa: string, zajete: Set<string>): string {
  const baza0 = (slug(nazwa).slice(0, 60).replace(/-+$/, "") || "oprawka").replace(/^[^a-z0-9]+/, "") || "oprawka";
  if (!zajete.has(baza0)) return baza0;
  for (let i = 2; ; i++) if (!zajete.has(`${baza0}-${i}`)) return `${baza0}-${i}`;
}

async function zapisz(czat: number, s: Szkic, sk: SlowaK): Promise<string> {
  const zajeta = await zmienSzkic(s.id, (x) => {
    if (x.status !== "czeka") return null;
    x.status = "zapisuje";
    return structuredClone(x);
  });
  if (!zajeta) return sk.dymek.zajeta;
  try {
    if (zajeta.rodzaj === "nowa") {
      const rek = await baza.zmien("oprawki", (l) => {
        const o = doOprawki(zajeta, wolneId(zajeta.pola!.nazwa, new Set(l.map((x) => x.id))));
        l.push(o);
        return o;
      });
      const wpis = await zapiszHistorieTg(`Nowa oprawka z Telegrama: ${rek.nazwa}, ${rek.cena} zł`, [{ kolekcja: "oprawki", id: rek.id, przed: null, po: rek }], "dodaj");
      await zmienSzkic(s.id, (x) => {
        x.status = "dodana";
        x.oprawkaId = rek.id;
        x.wpis = wpis?.id;
        x.wersja++;
      });
      if (zajeta.pytanie) await usunWiadomosc(czat, zajeta.pytanie.mid);
      await odswiezKarte(czat, s.id);
      return sk.dymek.dodano;
    }
    /* istniejąca: tylko pola zmienione na karcie, na świeżym rekordzie */
    const a = zajeta.bazowa!,
      b = zajeta.pola!;
    const opisy: string[] = [];
    if (a.cena !== b.cena) opisy.push(`Cena: ${zl(a.cena)} → ${zl(b.cena)}`);
    if (a.stan.skoczow !== b.stan.skoczow) opisy.push(`Skoczów: ${a.stan.skoczow} → ${b.stan.skoczow} szt.`);
    if (a.stan.wapienica !== b.stan.wapienica) opisy.push(`Wapienica: ${a.stan.wapienica} → ${b.stan.wapienica} szt.`);
    if (a.nowosc !== b.nowosc) opisy.push(b.nowosc ? "Nowość: tak" : "Nowość: nie");
    if (a.aktywna !== b.aktywna) opisy.push(b.aktywna ? "Znowu na stronie" : "Ukryta na stronie");
    if (a.opis.pl !== b.opis.pl) opisy.push("Nowy opis");
    if (!opisy.length) {
      await zmienSzkic(s.id, (x) => {
        x.status = "czeka";
      });
      return sk.dymek.bezZmian;
    }
    const w = await baza.zmien("oprawki", (l) => {
      const r = l.find((x) => x.id === zajeta.oprawkaId);
      if (!r) return null;
      const przed = structuredClone(r);
      if (a.cena !== b.cena) r.cena = b.cena;
      if (a.stan.skoczow !== b.stan.skoczow) r.stan.skoczow = b.stan.skoczow;
      if (a.stan.wapienica !== b.stan.wapienica) r.stan.wapienica = b.stan.wapienica;
      if (a.nowosc !== b.nowosc) r.nowosc = b.nowosc;
      if (a.aktywna !== b.aktywna) r.aktywna = b.aktywna;
      if (a.opis.pl !== b.opis.pl) r.opis = { ...b.opis };
      return { przed, po: structuredClone(r) };
    });
    if (!w) {
      await zmienSzkic(s.id, (x) => {
        x.status = "odrzucona";
        x.wersja++;
      });
      await odswiezKarte(czat, s.id);
      return sk.dymek.zamknieta;
    }
    const wpis = await zapiszHistorieTg(`Karta w Telegramie: ${b.nazwa}: ${opisy.join("; ")}`, [{ kolekcja: "oprawki", id: zajeta.oprawkaId!, przed: w.przed, po: w.po }], "zmien");
    await zmienSzkic(s.id, (x) => {
      x.status = "zapisana";
      x.wpis = wpis?.id;
      x.podsumowanie = opisy.join("\n").slice(0, 600);
      x.wersja++;
    });
    if (zajeta.pytanie) await usunWiadomosc(czat, zajeta.pytanie.mid);
    await odswiezKarte(czat, s.id);
    return sk.dymek.zapisano;
  } catch (err) {
    log("karta: zapis", err instanceof Error ? err.message.slice(0, 120) : "?");
    await zmienSzkic(s.id, (x) => {
      if (x.status === "zapisuje") x.status = "czeka";
    });
    return sk.dymek.blad;
  }
}

async function cofnijKarte(czat: number, s: Szkic, sk: SlowaK) {
  if ((s.status !== "dodana" && s.status !== "zapisana") || !s.wpis) {
    await wyslij(czat, sk.dymek.zamknieta);
    return;
  }
  const w = await cofnijWpisTg(s.wpis);
  if (w.wynik === "pozniej") {
    await wyslij(czat, sk.koniec.pozniej);
    return;
  }
  if (w.wynik !== "cofnieto") {
    await wyslij(czat, sk.dymek.zamknieta);
    return;
  }
  const pliki = await zmienSzkic(s.id, (x) => {
    x.status = "cofnieta";
    x.wersja++;
    return x.rodzaj === "nowa" ? x.zdjecia.flatMap((z1) => (z1.plik ? [z1.plik] : [])) : [];
  });
  /* oprawki już nie ma: zdjęcia z karty znikają (cofnijWpisTg sprząta już te z oprawki; tu reszta, np. spóźnione z albumu) */
  if (pliki?.length) await sprzatnijZdjecia(pliki, "karta: cofniecie");
  await odswiezKarte(czat, s.id);
}

/* ---------- odpowiedzi tekstem na kartę ---------- */
type Zmiany = Partial<{
  nazwa: string;
  cena: number;
  stan: { skoczow?: number; wapienica?: number };
  naZamowienie: boolean;
  wSalonie: boolean;
  wymiar: string;
  waga: number;
  typ: Pola["typ"];
  dla: Pola["dla"];
  material: Pola["material"];
  tytan: boolean;
  nowosc: boolean;
  opis: string;
}>;

function zmianyZPodpisu(zp: ZPodpisu): Zmiany {
  const z1: Zmiany = {};
  for (const k1 of ["nazwa", "cena", "stan", "naZamowienie", "wSalonie", "wymiar", "waga", "typ", "dla", "material", "tytan", "nowosc", "opis"] as const) {
    if (zp[k1] !== undefined) (z1 as Record<string, unknown>)[k1] = zp[k1];
  }
  return z1;
}

function zastosujZmiany(s: Szkic, z1: Zmiany, tl: { en: string; it: string } | null) {
  const p = s.pola!;
  const nowa = s.rodzaj === "nowa";
  if (z1.nazwa && nowa) p.nazwa = z1.nazwa.trim().slice(0, 60);
  if (z1.cena !== undefined) p.cena = z1.cena;
  if (z1.naZamowienie) {
    p.stan = { skoczow: 0, wapienica: 0 };
    p.stanZnany = true;
  }
  if (z1.stan) {
    p.stan = { skoczow: z1.stan.skoczow ?? p.stan.skoczow, wapienica: z1.stan.wapienica ?? p.stan.wapienica };
    p.stanZnany = true;
  }
  if (z1.wSalonie && p.stan.skoczow + p.stan.wapienica === 0) {
    p.stan.skoczow = 1;
    p.stanZnany = true;
  }
  if (z1.nowosc !== undefined) p.nowosc = z1.nowosc;
  if (nowa) {
    if (z1.wymiar) p.wymiar = z1.wymiar;
    if (z1.waga) {
      p.waga = z1.waga;
      p.wagaZnana = true;
    }
    if (z1.typ) p.typ = z1.typ;
    if (z1.dla) p.dla = z1.dla;
    if (z1.material) p.material = z1.material;
    if (z1.tytan !== undefined) p.tytan = z1.tytan;
    if (z1.typ || z1.material || z1.tytan !== undefined) przeliczOpisy(p);
  }
  if (z1.opis) {
    /* bez tłumaczenia puste en/it (strona pokaże polski), nigdy tekst z szablonu ani stary opis, które mówią co innego */
    p.opis = { pl: z1.opis.trim().slice(0, 400), en: tl?.en ?? "", it: tl?.it ?? "" };
    p.opisZrodlo = "wlasny";
    s.poprzednie = [...s.poprzednie, p.opis.pl].slice(-6);
  }
  s.wersja++;
}

/**
 * Wiadomość tekstem, która dotyczy karty: odpowiedź na kartę albo na pytanie z force_reply, a bez odpowiedzi także sama
 * liczba, "opis: ..." czy "nazwa: ..." przy jednej otwartej karcie. true = wiadomość obsłużona.
 */
export async function tekstDoKarty(czat: number, tekst: string, odpowiedzNa?: number): Promise<boolean> {
  const l = lista(await czytajStan());
  let s: Szkic | undefined;
  let pyt: Szkic["pytanie"] | undefined;
  if (odpowiedzNa) {
    s = l.find((x) => x.pytanie?.mid === odpowiedzNa && x.status === "czeka");
    if (s) pyt = s.pytanie;
    else s = l.find((x) => x.wiadomosc === odpowiedzNa && x.rodzaj !== "czekaNaZdjecie");
    if (!s) return false;
  } else {
    const otw = l.filter((x) => x.status === "czeka" && x.wiadomosc && x.rodzaj !== "czekaNaZdjecie");
    if (otw.length !== 1 || !/^\s*(\d{2,6}\s*(zł|zl|pln)?\s*$|opis\s*[:=]|nazwa\s*[:=]|cena\s*[:=]?\s*\d)/i.test(tekst)) return false;
    s = otw[0];
  }
  const sk = await slowaK();
  if (s.status !== "czeka" || !s.pola) {
    await wyslij(czat, s.status === "wygasla" ? sk.dymek.wygasla : sk.dymek.zamknieta);
    return true;
  }
  let z1: Zmiany = {};
  if (pyt?.o === "nazwa") z1 = { nazwa: tekst.replace(/\s{2,}/g, " ").trim().slice(0, 60) };
  else if (pyt?.o === "opis") z1 = { opis: tekst.trim().slice(0, 400) };
  else {
    const zp = zPodpisu(tekst, true);
    if (pyt?.o === "cena" && zp.cena === undefined) {
      const c = Number(tekst.replace(/[^\d]/g, ""));
      if (c >= 1 && c <= 200_000) zp.cena = c;
    }
    z1 = zmianyZPodpisu(zp);
    if (zp.reszta.length && maKluczGroq()) {
      await akcja(czat, "typing");
      const g = await polaZTekstu(zp.reszta.join(", "));
      if (g) {
        if (g.nazwa && !z1.nazwa && s.rodzaj === "nowa") z1.nazwa = g.nazwa;
        if (g.cena && z1.cena === undefined) z1.cena = g.cena;
        if (g.skoczow != null || g.wapienica != null) z1.stan = { ...z1.stan, ...(g.skoczow != null ? { skoczow: g.skoczow } : {}), ...(g.wapienica != null ? { wapienica: g.wapienica } : {}) };
        if (g.naZamowienie) z1.naZamowienie = true;
        if (g.wymiar && !z1.wymiar) z1.wymiar = g.wymiar;
        if (g.waga && !z1.waga) z1.waga = g.waga;
        if (g.typ && !z1.typ) z1.typ = g.typ;
        if (g.dla && !z1.dla) z1.dla = g.dla;
        if (g.material && !z1.material) z1.material = g.material;
        if (g.nowosc != null && z1.nowosc === undefined) z1.nowosc = g.nowosc;
        if (g.opis && !z1.opis) z1.opis = g.opis;
      }
    }
  }
  if (!Object.keys(z1).length) {
    await wyslij(czat, sk.komunikat.nieRozumiem);
    return true;
  }
  const tl = z1.opis ? await przetlumacz(z1.opis) : null;
  const id = s.id;
  await zmienSzkic(id, (x) => {
    if (x.status !== "czeka" || !x.pola) return;
    zastosujZmiany(x, z1, tl);
    if (pyt && x.pytanie?.mid === pyt.mid) delete x.pytanie;
  });
  if (pyt) await usunWiadomosc(czat, pyt.mid);
  await odswiezKarte(czat, id);
  return true;
}

/* ---------- wygasanie (bez zegarów: przy każdej wiadomości i kliknięciu właściciela) ---------- */
export async function sprzatnij(czat: number): Promise<void> {
  const teraz = Date.now();
  const l = lista(await czytajStan());
  const stare = (s: Szkic) => (s.status === "czeka" || s.status === "zbiera") && s.rodzaj !== "czekaNaZdjecie" && teraz - Date.parse(s.t) > WAZNOSC_MS;
  const zawieszone = (s: Szkic) => s.status === "obrabia" && teraz - Date.parse(s.t) > 10 * 60_000;
  const zawieszonyZapis = (s: Szkic) => s.status === "zapisuje" && teraz - Date.parse(s.t) > WAZNOSC_MS;
  if (!l.some((s) => stare(s) || zawieszone(s) || zawieszonyZapis(s))) return;
  const doZrobienia = await zmienSzkice((lista0) => {
    const w: { id: string; pliki: string[]; karta: boolean }[] = [];
    for (const s of lista0) {
      /* zapis przerwany w połowie: oprawka mogła już trafić na stronę, więc jej zdjęć nie ruszamy (najwyżej zostaną sieroty) */
      const zapis = zawieszonyZapis(s);
      if (stare(s) || zapis) s.status = "wygasla";
      else if (zawieszone(s)) s.status = "blad";
      else continue;
      s.wersja++;
      w.push({ id: s.id, pliki: s.rodzaj === "nowa" && !zapis ? s.zdjecia.flatMap((z1) => (z1.plik ? [z1.plik] : [])) : [], karta: !!s.wiadomosc });
    }
    return w;
  });
  for (const x of doZrobienia) {
    await usunPliki(x.pliki);
    if (x.karta) await odswiezKarte(czat, x.id);
  }
}

/** Czy obróbka i rozpoznanie działają (do /api/zdrowie i testów). */
export async function stanKart(): Promise<{ wizja: string | null }> {
  const m = await modelWizyjny();
  return { wizja: m?.id ?? null };
}
