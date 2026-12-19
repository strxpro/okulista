/*
 * Start serwera (raz na proces). Tylko runtime Node: tu startuje bot Telegram (funkcja telegram).
 * uruchomTelegram() wraca od razu (start w tle), więc serwer nie czeka na Telegrama przed pierwszym zapytaniem.
 * Przy `next build` nic nie startuje. Podwójny start w dev (HMR) jest bezpieczny: stan pętli i harmonogramu jest na
 * globalThis.__dobnerTelegram, a nowy start przerywa stary. Zapasowo trasy /api/telegram/stan i /api/zdarzenia wołają
 * upewnijSieZeDziala(), gdyby serwer wstał, zanim kod bota istniał.
 * Właściciel pliku: funkcja telegram (architekt założył szkielet).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { uruchomTelegram } = await import("@/features/telegram/serwer");
  await uruchomTelegram();
}
