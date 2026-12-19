import "server-only";
import { baza } from "@/server/baza";
import { dataPl, dzienTygodnia, dzisiaj, znacznik } from "@/lib/czas";
import { NAZWY_USLUG, type SalonId } from "@/lib/typy-wspolne";
import { BladTg, wyslij } from "./api";
import { czytajStan, zajmijKlucz, zmienStan, zwolnijKlucze } from "./stan";
import { tekstRaport } from "./teksty";
import { e, godz, jezykBota, ktosInnyOdbiera, log, MIASTO, poOdpowiedzi, slowa, tgGlobal, token, trybOdbioru } from "./wspolne";
import { zapiszWyslane } from "./wyslane";

/*
 * Harmonogram raportów. Pory z ustawień (ustawienia.telegram: dni 1..7, godziny "GG:MM", strefa Europe/Warsaw), raport
 * tylko do sparowanego czatu. Kto sprawdza, czy już pora:
 *   tryb "strona" (komputer): zegar co 30 s, raport idzie najdalej 10 minut po porze,
 *   tryb "webhook" (Vercel): zegar nie przeżywa między zapytaniami, więc sprawdza zwykły ruch (raportPrzyOkazji(), najwyżej
 *   raz na minutę na instancję) i trasa codziennego crona (sprawdzRaporty()). Ruch bywa rzadki, więc okno ma 6 godzin.
 *   Gdy w tym czasie minęło kilka pór, idzie jeden raport (za ostatnią), reszta jest uznana za załatwioną.
 *
 * Raz na wszystkie instancje: najpierw rezerwacja klucza "RRRR-MM-DD GG:MM" w bazie (stan.raporty), potem wysyłka.
 * Klucz wraca do puli tylko wtedy, gdy wiadomość na pewno nie dotarła. Gdy Telegram nie odpowiedział i nie wiadomo, czy
 * ją ma, nie ponawiamy: lepszy brak raportu niż dwa.
 * Pora sprzed zmiany ustawień albo sprzed połączenia bota nie wysyła raportu wstecz.
 *
 * Powiadomienia ze strony (nowa wizyta, zapytanie, rezerwacja, soczewki): trasa, która zapisała rekord, ogłasza go przez
 * globalThis.__dobnerPowiadomienia. Odbiorca (tu) od razu zapisuje się do after(), więc Vercel trzyma funkcję, aż
 * wiadomość wyjdzie. Pisze do właściciela, gdy ustawienia.telegram.powiadomienia jest true (domyślnie wyłączone),
 * raz na rekord, najwyżej 20 na godzinę, bez imion, telefonów i danych o zdrowiu.
 */
const OKNO_MS = 10 * 60_000;
const OKNO_WEBHOOK_MS = 6 * 3600_000;
const CO_ILE_MS = 30_000;
const CO_ILE_PRZY_OKAZJI_MS = 60_000;
const POWIADOMIEN_NA_GODZINE = 20;

type Pory = { raporty: boolean; dni: number[]; godziny: string[] };
const odcisk = (t: Pory) => JSON.stringify({ r: t.raporty, d: [...t.dni].sort(), g: [...t.godziny].sort() });

