import "server-only";
import { z } from "zod";
import type { SalonId } from "@/lib/typy-wspolne";
import { BladTg, odpowiedzKlik, pisze, popraw, wyslij } from "./api";
import { czytajStan, kodZ, sprobujSparowac } from "./stan";
import { DNI_ZAKRESU, type Zakres } from "./statystyki";
import {
  akcjaZTekstu,
  domow,
  GODZINY_W_BOCIE,
  klawiatura,
  tekstMagazyn,
  tekstPomoc,
  tekstRaport,
  tekstStatystyki,
  tekstUstawienia,
  tekstWizyty,
  tekstZamowienia,
  ustawieniaBota,
  zatwierdzZamowienia,
  type AkcjaMenu,
} from "./teksty";
import { BladUstawien, zmienUstawieniaTg } from "./ustawienia";
import { czyZdrowie, e, log, MIASTO, type SlowaTg, type Tresc } from "./wspolne";
import { cofnijOstatnia, interpretuj, KTO_TELEGRAM, ocen, oprawkaZNazwy, przypiszWiadomosc, wezPropozycje, zapiszHistorieTg, zapiszPropozycje, zastosuj } from "./zmiany";
import { zapiszWyslane } from "./wyslane";
import { czyDodawanie } from "./podpis";
import { dodawanieBezZdjecia, kartaOprawki, klikKarty, sprzatnij, tekstDoKarty, zdjecieOdWlasciciela } from "./szkice";

/*
 * Obsługa jednej aktualizacji z Telegrama (z pętli getUpdates albo z webhooka).
 * - tylko czaty prywatne; wiadomości starsze niż 15 minut pomijamy (np. po dłuższej przerwie serwera),
 * - obcy czat: jedyne, co działa, to poprawny kod parowania. Na wszystko inne bot milczy (żadnej odpowiedzi),
 * - właściciel: przyciski menu, komendy, kliknięcia pod wiadomościami i zmiany pisane zdaniem (z zatwierdzeniem).
 */
const Osoba = z.object({ id: z.number(), first_name: z.string().optional(), is_bot: z.boolean().optional() });
const Czat = z.object({ id: z.number(), type: z.string() });
const Rozmiar = z.object({ file_id: z.string().max(256), width: z.number().optional(), height: z.number().optional(), file_size: z.number().optional() });
const Wiadomosc = z.object({
  message_id: z.number(),
  date: z.number(),
  chat: Czat,
  from: Osoba.optional(),
  text: z.string().optional(),
  caption: z.string().optional(),
  photo: z.array(z.unknown()).optional(),
  document: z.object({ file_id: z.string().max(256), mime_type: z.string().optional(), file_size: z.number().optional() }).optional(),
  media_group_id: z.string().max(64).optional(),
  reply_to_message: z.object({ message_id: z.number() }).optional(),
});

/** Największe zdjęcie z wiadomości (Telegram daje kilka rozmiarów) albo obraz wysłany jako plik. */
function zdjecieZ(m: z.infer<typeof Wiadomosc>): { fileId: string; rozmiar?: number } | null {
  const rozmiary = (m.photo ?? []).flatMap((p) => {
    const w = Rozmiar.safeParse(p);
    return w.success ? [w.data] : [];
  });
  if (rozmiary.length) {
    const naj = rozmiary.reduce((a, b) => ((b.width ?? 0) * (b.height ?? 0) >= (a.width ?? 0) * (a.height ?? 0) ? b : a));
    return { fileId: naj.file_id, rozmiar: naj.file_size };
  }
  if (m.document && /^image\/(jpeg|png|webp|heic|heif|avif|tiff)$/i.test(m.document.mime_type ?? "")) return { fileId: m.document.file_id, rozmiar: m.document.file_size };
  return null;
}
const Klik = z.object({
  id: z.string(),
  from: Osoba,
  data: z.string().optional(),
  message: z.object({ message_id: z.number(), chat: Czat }).optional(),
});
export const Aktualizacja = z.object({ update_id: z.number().int(), message: Wiadomosc.optional(), callback_query: Klik.optional() });
export type Aktualizacja = z.infer<typeof Aktualizacja>;

const STARA_MS = 15 * 60_000;

/**
 * Czy tą aktualizacją w ogóle się zajmujemy: pisze właściciel albo tekst wygląda jak kod parowania. Webhook pyta o to
 * przed zapisem w bazie, więc obcy, którzy piszą do bota, niczego w niej nie zmieniają.
 */
export async function dlaNas(surowe: unknown): Promise<boolean> {
  const a = Aktualizacja.safeParse(surowe);
  if (!a.success) return false;
  const { message: m, callback_query: k } = a.data;
  if (m && kodZ((m.text ?? m.caption ?? "").trim().slice(0, 2000))) return true;
  const czat = m?.chat.id ?? k?.message?.chat.id;
  return czat !== undefined && (await czytajStan()).czat?.id === czat;
}

