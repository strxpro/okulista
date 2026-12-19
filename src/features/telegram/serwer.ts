import "server-only";

/*
 * Funkcja telegram, część serwerowa (bot, raporty, statystyki). Kod leży w src/server/telegram/*.
 * uruchomTelegram() woła src/instrumentation.ts raz przy starcie serwera (tylko runtime Node).
 * Zasady bezpieczeństwa i kształty API: ARCH.md, rozdział "Telegram".
 */
export { uruchomTelegram, zatrzymajTelegram } from "@/server/telegram/petla";
export { powiadom } from "@/server/telegram/harmonogram";
/** Dla trasy codziennego crona: wysyła zaległy raport, jeśli jest pora (najwyżej raz, można wołać dowolnie często). */
export { sprawdzRaporty, type WynikHarmonogramu } from "@/server/telegram/harmonogram";
export { statystyki, type Statystyki, type Zakres } from "@/server/telegram/statystyki";