function poraDzis(dzis: string, g: string): number {
  const [h, m] = g.split(":").map(Number);
  const d = dataPl(dzis);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

/** Zegar dla procesu, który żyje cały czas (komputer). Na Vercelu nie startuje. */
export function uruchomHarmonogram() {
  const h = tgGlobal.harmonogram;
  if (h.timer) clearInterval(h.timer);
  const wersja = ++h.wersja;
  const tik = () => void sprawdzRaporty().catch((err: unknown) => log("harmonogram", err instanceof Error ? err.message.slice(0, 120) : "?"));
  h.timer = setInterval(() => {
    if (tgGlobal.harmonogram.wersja === wersja) tik();
  }, CO_ILE_MS);
  /* nie trzymaj procesu przy życiu tylko dla harmonogramu */
  (h.timer as { unref?: () => void }).unref?.();
  tik();
}

/**
 * Sprawdzenie przy zwykłym ruchu (trasy /api/zdarzenia, /api/telegram/stan, webhook). Działa tylko w trybie "webhook".
 * Koszt zwykłego wywołania: porównanie dwóch liczb. Raz na minutę na instancję: po odpowiedzi dwa małe odczyty z bazy.
 */
export function raportPrzyOkazji(): void {
  if (trybOdbioru() !== "webhook" || !token()) return;
  const h = tgGlobal.harmonogram;
  if (Date.now() - h.ostatnio < CO_ILE_PRZY_OKAZJI_MS) return;
  h.ostatnio = Date.now();
  poOdpowiedzi("harmonogram", sprawdzRaporty);
}

export type WynikHarmonogramu = { wynik: "wyslany" | "nie-pora" | "niepolaczony" | "wylaczony" | "blad"; pora?: string };

/**
 * Sprawdza, czy jest pora raportu, i wysyła go najwyżej raz. Można wołać dowolnie często i z wielu instancji naraz.
 * Dla trasy codziennego crona: `await sprawdzRaporty()` (eksport z @/features/telegram/serwer).
 */
export async function sprawdzRaporty(): Promise<WynikHarmonogramu> {
  tgGlobal.harmonogram.ostatnio = Date.now();
  const tryb = trybOdbioru();
  if (tryb === "wylaczony" || !token()) return { wynik: "wylaczony" };
  /* komputer: piszemy dopiero, gdy wiadomo, że to ten serwer odbiera wiadomości bota (patrz ktosInnyOdbiera) */
  if (tryb === "strona" && (!tgGlobal.petla.ostatniOdbior || ktosInnyOdbiera())) return { wynik: "wylaczony" };
  baza.odswiez();
  const st = await czytajStan();
  if (!st.czat) return { wynik: "niepolaczony" };
  const t = (await baza.czytaj("ustawienia")).telegram;
  const klucz = odcisk(t);
  let odKiedy = st.ustawieniaOd?.klucz === klucz ? st.ustawieniaOd.t : null;
  if (!odKiedy) {
    const zmieniono = await kiedyZmieniono(klucz);
    odKiedy = zmieniono;
    await zmienStan((s) => {
      s.ustawieniaOd = { klucz, t: zmieniono };
    });
  }
  const dzis = dzisiaj();
  if (!t.raporty || !t.dni.includes(dzienTygodnia(dzis))) return { wynik: "nie-pora" };
  const teraz = Date.now();
  const okno = tryb === "webhook" ? OKNO_WEBHOOK_MS : OKNO_MS;
  const od = Math.max(Date.parse(odKiedy), Date.parse(st.czat.od));
  const pory = [...t.godziny].sort().filter((g) => {
    const pora = poraDzis(dzis, g);
    return pora <= teraz && teraz - pora < okno && pora > od && !st.raporty.includes(`${dzis} ${g}`);
  });
  if (!pory.length) return { wynik: "nie-pora" };
  const g = pory[pory.length - 1];
  const klucze = pory.map((x) => `${dzis} ${x}`);
  const moje = await zmienStan((s) => {
    if (!s.czat || s.raporty.includes(`${dzis} ${g}`)) return false;
    for (const k of klucze) zajmijKlucz(s, k);
    return true;
  });
  if (!moje) return { wynik: "nie-pora" };
  try {
    await wyslijRaport("plan");
    log("raport wyslany", g);
    return { wynik: "wyslany", pora: g };
  } catch (err) {
    /* błąd przed wysyłką (np. baza) albo Telegram na pewno jej nie przyjął, a za chwilę może: pora wraca do puli */
    const ponowic = !(err instanceof BladTg) || err.niedotarlo;
    log("raport nie wyszedl", err instanceof BladTg ? err.kod : "?", ponowic ? "ponowie" : "bez ponawiania");
    if (ponowic) await zwolnijKlucze(klucze);
    return { wynik: "blad", pora: g };
  }
}

/**
 * Od kiedy obowiązują bieżące pory raportów. Panel i bot zapisują każdą zmianę ustawień w historii, więc bierzemy czas
 * z ostatniego wpisu, który zmienił pory. Gdy go nie ma (pierwszy start, cofnięcie, dane przykładowe): teraz.
 */
async function kiedyZmieniono(klucz: string): Promise<string> {
  const pory = (v: unknown) => {
    const t = (v as { telegram?: Partial<Pory> } | null | undefined)?.telegram;
    return t && Array.isArray(t.dni) && Array.isArray(t.godziny) ? odcisk(t as Pory) : null;
  };
  for (const h of await baza.czytaj("historia")) {
    if (h.kolekcja !== "ustawienia") continue;
    const przed = pory(h.przed),
      po = pory(h.po);
    if (przed && po && przed === po) continue;
    if (przed && po === klucz) return h.t;
    break;
  }
  return znacznik();
}

/** Raport do sparowanego czatu ("plan" z harmonogramu, "test" z panelu albo przycisku). */
export async function wyslijRaport(rodzaj: "plan" | "test"): Promise<boolean> {
  const r = await tekstRaport(rodzaj);
  const st = await czytajStan();
  if (!st.czat) return false;
  await wyslij(st.czat.id, r.tekst, { przyciski: r.przyciski });
  /* wiadomość już poszła: błąd zapisu licznika nie może jej powtórzyć */
  await zapiszWyslane(rodzaj === "plan" ? "raport" : "test").catch(() => log("licznik wyslanych: blad zapisu"));
  return true;
}

/* ---------- powiadomienia ze strony ---------- */
type PowiadomienieStrony = { rodzaj: "wizyta" | "zapytanie" | "rezerwacja" | "soczewki"; tekst: string; salon?: SalonId; id: string };
type Odbiorca = (p: PowiadomienieStrony) => void | Promise<void>;
const gp = globalThis as typeof globalThis & { __dobnerPowiadomienia?: Set<Odbiorca> };

export function podlaczPowiadomienia() {
  const zbior = (gp.__dobnerPowiadomienia ??= new Set());
  if (tgGlobal.odbiornik) zbior.delete(tgGlobal.odbiornik as Odbiorca);
  /* ogłoszenie przychodzi w trakcie zapytania, które zapisało rekord, więc after() wie, na co czekać */
  const odbiorca: Odbiorca = (p) => poOdpowiedzi("powiadomienie", () => powiadom(p));
  tgGlobal.odbiornik = odbiorca as (p: unknown) => void;
  zbior.add(odbiorca);
}

function dataKrotka(data: string, j: ReturnType<typeof jezykBota>) {
  const s = slowa(j);
  const [, m, d] = data.split("-").map(Number);
  return `${s.czas.dzienKrotki(dzienTygodnia(data) - 1)} ${s.czas.data(d, m - 1)}`;
}

/** Krótka wiadomość o nowej rzeczy ze strony. Treść budujemy sami z rekordu: bez imion i danych o zdrowiu. */
export async function powiadom(p: PowiadomienieStrony): Promise<void> {
  if (trybOdbioru() === "wylaczony" || !token() || ktosInnyOdbiera()) return;
  baza.odswiez(); /* rekord zapisała przed chwilą trasa, a ta paczka kodu ma własną pamięć odczytów (nawet w tej samej instancji) */
  const ust = await baza.czytaj("ustawienia");
  if (ust.telegram.powiadomienia !== true) return;
  const j = jezykBota(ust.telegram.jezyk);
  const s = slowa(j);
  const salonN = (x: SalonId | null | undefined) => (x ? MIASTO[x] : s.powiadomienia.dowolnySalon);
  let w: string[] | null = null;
  if (p.rodzaj === "wizyta") {
    const r = (await baza.czytaj("wizyty")).find((x) => x.id === p.id);
    if (r) w = [s.powiadomienia.wizyta, s.powiadomienia.wizytaOpis(salonN(r.salon), dataKrotka(r.data, j), godz(r.godzina), NAZWY_USLUG[r.usluga][j])];
  } else if (p.rodzaj === "zapytanie") {
    const [r, opr] = await Promise.all([baza.czytaj("zapytania").then((l) => l.find((x) => x.id === p.id)), baza.czytaj("oprawki")]);
    if (r) {
      const nazwy = r.oprawki.map((o) => opr.find((x) => x.id === o.id)?.nazwa).filter(Boolean) as string[];
      w = [r.rodzaj === "soczewki" ? s.powiadomienia.zapytanieSoczewki : s.powiadomienia.zapytanie, s.powiadomienia.zapytanieOpis(salonN(r.salon), e(nazwy.slice(0, 4).join(", ")))];
    }
  } else {
    const r = (await baza.czytaj("zamowienia")).find((x) => x.id === p.id);
    if (r) {
      w =
        p.rodzaj === "soczewki"
          ? [s.powiadomienia.soczewki, `${salonN(r.salon)}.`]
          : [s.powiadomienia.rezerwacja, s.powiadomienia.rezerwacjaOpis(salonN(r.salon), e(r.numer), e(r.pozycje.filter((x) => x.rodzaj === "oprawka").map((x) => x.nazwa).slice(0, 4).join(", ") || r.pozycje.length))];
    }
  }
  if (!w) return;
  w.push(`<i>${s.powiadomienia.wPanelu}</i>`);

  /* rezerwacja przed wysyłką: jeden rekord = jedna wiadomość, limit na godzinę liczony wspólnie dla wszystkich instancji */
  const t = znacznik();
  const czat = await zmienStan((st) => {
    if (!st.czat) return null;
    const odGodziny = Date.now() - 3600_000;
    if ((st.wyslane ?? []).filter((x) => x.rodzaj === "powiadomienie" && Date.parse(x.t) > odGodziny).length >= POWIADOMIEN_NA_GODZINE) return null;
    if (!zajmijKlucz(st, `p:${p.rodzaj}:${p.id}`)) return null;
    st.wyslane = [...(st.wyslane ?? []), { t, rodzaj: "powiadomienie" as const }].slice(-300);
    return st.czat.id;
  });
  if (czat === null) return;
  try {
    await wyslij(czat, w.join("\n"));
  } catch (err) {
    log("powiadomienie nie wyszlo", err instanceof BladTg ? err.kod : "?");
    await zmienStan((st) => {
      st.wyslane = (st.wyslane ?? []).filter((x) => !(x.rodzaj === "powiadomienie" && x.t === t));
    });
  }
}