export async function obsluzAktualizacje(surowe: unknown): Promise<void> {
  const a = Aktualizacja.safeParse(surowe);
  if (!a.success) return;
  if (a.data.message) await wiadomosc(a.data.message);
  else if (a.data.callback_query) await klik(a.data.callback_query);
}

/* ---------- wiadomości ---------- */
async function wiadomosc(m: z.infer<typeof Wiadomosc>) {
  if (m.chat.type !== "private" || m.from?.is_bot) return;
  if (Date.now() - m.date * 1000 > STARA_MS) return;
  const czat = m.chat.id;
  const tekst = (m.text ?? m.caption ?? "").trim().slice(0, 2000);
  const st = await czytajStan();
  const wlasciciel = st.czat?.id === czat;

  /* parowanie: "/start KOD" albo sam kod */
  const kod = kodZ(tekst);
  if (kod && (!wlasciciel || /^\/start\b/i.test(tekst) || tekst.length <= 8)) {
    const w = await sprobujSparowac(czat, m.from?.first_name ?? "", kod);
    if (w === "sparowano") {
      log("sparowano czat");
      const { s } = await ustawieniaBota();
      await wyslij(czat, s.polaczenie.polaczono(e(m.from?.first_name ?? "")), { klawiatura: klawiatura(s), pole: s.menu.pole });
      return;
    }
    if (!wlasciciel) return;
  }
  if (!wlasciciel) return; /* obcy: cisza */

  const { s } = await ustawieniaBota();
  const zdj = zdjecieZ(m);
  const akcja = zdj ? null : akcjaZTekstu(tekst);
  if (akcja) {
    await menu(czat, akcja, s);
    return;
  }
  if (czyZdrowie(tekst)) {
    /* nic o zdrowiu: taki podpis nie idzie ani do Groq, ani na kartę */
    await wyslij(czat, s.propozycje.zdrowie);
    return;
  }
  /* zdjęcie (albo album) = karta nowej oprawki (szkice.ts) */
  if (zdj) {
    await zdjecieOdWlasciciela(czat, { mid: m.message_id, fileId: zdj.fileId, rozmiar: zdj.rozmiar, grupa: m.media_group_id, podpis: tekst });
    return;
  }
  if (!tekst) return;
  /* odpowiedź na kartę oprawki albo na jej pytanie; sama liczba / "opis: ..." przy jednej otwartej karcie */
  if (await tekstDoKarty(czat, tekst, m.reply_to_message?.message_id)) return;
  if (czyDodawanie(tekst)) {
    await dodawanieBezZdjecia(czat, tekst);
    return;
  }
  /* sama nazwa oprawki ("Kryształ", "pokaż Kryształ") = jej karta; "pokaż X" dla ukrytej to dalej zmiana widoczności */
  const nazwana = await oprawkaZNazwy(tekst);
  if (nazwana && (nazwana.aktywna || !/^\s*poka[zż]\b/i.test(tekst))) {
    await kartaOprawki(czat, nazwana.id);
    return;
  }
  await sprzatnij(czat);
  await pisze(czat);
  const intr = await interpretuj(tekst);
  if (intr.rodzaj === "nic") {
    await wyslij(czat, s.propozycje.nieRozumiem);
    return;
  }
  if (intr.rodzaj === "niejasne") {
    await wyslij(czat, s.propozycje.niejasne);
    return;
  }
  const o = await ocen(intr.zmiany, s);
  if (!o.zmiany.length) {
    await wyslij(czat, [...new Set(o.bledy)].join("\n") || s.propozycje.bezZmian);
    return;
  }
  const opis = [s.propozycje.naglowek(o.linie.length), ...o.linie, ...(o.uwagi.length ? ["", ...o.uwagi.map((u) => `<i>${u}</i>`)] : [])].join("\n");
  const dopiski = o.bledy.length ? ["", ...new Set(o.bledy)] : [];
  const id = await zapiszPropozycje(o.zmiany, opis);
  const mid = await wyslij(czat, [opis, ...dopiski, "", s.propozycje.pytanie].join("\n"), {
    przyciski: [
      [
        { text: s.propozycje.przyciskTak, callback_data: `p:t:${id}` },
        { text: s.propozycje.przyciskNie, callback_data: `p:n:${id}` },
      ],
    ],
  });
  await przypiszWiadomosc(id, mid);
}

async function tresc(akcja: AkcjaMenu, s: SlowaTg): Promise<Tresc> {
  switch (akcja) {
    case "raport":
      return tekstRaport("teraz");
    case "wizyty":
      return tekstWizyty();
    case "magazyn":
      return tekstMagazyn();
    case "zamowienia":
      return tekstZamowienia();
    case "statystyki":
      return tekstStatystyki("7d");
    case "ustawienia":
      return tekstUstawienia();
    case "start":
      return { tekst: s.polaczenie.start };
    case "pomoc":
    case "cofnij":
      return tekstPomoc();
  }
}

