import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Łączenie klas jak w shadcn: cn("btn", warunek && "s", className). Późniejsza klasa Tailwind wygrywa. */
export function cn(...klasy: ClassValue[]): string {
  return twMerge(clsx(klasy));
}

/** Bez polskich znaków i małymi literami, do wyszukiwania: "Różowe Złoto" -> "rozowe zloto". */
export function bezOgonkow(s: string): string {
  return s
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/** Nazwa -> fragment adresu albo nazwy pliku: "Różowe złoto" -> "rozowe-zloto" (jak galSlug w rozpisce). */
export function slug(s: string): string {
  return bezOgonkow(String(s || ""))
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export const czekaj = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
