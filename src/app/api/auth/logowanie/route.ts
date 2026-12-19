import { z } from "zod";
import { cialo, limit, obsluz, ok, tenSamOrigin, BladApi } from "@/server/api";
import { CIASTKO, OPCJE_CIASTKA, jawny, sprawdzHaslo, zrobCiastko } from "@/server/auth";
import { baza } from "@/server/baza";
import { znacznik } from "@/lib/czas";

/* POST /api/auth/logowanie {email, haslo} -> {pracownik} + ciasteczko sesji. 401 {blad} przy złych danych. */
const Dane = z.object({
  email: z.string().trim().toLowerCase().min(3, "Wpisz e-mail").max(200),
  haslo: z.string().min(1, "Wpisz hasło").max(200),
});

export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  limit(req, "logowanie", 8, 10 * 60_000);
  const { email, haslo } = await cialo(req, Dane);
  const lista = await baza.czytaj("pracownicy");
  const p = lista.find((x) => x.email.toLowerCase() === email);
  const dobre = await sprawdzHaslo(haslo, p?.haslo ?? null);
  if (!p || !dobre || p.stan !== "aktywny") throw new BladApi(401, "Nieprawidłowy e-mail albo hasło.");
  const zalogowany = await baza.zmien("pracownicy", (prac) => {
    const x = prac.find((q) => q.id === p.id);
    if (x) x.ostatnieLogowanie = znacznik();
    return x ?? p;
  });
  const { wartosc, maxAge } = zrobCiastko(zalogowany);
  const odp = ok({ pracownik: jawny(zalogowany) });
  odp.cookies.set(CIASTKO, wartosc, { ...OPCJE_CIASTKA, maxAge });
  return odp;
});
