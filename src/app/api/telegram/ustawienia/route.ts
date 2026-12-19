import { BladApi, cialo, obsluz, ok, tenSamOrigin } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { baza } from "@/server/baza";
import { czytajStan } from "@/server/telegram/stan";
import { nastepny } from "@/server/telegram/teksty";
import { BladUstawien, UstawieniaWe, zmienUstawieniaTg } from "@/server/telegram/ustawienia";
import { slowa } from "@/server/telegram/wspolne";

/*
 * GET  /api/telegram/ustawienia (Ustawienia: widzi)    -> {ustawienia, nastepny, nastepny_opis}
 * POST /api/telegram/ustawienia (Ustawienia: edytuje)  {raporty?, dni?, godziny?, statystyki?, mile?, jezyk?, powiadomienia?}
 *   -> {ustawienia, nastepny, nastepny_opis, wpis: {id, opis} | null}
 * Te same pola zapisuje też panel (PATCH /api/panel/ustawienia); obie drogi piszą do ustawienia.telegram z historią.
 */
async function stan() {
  const [u, st] = await Promise.all([baza.czytaj("ustawienia"), czytajStan()]);
  const n = nastepny(u.telegram, !!st.czat, st.raporty, slowa("pl"));
  return { ustawienia: structuredClone(u.telegram), nastepny: n?.kiedy ?? null, nastepny_opis: n?.opis ?? null };
}

export const GET = obsluz(async () => {
  await requirePracownik("ustawienia", "widzi");
  return ok(await stan());
});

export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  const ja = await requirePracownik("ustawienia", "edytuje");
  const d = await cialo(req, UstawieniaWe);
  try {
    const w = await zmienUstawieniaTg({ id: ja.id, nazwa: `${ja.imie} ${ja.nazwisko}`.trim() }, (t) => {
      for (const [k, v] of Object.entries(d)) if (v !== undefined) (t as Record<string, unknown>)[k] = v;
      /* sprawdzamy wynik po scaleniu: {raporty: true} przy pustych dniach też jest błędem (nic się nie zapisuje) */
      if (t.raporty && !t.dni.length) throw new BladApi(400, "Wybierz przynajmniej jeden dzień albo wyłącz raporty.");
    });
    return ok({ ...(await stan()), wpis: w ? { id: w.wpisId, opis: w.opis } : null });
  } catch (e) {
    if (e instanceof BladUstawien) throw new BladApi(400, "Zostaw przynajmniej jedną godzinę raportu.");
    throw e;
  }
});
