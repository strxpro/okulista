import type { DzienWolny, Salon, Ustawienia, Wizyta } from "@/server/typy";
import { dodajDni, minuty } from "@/lib/czas";
import { godzinyWDniu } from "@/lib/godziny";
import { GODZINY_WIZYT, type SalonId, type UslugaId } from "@/lib/typy-wspolne";

/*
 * Wolne terminy: czyste funkcje (serwer i przeglądarka, bez Node i bez Reacta).
 * Reguły jak w rozpisce (wizyta.js): zapisy od jutra do końca trzeciego miesiąca po bieżącym (ustawienia.miesiaceWizyt),
 * sloty co 45 minut z GODZINY_WIZYT mieszczące się w godzinach otwarcia (sobota w Skoczowie 9:00 do 12:00, Bielsko-Biała
 * w soboty nie pracuje), święta i zamknięte dni z kolekcji "wolne", przełącznik "Sobota w Skoczowie", a do tego
 * istniejące wizyty: każda zajmuje przedział [godzina, godzina + czas usługi) i blokuje sloty, które na niego nachodzą.
 */
export type Powod = "swieto" | "zamkniete" | "niedziela" | "sobota" | "pelny" | "minal" | "zaDaleko";
export type Slot = { g: string; wolne: boolean };
export type StanDnia = { data: string; otwarte: boolean; powod?: Powod; godziny: Slot[] };

/** Czas usług w minutach. Strona rezerwuje tylko pierwsze trzy; odbiór i regulację wpisuje salon w panelu. */
export const CZAS_USLUGI: Record<UslugaId, number> = { badanie: 45, soczewki: 45, przymiarka: 45, odbior: 15, regulacja: 15 };
export const DLUGOSC_SLOTU = 45;

/** Ostatni dzień, na który można się zapisać: koniec miesiąca (bieżący + miesiace). 2026-12-15, 3 -> 2027-03-31. */
export function granicaRezerwacji(dzis: string, miesiace: number): string {
  const [r, m] = dzis.split("-").map(Number);
  return new Date(Date.UTC(r, m + miesiace, 0)).toISOString().slice(0, 10);
}

export type Przedzial = { od: number; do: number };

/** Zajęte przedziały salonu w dniach: klucz "YYYY-MM-DD". Odwołane wizyty nie blokują terminu. */
export function zajetosc(wizyty: readonly Pick<Wizyta, "salon" | "data" | "godzina" | "usluga" | "status">[], salon: SalonId) {
  const m = new Map<string, Przedzial[]>();
  for (const w of wizyty) {
    if (w.salon !== salon || w.status === "odwolana") continue;
    const od = minuty(w.godzina);
    const lista = m.get(w.data) ?? [];
    lista.push({ od, do: od + (CZAS_USLUGI[w.usluga] ?? DLUGOSC_SLOTU) });
    m.set(w.data, lista);
  }
  return m;
}

export type KontekstSalonu = {
  salon: Salon;
  wolne: readonly DzienWolny[];
  ustawienia: Pick<Ustawienia, "sobotaSkoczow">;
  zajete: ReadonlyMap<string, readonly Przedzial[]>;
  dzis: string;
  granica: string;
};

/** Stan jednego dnia w salonie: otwarte?, dlaczego nie, sloty z informacją, czy są wolne. */
export function stanDnia(data: string, k: KontekstSalonu, dlugosc = DLUGOSC_SLOTU): StanDnia {
  if (data <= k.dzis) return { data, otwarte: false, powod: "minal", godziny: [] };
  if (data > k.granica) return { data, otwarte: false, powod: "zaDaleko", godziny: [] };
  const { godziny, powod } = godzinyWDniu(k.salon, data, k.wolne, k.ustawienia);
  if (!godziny) return { data, otwarte: false, powod: powod ?? "zamkniete", godziny: [] };
  const od = minuty(godziny.od),
    doM = minuty(godziny.do),
    zaj = k.zajete.get(data) ?? [];
  const sloty = GODZINY_WIZYT.filter((g) => minuty(g) >= od && minuty(g) + dlugosc <= doM).map((g) => {
    const s = minuty(g),
      e = s + dlugosc;
    return { g, wolne: !zaj.some((z) => z.od < e && s < z.do) };
  });
  if (!sloty.length) return { data, otwarte: false, powod: "zamkniete", godziny: [] };
  return { data, otwarte: true, powod: sloty.some((s) => s.wolne) ? undefined : "pelny", godziny: sloty };
}

/* ---------- zwarty zapis kalendarza (props z serwera do przeglądarki) ----------
 * Dzień otwarty: "<indeks pierwszego slotu w GODZINY_WIZYT>:<bity>", np. "0:1101111111" (1 = wolne).
 * Dzień zamknięty: "-<powód>", np. "-swieto". Kalendarz salonu to tablica kodów od daty "od" dzień po dniu.
 */
export type KalendarzSalonu = { od: string; dni: string[] };

export function kodDnia(s: StanDnia): string {
  if (!s.otwarte || !s.godziny.length) return "-" + (s.powod ?? "zamkniete");
  const i = GODZINY_WIZYT.indexOf(s.godziny[0].g as (typeof GODZINY_WIZYT)[number]);
  return `${Math.max(0, i)}:${s.godziny.map((g) => (g.wolne ? "1" : "0")).join("")}`;
}

export function dzienZKodu(data: string, kod: string | undefined): StanDnia {
  if (!kod) return { data, otwarte: false, powod: "zaDaleko", godziny: [] };
  if (kod.startsWith("-")) return { data, otwarte: false, powod: kod.slice(1) as Powod, godziny: [] };
  const [i, bity] = kod.split(":");
  const start = Number(i) || 0;
  const godziny = [...bity].map((b, j) => ({ g: GODZINY_WIZYT[start + j] ?? "", wolne: b === "1" })).filter((g) => g.g);
  return { data, otwarte: true, powod: godziny.some((g) => g.wolne) ? undefined : "pelny", godziny };
}

/** Kalendarz salonu od daty "od" do "granica" (włącznie). */
export function kalendarzSalonu(k: KontekstSalonu, od: string): KalendarzSalonu {
  const dni: string[] = [];
  for (let d = od; d <= k.granica; d = dodajDni(d, 1)) dni.push(kodDnia(stanDnia(d, k)));
  return { od, dni };
}

/** Różnica w dniach między datami "YYYY-MM-DD" (b - a). */
export function roznicaDni(a: string, b: string): number {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);
}

/** Stan dnia z zwartego kalendarza. */
export function zKalendarza(k: KalendarzSalonu, data: string): StanDnia {
  const i = roznicaDni(k.od, data);
  if (i < 0) return { data, otwarte: false, powod: "minal", godziny: [] };
  return dzienZKodu(data, k.dni[i]);
}
