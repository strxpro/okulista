import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { connection } from "next/server";
import { baza } from "./baza";
import { ManifestGalerii, type DzienWolny, type Oprawka, type PozycjaMagazynu, type Salon, type Ustawienia } from "./typy";

/*
 * Odczyty dla publicznej strony (Server Components). Każdy helper woła connection(), więc strona, która go używa,
 * renderuje się przy każdym wejściu i zawsze pokazuje świeży stan z magazynu (panel i Telegram zmieniają dane na żywo).
 * Zwracają tylko to, co wolno pokazać klientom (bez danych osobowych, bez dostawców i progów automatu).
 */
export async function pobierzOprawki(): Promise<Oprawka[]> {
  await connection();
  return (await baza.czytaj("oprawki")).filter((o) => o.aktywna);
}

export async function pobierzOprawke(id: string): Promise<Oprawka | null> {
  await connection();
  return (await baza.czytaj("oprawki")).find((o) => o.id === id && o.aktywna) ?? null;
}

export async function pobierzSalony(): Promise<Salon[]> {
  await connection();
  return [...(await baza.czytaj("salony"))].sort((a, b) => a.kolejnosc - b.kolejnosc);
}

export async function pobierzWolne(): Promise<DzienWolny[]> {
  await connection();
  return [...(await baza.czytaj("wolne"))];
}

export type UstawieniaPubliczne = Pick<Ustawienia, "sobotaSkoczow" | "dniRezerwacji" | "miesiaceWizyt" | "czatWlaczony">;
export async function pobierzUstawieniaPubliczne(): Promise<UstawieniaPubliczne> {
  await connection();
  const u = await baza.czytaj("ustawienia");
  return { sobotaSkoczow: u.sobotaSkoczow, dniRezerwacji: u.dniRezerwacji, miesiaceWizyt: u.miesiaceWizyt, czatWlaczony: u.czatWlaczony };
}

export type ProduktPubliczny = Omit<PozycjaMagazynu, "dostawca" | "naStronie">;
/** Soczewki, płyny i akcesoria pokazywane na stronie (ze stanem w salonach). */
export async function pobierzProduktyNaStronie(): Promise<ProduktPubliczny[]> {
  await connection();
  const m = await baza.czytaj("magazyn");
  return m.pozycje
    .filter((p) => p.naStronie)
    .map((p) => ({ id: p.id, rodzaj: p.rodzaj, nazwa: p.nazwa, opis: p.opis, producent: p.producent, opakowanie: p.opakowanie, okres: p.okres, cena: p.cena, stan: p.stan }));
}

/** Manifest zdjęć z Blendera (public/galeria/galeria.json). Brak pliku = pusty manifest (zostają zdjęcia kafli). */
export async function pobierzManifestGalerii(): Promise<ManifestGalerii> {
  try {
    const surowy = JSON.parse(await readFile(path.join(process.cwd(), "public", "galeria", "galeria.json"), "utf8"));
    return ManifestGalerii.parse(surowy);
  } catch {
    return { katy: ["hero", "przod", "bok", "detal"], oprawki: {} };
  }
}
