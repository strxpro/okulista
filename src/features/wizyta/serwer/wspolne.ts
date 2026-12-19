import "server-only";
import { z } from "zod";
import { emailPoprawny, telefonLadny, telefonPoprawny } from "../formaty";

/*
 * Wspólne pola formularzy wizyty, kontaktu i rezerwacji (zod, polskie komunikaty) oraz klucze idempotencji.
 */
export const PoleImie = z
  .string({ error: "Napisz, jak mamy się do Ciebie zwracać." })
  .trim()
  .min(2, "Napisz, jak mamy się do Ciebie zwracać.")
  .max(120, "Imię może mieć najwyżej 120 znaków.");

export const PoleTelefon = z
  .string({ error: "Podaj numer telefonu." })
  .trim()
  .min(1, "Podaj numer telefonu.")
  .refine(telefonPoprawny, "Sprawdź numer telefonu, coś w nim nie pasuje.")
  .transform(telefonLadny);

/** pusty tekst = brak pola */
export const PoleEmail = z.preprocess(
  (v) => (typeof v === "string" && !v.trim() ? undefined : typeof v === "string" ? v.trim() : v),
  z
    .string()
    .max(200)
    .refine(emailPoprawny, "Sprawdź adres e-mail, coś w nim nie pasuje.")
    .optional(),
);

export const PoleJezyk = z.enum(["pl", "en", "it"]).default("pl");

/** Klucz idempotencji z przeglądarki (crypto.randomUUID) */
export const PoleKlucz = z
  .string()
  .regex(/^[A-Za-z0-9-]{8,80}$/)
  .optional()
  .catch(undefined);

/* ---------- idempotencja: ten sam klucz w ciągu 15 minut zwraca tę samą odpowiedź ---------- */
type Wpis = { t: number; wynik: Promise<unknown> };
const g = globalThis as typeof globalThis & { __dobnerKlucze?: Map<string, Wpis> };
const klucze: Map<string, Wpis> = (g.__dobnerKlucze ??= new Map());
const OKNO = 15 * 60_000;

/**
 * Wykonaj fn raz dla danego klucza (powtórzone wysłanie formularza, podwójny klik, ponowienie po zerwaniu sieci).
 * Nieudane wykonanie zwalnia klucz, żeby można było spróbować ponownie.
 */
export async function raz<T>(obszar: string, klucz: string | undefined, fn: () => Promise<T>): Promise<T> {
  if (!klucz) return fn();
  const teraz = Date.now();
  for (const [k, v] of klucze) if (teraz - v.t > OKNO) klucze.delete(k);
  const k = `${obszar}:${klucz}`;
  const byl = klucze.get(k);
  if (byl) return byl.wynik as Promise<T>;
  const wynik = fn();
  klucze.set(k, { t: teraz, wynik });
  try {
    return await wynik;
  } catch (e) {
    klucze.delete(k);
    throw e;
  }
}
