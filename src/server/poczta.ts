import "server-only";

/*
 * Wysyłka e-maili przez Resend (zwykły fetch, bez biblioteki). Działa tylko wtedy, gdy są RESEND_API_KEY i MAIL_OD
 * (np. "Optyka Dobner <kontakt@domena-salonu.pl>"). Bez nich pocztaGotowa() zwraca false i nic nie wychodzi:
 * przypomnienia czekają w bazie na dzień, w którym poczta zostanie podłączona.
 * Klucz i adresy odbiorców nigdy nie trafiają do logów.
 */
export type List = {
  do: string;
  temat: string;
  tekst: string;
  html: string;
  /** stały klucz listu: Resend nie wyśle drugi raz listu z tym samym kluczem (24 godziny) */
  klucz: string;
  /** adres wypisania jednym kliknięciem (nagłówek dla programu pocztowego, RFC 8058); link dla człowieka jest w treści */
  wypis?: string;
};

/**
 * wyslany   = dostawca przyjął list,
 * pozniej   = dostawca na pewno go nie przyjął i można spróbować jutro (limit, zły klucz, nieustawiona domena),
 * odrzucony = list jest nie do wysłania (np. zły adres),
 * niepewny  = brak odpowiedzi albo błąd po stronie dostawcy: nie wiadomo, czy wyszedł, więc nie ponawiamy.
 */
export type WynikListu = "wyslany" | "pozniej" | "odrzucony" | "niepewny";

const ADRES_API = "https://api.resend.com/emails";
const LIMIT_CZASU_MS = 10_000;

const ustawienia = () => {
  const klucz = process.env.RESEND_API_KEY?.trim();
  const od = process.env.MAIL_OD?.trim();
  return klucz && od ? { klucz, od } : null;
};

export const pocztaGotowa = () => ustawienia() !== null;

export async function wyslijList(l: List): Promise<WynikListu> {
  const u = ustawienia();
  if (!u) return "pozniej";
  let odp: Response;
  try {
    odp = await fetch(ADRES_API, {
      method: "POST",
      headers: { Authorization: `Bearer ${u.klucz}`, "Content-Type": "application/json", "Idempotency-Key": l.klucz },
      body: JSON.stringify({
        from: u.od,
        to: [l.do],
        subject: l.temat,
        text: l.tekst,
        html: l.html,
        ...(l.wypis
          ? { headers: { "List-Unsubscribe": `<${l.wypis}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }
          : {}),
      }),
      signal: AbortSignal.timeout(LIMIT_CZASU_MS),
    });
  } catch {
    return "niepewny";
  }
  await odp.body?.cancel().catch(() => {});
  if (odp.ok) return "wyslany";
  console.error(`[poczta] dostawca odpowiedział ${odp.status}`);
  if ([401, 403, 429].includes(odp.status)) return "pozniej";
  return odp.status >= 500 || odp.status === 409 ? "niepewny" : "odrzucony";
}