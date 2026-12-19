import { rejestr, szyna } from "@/lib/szyna";
import { api } from "@/lib/api";
import { skocz } from "@/lib/skocz";
import { USLUGI_NA_STRONIE, type SalonId, type UslugaId } from "@/lib/typy-wspolne";
import { sciezka, type Jezyk } from "@/i18n/jezyki";
import type { ApiRozmowy, Narzedzie } from "./silnik";
import type { SlowaCzatu } from "./zalaczniki";
import { naFiltrGalerii, normFiltr, pasuje, pasujeSlowa, pobierzKatalog, stanRazem, znajdzKolor, znajdzOprawke, type OprawkaCzatu } from "./katalog";
import { bez, czyDaneZdrowia } from "./wspolne";

/*
 * Narzędzia asystenta na stronie (wykonuje je przeglądarka, model tylko o nie prosi).
 * Działają przez kontrakty innych funkcji: rejestr.galeria / rejestr.kontakt / rejestr.wizyta albo zdarzenia szyny;
 * gdy danej sekcji nie ma na tej stronie, czat przechodzi na stronę główną albo do strony oprawki.
 * Wynik (krótki JSON) wraca do modelu. Bez danych osobowych: imię i telefon wpisuje klient w formularzu w czacie.
 */
export type KontekstNarzedziStrony = {
  jezyk: Jezyk;
  s: SlowaCzatu;
  sekcje: Record<string, string>;
  nawiguj(url: string): void;
};

export const SEKCJE_STRONY = ["start", "nowosci", "oprawki", "wizyta", "soczewki", "salony", "litery", "kontakt"] as const;

type WolneDni = { dni: { data: string; otwarte: boolean; powod?: string; godziny: { g: string; wolne: boolean }[] }[]; dzis: string; granica: string };

const DATA = /^\d{4}-\d{2}-\d{2}$/;

export function salonZ(x: unknown): SalonId | null {
  const q = bez(x);
  if (!q) return null;
  if (q.includes("skocz")) return "skoczow";
  if (q.includes("wapien") || q.includes("bielsk")) return "wapienica";
  return null;
}
function uslugaZ(x: unknown): UslugaId {
  const q = bez(x);
  if ((USLUGI_NA_STRONIE as readonly string[]).includes(q)) return q as UslugaId;
  if (/soczew|lens|lent|kontakt/.test(q)) return "soczewki";
  if (/przymiar|fitting|prova|oprawk|frame|montatur/.test(q)) return "przymiarka";
  return "badanie";
}
function godzinaZ(x: unknown): string | null {
  const m = String(x ?? "").match(/(\d{1,2})[:.](\d{2})/);
  if (!m) return null;
  return `${Number(m[1])}:${m[2]}`;
}
function lista(x: unknown): string[] {
  if (Array.isArray(x)) return x.map((v) => String(v));
  if (typeof x === "string") return x.split(/[,;|]/).map((v) => v.trim()).filter(Boolean);
  return [];
}
/* stan osobno dla salonów: model mylił "jest w Bielsku" przy sztukach tylko w Skoczowie */
const krotko = (o: OprawkaCzatu) => ({
  id: o.id,
  nazwa: o.nazwa,
  cena: o.cena,
  sztuk: { razem: stanRazem(o), skoczow: o.stan.skoczow, bielskoBiala: o.stan.wapienica },
});

async function wolne(salon: SalonId, od: string | undefined, dni: number, usluga: UslugaId): Promise<WolneDni["dni"]> {
  const q = new URLSearchParams({ salon, dni: String(dni), usluga });
  if (od) q.set("od", od);
  try {
    return (await api<WolneDni>(`/api/wizyty/wolne?${q}`)).dni;
  } catch (e) {
    /* zapasowo: sekcja Wizyta wystawia rejestr.wizyta.wolne */
    const w = rejestr.wizyta?.wolne;
    if (!w || !od) throw e;
    const [r, m, d] = od.split("-").map(Number);
    const daty = Array.from({ length: dni }, (_, i) => new Date(Date.UTC(r, m - 1, d + i)).toISOString().slice(0, 10));
    return Promise.all(daty.map(async (data) => ({ data, otwarte: true, godziny: (await w(salon, data)).map((g) => ({ g, wolne: true })) })));
  }
}

