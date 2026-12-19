/*
 * Pytanie o inne soczewki ("sprawdzimy, czy możemy je zamówić"): zasady wspólne dla formularza i serwera (czysty plik, bez Node).
 */
/** moce do wyboru w pytaniu: szerzej niż w katalogu, bo pytamy o soczewki spoza niego */
export const MOCE_PYTANIA: readonly number[] = Array.from({ length: 141 }, (_, i) => -20 + i * 0.25);

/** Czy w zwykłym tekście ktoś wpisał moc ze znakiem, np. "-2,25" albo "+1.5". To dane o zdrowiu, więc wymaga tej samej zgody. */
const MOC = /[+\-−–]\s?\d{1,2}[.,]\d{1,2}(?!\d)/;
export const maMoc = (tekst: string) => MOC.test(tekst);
/** Treść pytania bez mocy: dla pracownika bez prawa do danych o wzroku. */
export const ukryjMoce = (tekst: string) => tekst.replace(new RegExp(MOC, "g"), "[moc ukryta]");