async function menu(czat: number, akcja: AkcjaMenu, s: SlowaTg) {
  if (akcja === "cofnij") {
    await wyslij(czat, await cofnij(s));
    return;
  }
  if (akcja === "start") {
    await wyslij(czat, s.polaczenie.start, { klawiatura: klawiatura(s), pole: s.menu.pole });
    return;
  }
  if (akcja === "raport" || akcja === "statystyki") await pisze(czat);
  const t = await tresc(akcja, s);
  await wyslij(czat, t.tekst, { przyciski: t.przyciski });
}

async function cofnij(s: SlowaTg): Promise<string> {
  const w = await cofnijOstatnia();
  if (w.wynik === "cofnieto") return s.cofanie.cofniete(e(w.opis));
  return w.wynik === "pozniej" ? s.cofanie.pozniej : s.cofanie.nic;
}

/* ---------- kliknięcia pod wiadomościami ---------- */
async function klik(k: z.infer<typeof Klik>) {
  const czat = k.message?.chat.id;
  if (!czat || k.message?.chat.type !== "private") return;
  const st = await czytajStan();
  if (st.czat?.id !== czat || k.from.id !== czat) return; /* obcy: bez odpowiedzi */
  const mid = k.message!.message_id;
  const d = k.data ?? "";
  const { s } = await ustawieniaBota();
  const odswiez = async (t: Tresc) => popraw(czat, mid, t.tekst, t.przyciski);

  /* karta oprawki: k:<id karty>:<akcja>; odpowiedź na kliknięcie zawsze (finally w klikKarty) */
  if (d.startsWith("k:")) {
    await klikKarty(k.id, czat, d);
    return;
  }

  if (d.startsWith("m:")) {
    await odpowiedzKlik(k.id);
    const a = d.slice(2) as AkcjaMenu;
    if (["raport", "wizyty", "magazyn", "zamowienia", "statystyki", "ustawienia", "pomoc", "cofnij"].includes(a)) await menu(czat, a, s);
    return;
  }
  if (d.startsWith("st:")) {
    const z_ = d.slice(3);
    await odpowiedzKlik(k.id);
    if (z_ in DNI_ZAKRESU) await odswiez(await tekstStatystyki(z_ as Zakres));
    return;
  }
  if (d.startsWith("z:")) {
    const id = d.slice(2);
    const w = await zatwierdzZamowienia(id === "*" ? "*" : id);
    if (w.zm.length) {
      await zapiszHistorieTg(
        w.zm.length === 1 ? `Zatwierdzone: ${w.zm[0].opis}` : `Zatwierdzone zamówienia (${w.zm.length}): ${w.zm.map((x) => x.opis).join("; ")}`,
        w.zm.map((x) => ({ kolekcja: "zamowienia_hurt" as const, id: x.id, przed: x.przed, po: x.po })),
      );
      await odpowiedzKlik(k.id, w.zm.length === 1 ? s.zamowienia.ok : s.zamowienia.okWiele(w.zm.length));
    } else await odpowiedzKlik(k.id, s.zamowienia.juz);
    await odswiez(await tekstZamowienia());
    return;
  }
  if (d.startsWith("d:")) {
    const [, sal, typ, ...reszta] = d.split(":");
    const id = reszta.join(":");
    const salon: SalonId | null = sal === "s" ? "skoczow" : sal === "w" ? "wapienica" : null;
    if (!salon || (typ !== "o" && typ !== "m") || !id) return odpowiedzKlik(k.id);
    const w = await domow(salon, typ, id);
    if (w.wynik === "ok") {
      await zapiszHistorieTg(`Domówione: ${w.ilosc} × ${w.nazwa}, ${MIASTO[salon]}`, [{ kolekcja: "zamowienia_hurt", id: w.zamowienie.id, przed: null, po: w.zamowienie }]);
      await odpowiedzKlik(k.id, s.magazyn.domowiono(w.nazwa, w.ilosc));
    } else await odpowiedzKlik(k.id, w.wynik === "juz" ? s.magazyn.juzZamowione : s.magazyn.nieMa);
    await odswiez(await tekstMagazyn());
    return;
  }
  if (d.startsWith("u:")) {
    await klikUstawien(k.id, d.slice(2), czat, s, odswiez);
    return;
  }
  if (d.startsWith("p:")) {
    const [, tn, id] = d.split(":");
    const tak = tn === "t";
    const w = await wezPropozycje(id ?? "", tak ? "zatwierdzona" : "odrzucona");
    if (w.wynik !== "ok") {
      await odpowiedzKlik(k.id, w.wynik === "wygasla" ? s.propozycje.wygasla : s.propozycje.zalatwiona);
      if (w.wynik === "wygasla") await popraw(czat, mid, s.propozycje.wygasla).catch(() => {});
      return;
    }
    if (!tak) {
      await odpowiedzKlik(k.id);
      await popraw(czat, mid, `${w.opis}\n\n${s.propozycje.odrzucone}`);
      return;
    }
    try {
      await zastosuj(w.zmiany);
    } catch (err) {
      log("zapis propozycji", err instanceof Error ? err.message.slice(0, 120) : "?");
      await odpowiedzKlik(k.id, s.propozycje.blad);
      await popraw(czat, mid, `${w.opis}\n\n${s.propozycje.blad}`);
      return;
    }
    await odpowiedzKlik(k.id, s.ustawienia.zapisane);
    await popraw(czat, mid, `${w.opis}\n\n${s.propozycje.zatwierdzone}`, [[{ text: s.propozycje.przyciskCofnij, callback_data: "cofnij" }]]);
    return;
  }
  if (d === "cofnij") {
    await odpowiedzKlik(k.id);
    await wyslij(czat, await cofnij(s));
    return;
  }
  await odpowiedzKlik(k.id);
}