export function narzedziaStrony(k: KontekstNarzedziStrony, a: ApiRozmowy): Record<string, Narzedzie> {
  const { s } = k;
  const nazwaFiltra = (f: string) => {
    const [x, v = ""] = f.split(":");
    if (x === "nowosc") return s.filtry.nowosc;
    if (x === "cena") return s.filtry.cenaDo(Number(v));
    const n: unknown = (s.filtry as Record<string, unknown>)[v];
    return typeof n === "string" ? n : v;
  };
  const naStronieGlownej = (id: string) => !!document.getElementById(id);

  return {
    pokaz_oprawki: {
      opis: "Pokazuje klientowi karty oprawek z katalogu (zdjęcie, nazwa, cena, kolory, stan, przyciski Zobacz i Zapytaj). Użyj zawsze, gdy wymieniasz konkretne modele. Najwyżej 6.",
      parametry: {
        type: "object",
        properties: { ids: { type: "array", items: { type: "string" }, description: "id oprawek z katalogu" } },
        required: ["ids"],
      },
      wystarczy: true,
      async wykonaj(args) {
        const kat = await pobierzKatalog();
        const znalezione: OprawkaCzatu[] = [],
          brak: string[] = [];
        for (const id of lista(args.ids)) {
          const o = znajdzOprawke(kat, id);
          if (o && !znalezione.includes(o)) znalezione.push(o);
          else if (!o) brak.push(id);
        }
        if (!znalezione.length) return { blad: "Nie ma takich oprawek w katalogu. Użyj id z katalogu." };
        const wybrane = znalezione.slice(0, 6);
        a.dodajZal({ rodzaj: "karty", ids: wybrane.map((o) => o.id) });
        return { pokazane: wybrane.map(krotko), ...(brak.length ? { nieMaWKatalogu: brak } : {}) };
      },
    },

    filtruj_galerie: {
      opis: "Ustawia filtry galerii oprawek na stronie i przewija do niej. Filtry: nowosc, typ:korekcyjne, typ:przeciwsloneczne, dla:damskie, dla:meskie, dla:unisex, material:metal, material:acetat. Budżet klienta podaj w polu cenaDo (dokładnie kwota klienta w złotych), nie w filtrach. Kształt, kolor albo nazwę (np. okrągłe, panto, kocie oko, złote) podaj w polu szukaj, nie w filtrach. Pusta lista, puste szukaj i brak cenaDo czyszczą filtry.",
      parametry: {
        type: "object",
        properties: {
          filtry: { type: "array", items: { type: "string" } },
          szukaj: { type: "string", description: "słowa: kształt, kolor albo nazwa modelu" },
          cenaDo: { type: "number", description: "najwyższa cena w zł, dokładnie ta, którą podał klient (pomiń, gdy nie podał budżetu)" },
        },
        required: ["filtry"],
      },
      wystarczy: true,
      async wykonaj(args) {
        const F = [...new Set(lista(args.filtry).map(normFiltr).filter((f): f is string => !!f))];
        /* budżet z osobnego pola ma pierwszeństwo przed "cena:..." w filtrach (model kopiował przykład z opisu) */
        const cenaDo = Math.round(Number(args.cenaDo));
        if (Number.isFinite(cenaDo) && cenaDo > 0) {
          for (let i = F.length - 1; i >= 0; i--) if (F[i].startsWith("cena:")) F.splice(i, 1);
          F.push(`cena:${cenaDo}`);
        }
        const q = typeof args.szukaj === "string" ? args.szukaj.trim().slice(0, 60) : "";
        const kat = await pobierzKatalog();
        const pasujace = kat.oprawki.filter((o) => pasuje(o, F) && pasujeSlowa(o, q));
        await a.zamknijArkusz();
        const f = naFiltrGalerii(F, q);
        /* galeria słucha szyny: ustawia filtr i sama przewija do siebie; bez galerii przechodzimy na stronę główną */
        szyna.emit("galeria:filtruj", f);
        if (!rejestr.galeria) {
          if (naStronieGlownej("oprawki")) skocz("oprawki");
          else k.nawiguj(`${sciezka(k.jezyk, "/")}#oprawki`);
        }
        const opis = [...F.map(nazwaFiltra), ...(q ? [`"${q}"`] : [])];
        a.akcja(opis.length ? s.akcje.galeria(opis.join(", ")) : s.akcje.galeriaBez);
        return { filtry: F, ...(q ? { szukaj: q } : {}), ile: pasujace.length, przyklady: pasujace.slice(0, 6).map(krotko) };
      },
    },

    otworz_oprawke: {
      opis: "Otwiera podgląd jednej oprawki na stronie (duże zdjęcia, kolory). Kolor opcjonalnie.",
      parametry: {
        type: "object",
        properties: { id: { type: "string" }, kolor: { type: "string", description: "slug koloru z katalogu" } },
        required: ["id"],
      },
      wystarczy: true,
      async wykonaj(args) {
        const kat = await pobierzKatalog();
        const o = znajdzOprawke(kat, args.id);
        if (!o) return { blad: "Nie ma takiej oprawki w katalogu." };
        const kolor = znajdzKolor(o, args.kolor);
        await a.zamknijArkusz();
        if (rejestr.galeria) rejestr.galeria.otworz(o.id, kolor);
        else k.nawiguj(sciezka(k.jezyk, `/oprawki/${o.id}`));
        a.akcja(s.akcje.podglad(o.nazwa));
        return { otwarta: krotko(o), ...(kolor ? { kolor } : {}) };
      },
    },

    dodaj_do_zapytania: {
      opis: "Dodaje oprawkę do listy w formularzu kontaktu (klient pyta salon o model przed przyjazdem).",
      parametry: {
        type: "object",
        properties: { id: { type: "string" }, kolor: { type: "string" } },
        required: ["id"],
      },
      wystarczy: true,
      async wykonaj(args) {
        const kat = await pobierzKatalog();
        const o = znajdzOprawke(kat, args.id);
        if (!o) return { blad: "Nie ma takiej oprawki w katalogu." };
        const kolor = znajdzKolor(o, args.kolor);
        if (rejestr.kontakt) rejestr.kontakt.dodaj(o.id, kolor);
        else szyna.emit("kontakt:dodaj", { oprawkaId: o.id, ...(kolor ? { kolor } : {}) });
        a.akcja(s.akcje.zapytanie(o.nazwa));
        return { dodano: o.nazwa, lista: rejestr.kontakt?.lista() ?? [o.id] };
      },
    },

    zarezerwuj_oprawke: {
      opis: "Pokazuje w czacie formularz rezerwacji oprawek z odbiorem w salonie. Klient sam wpisuje imię i telefon i wysyła. Płatność przy odbiorze.",
      parametry: {
        type: "object",
        properties: {
          id: { type: "string" },
          kolor: { type: "string" },
          salon: { type: "string", enum: ["skoczow", "wapienica"] },
        },
        required: ["id"],
      },
      wystarczy: true,
      async wykonaj(args) {
        const kat = await pobierzKatalog();
        const o = znajdzOprawke(kat, args.id);
        if (!o) return { blad: "Nie ma takiej oprawki w katalogu." };
        const kolor = znajdzKolor(o, args.kolor);
        const salon = salonZ(args.salon) ?? undefined;
        a.dodajZal({ rodzaj: "rezerwacja", oprawkaId: o.id, ...(kolor ? { kolor } : {}), ...(salon ? { salon } : {}) });
        return { formularz: "pokazany", oprawka: krotko(o), stan: o.stan, uwaga: "Klient sam wysyła formularz. Płatność przy odbiorze w salonie." };
      },
    },

    wolne_terminy: {
      opis: "Sprawdza wolne godziny wizyt w salonie i pokazuje je klientowi jako przyciski. Od jutra; dzisiaj tylko telefonicznie.",
      parametry: {
        type: "object",
        properties: {
          salon: { type: "string", enum: ["skoczow", "wapienica"] },
          usluga: { type: "string", enum: [...USLUGI_NA_STRONIE] },
          od: { type: "string", description: "pierwszy dzień YYYY-MM-DD (domyślnie jutro)" },
          dni: { type: "number", description: "ile dni sprawdzić, 1-14 (domyślnie 7)" },
          oprawka: { type: "string", description: "id oprawki do przymiarki (opcjonalnie)" },
        },
        required: ["salon"],
      },
      wystarczy: true,
      async wykonaj(args) {
        const salon = salonZ(args.salon);
        if (!salon) return { blad: "Podaj salon: skoczow albo wapienica." };
        const usluga = uslugaZ(args.usluga);
        const od = typeof args.od === "string" && DATA.test(args.od) ? args.od : undefined;
        const ile = Math.min(14, Math.max(1, Math.round(Number(args.dni) || 7)));
        const dni = (await wolne(salon, od, ile, usluga))
          .map((d) => ({ data: d.data, wolne: d.godziny.filter((g) => g.wolne).map((g) => g.g) }))
          .filter((d) => d.wolne.length);
        if (!dni.length) return { salon, usluga, wolne: [], uwaga: "Brak wolnych godzin w tych dniach. Zaproponuj inne dni albo drugi salon." };
        const kat = await pobierzKatalog().catch(() => null);
        const oprawka = kat ? znajdzOprawke(kat, args.oprawka)?.id : undefined;
        const pokaz = dni.slice(0, 4);
        a.dodajZal({ rodzaj: "terminy", salon, usluga, ...(oprawka ? { oprawka } : {}), dni: pokaz });
        return {
          salon,
          usluga,
          najblizszy: { data: pokaz[0].data, godzina: pokaz[0].wolne[0] },
          dni: pokaz.map((d) => ({ data: d.data, wolnych: d.wolne.length, od: d.wolne[0], do: d.wolne[d.wolne.length - 1] })),
          uwaga: "Klient widzi godziny jako przyciski i klika wybraną: formularz pojawi się sam.",
        };
      },
    },

    zarezerwuj_wizyte: {
      opis: "Pokazuje w czacie formularz rezerwacji wybranego terminu (klient sam wpisuje imię i telefon). Wymaga salonu, daty i godziny.",
      parametry: {
        type: "object",
        properties: {
          salon: { type: "string", enum: ["skoczow", "wapienica"] },
          data: { type: "string", description: "YYYY-MM-DD" },
          godzina: { type: "string", description: "np. 10:30" },
          usluga: { type: "string", enum: [...USLUGI_NA_STRONIE] },
          oprawka: { type: "string" },
        },
        required: ["salon", "data", "godzina"],
      },
      wystarczy: true,
      async wykonaj(args) {
        const salon = salonZ(args.salon);
        const data = typeof args.data === "string" && DATA.test(args.data) ? args.data : null;
        const godzina = godzinaZ(args.godzina);
        if (!salon || !data || !godzina) return { blad: "Potrzebny salon, data YYYY-MM-DD i godzina GG:MM." };
        const usluga = uslugaZ(args.usluga);
        const dzien = (await wolne(salon, data, 1, usluga).catch(() => []))[0];
        if (dzien) {
          const slot = dzien.godziny.find((g) => g.g === godzina);
          if (!slot || !slot.wolne) return { blad: "Ten termin nie jest wolny.", wolneTegoDnia: dzien.godziny.filter((g) => g.wolne).map((g) => g.g) };
        }
        const kat = await pobierzKatalog().catch(() => null);
        const oprawka = kat ? znajdzOprawke(kat, args.oprawka)?.id : undefined;
        a.dodajZal({ rodzaj: "wizyta", salon, usluga, data, godzina, ...(oprawka ? { oprawka } : {}) });
        return { formularz: "pokazany", salon, data, godzina, usluga, uwaga: "Klient sam wpisuje imię i telefon i wysyła formularz." };
      },
    },

    godziny_salonow: {
      opis: "Pokazuje kartę z godzinami otwarcia obu salonów, adresami i telefonami (z informacją, czy teraz jest otwarte).",
      parametry: { type: "object", properties: {} },
      wystarczy: true,
      async wykonaj() {
        const kat = await pobierzKatalog();
        a.dodajZal({ rodzaj: "godziny" });
        return { pokazane: kat.salony.map((x) => x.miasto) };
      },
    },

    przejdz_do: {
      opis: "Przewija stronę do sekcji: start, nowosci, litery (tablica do badania wzroku), oprawki (galeria), wizyta, soczewki, salony, kontakt.",
      parametry: {
        type: "object",
        properties: { sekcja: { type: "string", enum: [...SEKCJE_STRONY] } },
        required: ["sekcja"],
      },
      wystarczy: true,
      async wykonaj(args) {
        const id = SEKCJE_STRONY.find((x) => x === bez(args.sekcja).trim());
        if (!id) return { blad: "Nie ma takiej sekcji." };
        const nazwa = k.sekcje[id] ?? id;
        await a.zamknijArkusz();
        if (naStronieGlownej(id)) skocz(id, { etykieta: nazwa });
        else k.nawiguj(`${sciezka(k.jezyk, "/")}#${id}`);
        a.akcja(s.akcje.sekcja(nazwa));
        return { sekcja: id };
      },
    },

    popros_o_sprowadzenie: {
      opis: "Gdy czegoś nie ma w katalogu albo na stanie: wpisuje prośbę o sprowadzenie do formularza kontaktu i przenosi tam klienta (klient sam wysyła formularz).",
      parametry: {
        type: "object",
        properties: { zapytanie: { type: "string", description: "czego klient szuka, krótko, bez danych osobowych i bez danych o zdrowiu" } },
        required: ["zapytanie"],
      },
      wystarczy: true,
      async wykonaj(args) {
        const q = String(args.zapytanie ?? "").trim().slice(0, 200);
        if (!q) return { blad: "Napisz krótko, czego klient szuka." };
        if (czyDaneZdrowia(q)) return { blad: "Bez danych o zdrowiu." };
        const nazwa = k.sekcje.kontakt ?? "Kontakt";
        await a.zamknijArkusz();
        if (rejestr.kontakt?.sprowadz) rejestr.kontakt.sprowadz(q);
        else if (naStronieGlownej("kontakt")) skocz("kontakt", { etykieta: nazwa });
        else k.nawiguj(`${sciezka(k.jezyk, "/")}#kontakt`);
        a.akcja(s.akcje.sekcja(nazwa));
        return { ok: true, uwaga: "Prośba jest w formularzu kontaktu, klient sam go wysyła." };
      },
    },
  };
}

