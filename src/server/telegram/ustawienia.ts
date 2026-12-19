import "server-only";
import { z } from "zod";
import { baza, dopiszHistorie } from "@/server/baza";
import type { Ustawienia } from "@/server/typy";
import { listaDni } from "./teksty";
import { godz, slowa } from "./wspolne";

/*
 * Ustawienia raportów (ustawienia.telegram) zmieniane z bota albo z /api/telegram/ustawienia.
 * Zawsze z wpisem w historii (cofanie w panelu i w bocie). Panel ma też własny PATCH /api/panel/ustawienia.
 */
export const UstawieniaWe = z
  .object({
    raporty: z.boolean(),
    dni: z.array(z.number().int().min(1).max(7)).max(7),
    godziny: z
      .array(z.string().trim().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, "Godzina w formacie GG:MM, np. 08:00"))
      .min(1, "Zostaw przynajmniej jedną godzinę.")
      .max(6, "Najwyżej 6 godzin."),
    statystyki: z.boolean(),
    mile: z.boolean(),
    jezyk: z.enum(["pl", "en", "it"]),
    powiadomienia: z.boolean(),
  })
  .partial();
export type UstawieniaWe = z.infer<typeof UstawieniaWe>;
type Tg = Ustawienia["telegram"];

const padG = (g: string) => g.replace(/^(\d):/, "0$1:");
function normalizuj(t: Tg) {
  t.dni = [...new Set(t.dni)].sort((a, b) => a - b);
  t.godziny = [...new Set(t.godziny.map(padG))].sort();
}

const JEZYK_PL = { pl: "polski", en: "angielski", it: "włoski" } as const;
const tn = (b: boolean | undefined) => (b ? "tak" : "nie");

export function opisZmianyUstawien(a: Tg, b: Tg): string {
  const s = slowa("pl");
  const o: string[] = [];
  if (a.raporty !== b.raporty) o.push(`Raporty na Telegramie: ${b.raporty ? "włączone" : "wyłączone"}`);
  if (a.dni.join() !== b.dni.join()) o.push(`Dni raportów: ${listaDni(b.dni, s)}`);
  if (a.godziny.join() !== b.godziny.join()) o.push(`Godziny raportów: ${b.godziny.map(godz).join(", ")}`);
  if (a.statystyki !== b.statystyki) o.push(`Statystyki w raporcie: ${tn(b.statystyki)}`);
  if (a.mile !== b.mile) o.push(`Miłe zdanie w raporcie: ${tn(b.mile)}`);
  if (!!a.powiadomienia !== !!b.powiadomienia) o.push(`Powiadomienia na Telegramie: ${tn(b.powiadomienia)}`);
  if (a.jezyk !== b.jezyk) o.push(`Język raportu: ${JEZYK_PL[b.jezyk]}`);
  return o.join("; ");
}

export class BladUstawien extends Error {}

/**
 * Zmienia ustawienia raportów. fn może rzucić BladUstawien (nic się nie zapisuje).
 * Zwraca null, gdy nic się nie zmieniło.
 */
export async function zmienUstawieniaTg(kto: { id: string; nazwa: string }, fn: (t: Tg) => void): Promise<{ przed: Ustawienia; po: Ustawienia; opis: string; wpisId: string } | null> {
  const w = await baza.zmien("ustawienia", (u) => {
    const przed = structuredClone(u);
    fn(u.telegram);
    normalizuj(u.telegram);
    if (!u.telegram.godziny.length) throw new BladUstawien("godziny");
    return { przed, po: structuredClone(u) };
  });
  const opis = opisZmianyUstawien(w.przed.telegram, w.po.telegram);
  if (!opis) return null;
  const wpis = await dopiszHistorie({ kto, kolekcja: "ustawienia", rekordId: "ustawienia", akcja: "zmien", opis, przed: w.przed, po: w.po });
  return { ...w, opis, wpisId: wpis.id };
}