async function klikUstawien(idKliku: string, d: string, czat: number, s: SlowaTg, odswiez: (t: Tresc) => Promise<void>) {
  if (d === "test") {
    await odpowiedzKlik(idKliku, s.ustawienia.wysylamTest);
    const r = await tekstRaport("test");
    await wyslij(czat, r.tekst, { przyciski: r.przyciski });
    await zapiszWyslane("test");
    return;
  }
  let komunikat = s.ustawienia.zapisane;
  try {
    const w = await zmienUstawieniaTg({ ...KTO_TELEGRAM }, (t) => {
      if (d === "rap") {
        t.raporty = !t.raporty;
        komunikat = t.raporty ? s.ustawienia.raportyWl : s.ustawienia.raportyWyl;
      } else if (d === "st") {
        t.statystyki = !t.statystyki;
        komunikat = t.statystyki ? s.ustawienia.statystykiWl : s.ustawienia.statystykiWyl;
      } else if (d === "mi") {
        t.mile = !t.mile;
        komunikat = t.mile ? s.ustawienia.mileWl : s.ustawienia.mileWyl;
      } else if (d === "pw") {
        t.powiadomienia = !t.powiadomienia;
        komunikat = t.powiadomienia ? s.ustawienia.powiadomieniaWl : s.ustawienia.powiadomieniaWyl;
      } else if (d.startsWith("d:")) {
        const n = Number(d.slice(2));
        if (!(n >= 1 && n <= 7)) throw new BladUstawien("dzien");
        if (t.dni.includes(n)) {
          if (t.dni.length === 1) {
            komunikat = s.ustawienia.jedenDzien;
            throw new BladUstawien("jeden dzien");
          }
          t.dni = t.dni.filter((x) => x !== n);
        } else t.dni = [...t.dni, n];
      } else if (d.startsWith("g:")) {
        const g = d.slice(2);
        if (!GODZINY_W_BOCIE.includes(g) && !t.godziny.includes(g)) throw new BladUstawien("godzina");
        if (t.godziny.includes(g)) {
          if (t.godziny.length === 1) {
            komunikat = s.ustawienia.jednaGodzina;
            throw new BladUstawien("jedna godzina");
          }
          t.godziny = t.godziny.filter((x) => x !== g);
        } else {
          if (t.godziny.length >= 6) {
            komunikat = s.ustawienia.szescGodzin;
            throw new BladUstawien("6 godzin");
          }
          t.godziny = [...t.godziny, g];
        }
      } else if (d.startsWith("j:")) {
        const j = d.slice(2);
        if (j !== "pl" && j !== "en" && j !== "it") throw new BladUstawien("jezyk");
        t.jezyk = j;
      } else throw new BladUstawien("?");
    });
    void w;
  } catch (err) {
    if (!(err instanceof BladUstawien)) throw err;
    await odpowiedzKlik(idKliku, komunikat);
    return;
  }
  await odpowiedzKlik(idKliku, komunikat);
  await odswiez(await tekstUstawienia());
  /* po zmianie języka: nowa klawiatura pod polem wiadomości w nowym języku */
  if (d.startsWith("j:")) {
    const { s: nowe } = await ustawieniaBota();
    await wyslij(czat, nowe.polaczenie.start, { klawiatura: klawiatura(nowe), pole: nowe.menu.pole, cicho: true });
  }
}

/** Dla pętli: czy błąd to coś, po czym nie ma sensu ponawiać (zły czat, zablokowany bot). */
export const bladTrwaly = (e: unknown) => e instanceof BladTg && (e.kod === 400 || e.kod === 403 || e.kod === -4);
