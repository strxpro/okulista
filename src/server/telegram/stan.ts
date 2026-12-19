import "server-only";
import { randomInt, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { baza, dopiszHistorie } from "@/server/baza";
import type { StanTelegrama } from "@/server/typy";
import { znacznik } from "@/lib/czas";
import { seedUstawienia } from "@/dane/seed/podstawowe";
import { bezserwerowo, log } from "./wspolne";

/*
 * Stan bota w kolekcji "telegram" (dane/telegram.json): sparowany czat właściciela, kod parowania, offset getUpdates,
 * klucze wysłanych raportów, propozycje zmian. Kod: 6 znaków bez mylących (0/O, 1/I), ważny 30 minut, można wziąć nowy.
 * Obcy czat ma najwyżej 6 prób kodu na godzinę i nie dostaje od bota żadnej odpowiedzi.
 * Kod działa tylko, gdy bot nie jest połączony: połączonego bota nikt nie przejmie kodem, najpierw trzeba go rozłączyć
 * w panelu (a wtedy dotychczasowy czat dostaje o tym wiadomość).
 */
export const KOD_ZNAKI = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const KOD_MIN = 30;
const PROBY_NA_GODZINE = 6;

export const czytajStan = () => baza.czytaj("telegram");
export const zmienStan = <W>(fn: (s: StanTelegrama) => W | Promise<W>) => baza.zmien("telegram", fn);

/* ---------- rzeczy załatwiane dokładnie raz, wspólnie dla wszystkich instancji serwera ---------- */
/*
 * Klucze leżą w stan.raporty: "RRRR-MM-DD GG:MM" raport z planu, "u:<update_id>" aktualizacja z webhooka,
 * "p:<rodzaj>:<id>" powiadomienie o rekordzie. Najpierw zajmij klucz (zapis w bazie), dopiero potem wysyłaj.
 */
const rodzajKlucza = (k: string) => (k.startsWith("u:") ? "u" : k.startsWith("p:") ? "p" : "r");
const ILE_KLUCZY = { u: 300, p: 200, r: 80 };

/** Do użycia w zmienStan(). true = klucz był wolny i jest nasz. */
export function zajmijKlucz(s: StanTelegrama, klucz: string): boolean {
  if (s.raporty.includes(klucz)) return false;
  const r = rodzajKlucza(klucz);
  const tego = s.raporty.filter((k) => rodzajKlucza(k) === r);
  s.raporty = [...s.raporty.filter((k) => rodzajKlucza(k) !== r), ...tego.slice(-(ILE_KLUCZY[r] - 1)), klucz];
  return true;
}

export const zwolnijKlucze = (klucze: string[]) =>
  zmienStan((s) => {
    s.raporty = s.raporty.filter((k) => !klucze.includes(k));
  });

const nowyKod = () => Array.from({ length: 6 }, () => KOD_ZNAKI[randomInt(KOD_ZNAKI.length)]).join("");
const wazny = (k: StanTelegrama["kod"]) => !!k && Date.parse(k.wazneDo) > Date.now();

/** Aktualny kod parowania (nowy, gdy go nie ma, wygasł albo nowy = true). null = bot jest połączony, kodu nie ma. */
export async function kodParowania(nowy = false): Promise<{ wartosc: string; wazneDo: string } | null> {
  return zmienStan((s) => {
    if (s.czat) return null;
    if (nowy || !s.kod || !wazny(s.kod)) s.kod = { wartosc: nowyKod(), wazneDo: new Date(Date.now() + KOD_MIN * 60_000).toISOString() };
    return { ...s.kod };
  });
}

/** Kod z wiadomości: "/start KOD", "KOD", "abc-123". */
export function kodZ(tekst: string): string | null {
  let t = tekst.trim();
  if (/^\/start\b/i.test(t)) t = t.replace(/^\/start(@\w+)?/i, "").trim();
  const k = t.replace(/[\s-]/g, "").toUpperCase();
  return k.length === 6 && [...k].every((c) => KOD_ZNAKI.includes(c)) ? k : null;
}

/** Próba parowania. "limit" = za dużo prób z tego czatu (bez odpowiedzi). */
export async function sprobujSparowac(czat: number, imie: string, kod: string): Promise<"sparowano" | "zly" | "limit"> {
  return zmienStan((s) => {
    const jestWlascicielem = s.czat?.id === czat;
    const klucz = String(czat);
    const godzinaTemu = Date.now() - 3_600_000;
    const proby = (s.proby[klucz] ?? []).filter((x) => Date.parse(x) > godzinaTemu);
    if (!jestWlascicielem && proby.length >= PROBY_NA_GODZINE) return "limit";
    const ok =
      !!s.kod &&
      (!s.czat || jestWlascicielem) &&
      wazny(s.kod) &&
      s.kod.wartosc.length === kod.length &&
      timingSafeEqual(Buffer.from(s.kod.wartosc), Buffer.from(kod));
    if (!ok) {
      if (!jestWlascicielem) {
        s.proby[klucz] = [...proby, znacznik()].slice(-PROBY_NA_GODZINE);
        const klucze = Object.keys(s.proby);
        if (klucze.length > 200) for (const k of klucze.slice(0, klucze.length - 100)) delete s.proby[k];
      }
      return "zly";
    }
    s.czat = { id: czat, imie: imie.slice(0, 60) || undefined, od: znacznik() };
    s.kod = null;
    delete s.proby[klucz];
    s.obcy = s.obcy.filter((c) => c !== czat);
    return "sparowano";
  });
}

/** Rozłączenie (panel). Zwraca id czatu, który był sparowany. */
export async function rozlacz(): Promise<number | null> {
  return zmienStan((s) => {
    const byl = s.czat?.id ?? null;
    s.czat = null;
    s.kod = { wartosc: nowyKod(), wazneDo: new Date(Date.now() + KOD_MIN * 60_000).toISOString() };
    s.propozycje = (s.propozycje ?? []).map((p) => (p.status === "czeka" ? { ...p, status: "wygasla" as const } : p));
    return byl;
  });
}

/* ---------- jednorazowe przeniesienie z podglądu rozpiski (serwer/dane/telegram.json) ---------- */
/* każda część osobno i łagodnie: zły kawałek pomijamy, reszta przechodzi */
const OffsetPodgladu = z.number().int().min(0);
const WlascicielPodgladu = z.object({ chat_id: z.number().int(), imie: z.string().nullish(), od: z.number().nullish() });
const UstawieniaPodgladu = z
  .object({
    raporty: z.boolean(),
    dni: z.array(z.number().int().min(1).max(7)),
    godziny: z.array(z.string().regex(/^\d{2}:\d{2}$/)).min(1).max(6),
    statystyki: z.boolean(),
    mile: z.boolean(),
  })
  .partial();
type StanPodgladu = {
  offset?: number;
  wlasciciel?: z.infer<typeof WlascicielPodgladu>;
  ustawienia?: z.infer<typeof UstawieniaPodgladu>;
};

/**
 * Podgląd rozpiski (Python, port 4173) miał już sparowany czat właściciela. Przy pierwszym starcie bota w stronie
 * przenosimy parę (id czatu, imię), offset i ustawienia raportów (jeśli w stronie nikt ich jeszcze nie zmieniał).
 * Raz: znacznik "przeniesiono" w stanie.
 */
export async function przeniesZPodgladu(): Promise<void> {
  if (bezserwerowo()) return; /* podgląd rozpiski jest tylko na komputerze */
  const s0 = await czytajStan();
  if (s0.przeniesiono) return;
  let p: StanPodgladu | null = null;
  try {
    const plik = path.resolve(process.cwd(), "..", "serwer", "dane", "telegram.json");
    const surowe = JSON.parse(await readFile(plik, "utf8")) as Record<string, unknown>;
    const o = OffsetPodgladu.safeParse(surowe.offset);
    const w = WlascicielPodgladu.safeParse(surowe.wlasciciel);
    const u = UstawieniaPodgladu.safeParse(surowe.ustawienia);
    p = { offset: o.success ? o.data : undefined, wlasciciel: w.success ? w.data : undefined, ustawienia: u.success ? u.data : undefined };
  } catch {
    p = null;
  }
  const przeniesionoPare = await zmienStan((s) => {
    if (s.przeniesiono) return false;
    s.przeniesiono = znacznik();
    if (!p) return false;
    if (p.offset && p.offset > s.offset) s.offset = p.offset;
    if (!s.czat && p.wlasciciel) {
      s.czat = {
        id: p.wlasciciel.chat_id,
        imie: p.wlasciciel.imie?.slice(0, 60) || undefined,
        od: p.wlasciciel.od ? new Date(p.wlasciciel.od * 1000).toISOString() : znacznik(),
      };
      s.kod = null;
      return true;
    }
    return false;
  });
  if (!p?.ustawienia) {
    if (przeniesionoPare) log("przeniesiono pare z podgladu rozpiski");
    return;
  }
  /* ustawienia raportów: tylko gdy w stronie są jeszcze domyślne (właściciel wybrał je w podglądzie) */
  const u = p.ustawienia;
  const zmiana = await baza.zmien("ustawienia", (ust) => {
    const dom = seedUstawienia().telegram;
    const t = ust.telegram;
    const domyslne = t.raporty === dom.raporty && t.statystyki === dom.statystyki && t.mile === dom.mile && t.dni.join() === dom.dni.join() && t.godziny.join() === dom.godziny.join();
    if (!domyslne) return null;
    const przed = structuredClone(ust);
    if (u.raporty !== undefined) t.raporty = u.raporty;
    if (u.dni?.length) t.dni = [...new Set(u.dni)].sort();
    if (u.godziny?.length) t.godziny = [...new Set(u.godziny)].sort();
    if (u.statystyki !== undefined) t.statystyki = u.statystyki;
    if (u.mile !== undefined) t.mile = u.mile;
    return { przed, po: structuredClone(ust) };
  });
  if (zmiana && JSON.stringify(zmiana.przed) !== JSON.stringify(zmiana.po)) {
    await dopiszHistorie({
      /* osobne id: "Cofnij ostatnią zmianę" w bocie cofa tylko zmiany właściciela z Telegrama, nie to przeniesienie
         (w panelu właściciel może je cofnąć jak każdy wpis) */
      kto: { id: "telegram-podglad", nazwa: "Telegram" },
      kolekcja: "ustawienia",
      rekordId: "ustawienia",
      akcja: "zmien",
      opis: "Raporty na Telegramie: ustawienia przeniesione z podglądu rozpiski",
      przed: zmiana.przed,
      po: zmiana.po,
    });
  }
  log("przeniesiono stan z podgladu rozpiski", przeniesionoPare ? "z para" : "bez pary");
}