/**
 * Zasada strony: modele z katalogu zawsze jako karty. Model czasem wymienia nazwy w tekście (np. po filtruj_galerie)
 * i nie woła pokaz_oprawki: wtedy po turze dokładamy karty sami. Nazwy szukamy dokładnie (z wielkiej litery jak
 * w katalogu, całe słowa, najpierw najdłuższe), więc "czerwone oprawki" w środku zdania nie daje karty modelu Czerwone.
 */
export async function kartyZTekstu(tekst: string): Promise<string[]> {
  if (!tekst) return [];
  const kat = await pobierzKatalog().catch(() => null);
  if (!kat) return [];
  let t = tekst;
  const znalezione: { id: string; gdzie: number }[] = [];
  for (const o of [...kat.oprawki].sort((a, b) => b.nazwa.length - a.nazwa.length)) {
    const wzor = new RegExp(`(^|[^\\p{L}\\p{N}])${o.nazwa.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u");
    const m = wzor.exec(t);
    if (!m) continue;
    znalezione.push({ id: o.id, gdzie: m.index });
    t = t.slice(0, m.index) + " ".repeat(m[0].length) + t.slice(m.index + m[0].length);
  }
  /* kolejność jak w tekście, najwyżej 6 */
  return znalezione
    .sort((a, b) => a.gdzie - b.gdzie)
    .slice(0, 6)
    .map((z) => z.id);
}

/** Co klient ma teraz na ekranie (bez danych osobowych): sekcja, oglądana oprawka, lista zapytania, filtry galerii. */
export function kontekstStrony(): string {
  const czesci: string[] = [];
  const m = location.pathname.match(/\/oprawki\/([^/?#]+)/);
  if (m) czesci.push(`Klient ogląda stronę oprawki: ${decodeURIComponent(m[1])}.`);
  const sekcje = Array.from(document.querySelectorAll<HTMLElement>("[data-sekcja][id]"));
  const srodek = innerHeight / 2;
  const tu = sekcje.find((el) => {
    const r = el.getBoundingClientRect();
    return r.top <= srodek && r.bottom >= srodek;
  });
  if (tu) czesci.push(`Klient jest w sekcji: ${tu.id}.`);
  const zapytanie = rejestr.kontakt?.lista() ?? [];
  if (zapytanie.length) czesci.push(`Oprawki dodane do zapytania: ${zapytanie.join(", ")}.`);
  try {
    const a = rejestr.galeria?.aktywne?.();
    if (a) {
      const f = [...a.rodzaj, ...a.dla, ...a.material, a.nowosc ? "nowosc" : "", a.szukaj ? `szukaj "${a.szukaj.slice(0, 40)}"` : ""].filter(Boolean);
      if (f.length) czesci.push(`Filtry galerii: ${f.join(", ")} (${a.ile} oprawek).`);
    }
  } catch {
    /* galeria bez aktywne() */
  }
  return czesci.join("\n");
}
