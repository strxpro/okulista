/* Sekcje strony głównej w menu, stopce i lupie (kolejność z rozpiski). Zwykły moduł: czytają go serwer i przeglądarka. */
export const SEKCJE_MENU = ["nowosci", "litery", "oprawki", "wizyta", "soczewki", "salony", "kontakt"] as const;
export type IdSekcjiMenu = (typeof SEKCJE_MENU)[number];