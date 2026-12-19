/*
 * Większy tekst (przełącznik aA w prawym górnym rogu). Stałe bez DOM: layout strony (serwer) bierze stąd skrypt dla <head>.
 * Wybór leży w localStorage (ustawienie funkcjonalne, nic nie śledzi) i wraca przed pierwszym malowaniem jako
 * html[data-tekst="duzy"], więc nic nie miga i nic się nie przesuwa po wczytaniu.
 * Skala w globals.css: --tekst (1 albo 1,18), rozmiary tekstu do czytania liczą się jako calc(Npx * var(--tekst)).
 */
export const KLUCZ_TEKSTU = "dobner:tekst";

/** Do <head> layoutu strony (dangerouslySetInnerHTML), razem z suppressHydrationWarning na <html>. */
export const SKRYPT_TEKSTU = `(function(){try{if(localStorage.getItem("${KLUCZ_TEKSTU}")==="duzy")document.documentElement.setAttribute("data-tekst","duzy")}catch(e){}})()`;
