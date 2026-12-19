import { BladApi, cialo, limit, obsluz, ok, tenSamOrigin } from "@/server/api";
import { baza } from "@/server/baza";
import { requirePracownik } from "@/server/auth";
import { t } from "@/i18n/slownik";
import { slowaCzatu } from "@/i18n/czat";
import { CialoCzatu, ZaDluga, historia, narzedzia, ostatniaZdrowie } from "@/features/czat/serwer/historia";
import { faktyPanelu, faktyStrony } from "@/features/czat/serwer/fakty";
import { PROMPTY } from "@/features/czat/serwer/prompty";
import { rozmawiaj } from "@/features/czat/serwer/groq";
import { LIMITY, wytnijLinieZdrowia, type OdpowiedzCzatu } from "@/features/czat/wspolne";

/*
 * POST /api/czat {tryb: "strona"|"panel", jezyk, kontekst?, wiadomosci: [{role, content, tool_calls?, tool_call_id?}], narzedzia?}
 *   -> {wiadomosc: {role: "assistant", content, tool_calls?}, model}
 * Narzędzia wykonuje przeglądarka i odsyła wyniki jako wiadomości "tool". Tryb panel tylko dla zalogowanego pracownika.
 * Dane o zdrowiu: ostatnia wiadomość z nimi nie idzie do Groq wcale (odpowiadamy sami), starsze są wycinane.
 * Limity: 20 pytań klienta na minutę, 60 zapytań w ogóle (z wynikami narzędzi), wiadomość do 800 znaków.
 */
export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  const d = await cialo(req, CialoCzatu);
  const s = t(slowaCzatu, d.jezyk);
  const bledy = { ...s.serwer, dlugie: s.serwer.dlugie(LIMITY.wiadomosc) };

  const ostatnia = d.wiadomosci[d.wiadomosci.length - 1];
  try {
    limit(req, "czat", 60, 60_000);
    if (ostatnia?.role === "user") limit(req, "czat-tura", 20, 60_000);
  } catch (e) {
    if (e instanceof BladApi && e.status === 429) throw new BladApi(429, bledy.limit);
    throw e;
  }

  const pracownik = d.tryb === "panel" ? await requirePracownik() : null;
  if (!pracownik && !(await baza.czytaj("ustawienia")).czatWlaczony) throw new BladApi(503, bledy.wylaczony);

  if (ostatniaZdrowie(d.wiadomosci)) {
    /* dane o zdrowiu: nic nie wychodzi poza ten serwer */
    const z = s.zdrowie;
    return ok<OdpowiedzCzatu>({
      wiadomosc: { role: "assistant", content: `${z.odpowiedz}\n>> ${z.chipA} | ${z.chipB}` },
      model: "lokalnie",
    });
  }

  let wiadomosci;
  try {
    wiadomosci = historia(d.wiadomosci);
  } catch (e) {
    if (e instanceof ZaDluga) throw new BladApi(413, bledy.dlugie);
    throw e;
  }
  if (!wiadomosci.length) throw new BladApi(400, "Nie widzę żadnej wiadomości.");

  const fakty = pracownik ? await faktyPanelu(pracownik) : await faktyStrony();
  const system = [
    `${PROMPTY[d.tryb]}\n\nJęzyk strony: ${d.jezyk}. Odpowiadaj w języku ostatniej wiadomości rozmówcy.\n\n${fakty}`,
  ];
  const kontekst = wytnijLinieZdrowia((d.kontekst ?? "").slice(0, LIMITY.kontekst)).trim();
  if (kontekst) system.push(`Dane ${pracownik ? "panelu" : "strony"} od przeglądarki (aktualne):\n${kontekst}`);

  const wynik = await rozmawiaj({
    tryb: d.tryb,
    system,
    wiadomosci,
    narzedzia: narzedzia(d.narzedzia),
    bledy,
    sygnal: req.signal,
  });
  return ok<OdpowiedzCzatu>(wynik);
});
