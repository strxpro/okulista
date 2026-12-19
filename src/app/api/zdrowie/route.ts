import { obsluz, ok } from "@/server/api";
import { RODZAJ_BAZY, baza } from "@/server/baza";
import { maKluczGroq } from "@/server/telegram/groq";
import { obrobkaDziala } from "@/server/telegram/obrobka";
import { magazynZdjec, rodzajZdjec } from "@/server/zdjecia";

/*
 * GET /api/zdrowie -> {ok, dane, baza, bazaDziala, groq, telegram, sesja, zdjecia, magazynZdjec, magazynZdjecDziala,
 * koszykZdjec}. Tylko czy klucze są ustawione (po obcięciu spacji, ta sama funkcja co bot), nigdy ich wartości.
 * bazaDziala czyta kolekcję bez danych zastępczych, więc pokazuje też uśpioną bazę albo zły klucz.
 * zdjecia = sharp ładuje się w tej funkcji (obróbka zdjęć z Telegrama). magazynZdjec = "pliki" | "supabase";
 * dla Supabase jeden odczyt GET /bucket/oprawki (nic nie zakłada, 3 s limitu, wynik pamiętany: 5 min, błąd 1 min).
 */
type Sprawdzenie = "ok" | "brakKoszyka" | "blad";
const g = globalThis as typeof globalThis & { __dobnerZdrowieZdjec?: { wynik: Sprawdzenie; kiedy: number; trwa?: Promise<Sprawdzenie> } };

async function magazynOdpowiada(): Promise<Sprawdzenie> {
  if (rodzajZdjec() === "pliki") return "ok";
  const pam = g.__dobnerZdrowieZdjec;
  if (pam && Date.now() - pam.kiedy < (pam.wynik === "blad" ? 60_000 : 300_000)) return pam.wynik;
  if (pam?.trwa) return pam.trwa;
  const trwa = magazynZdjec()
    .sprawdz(3000)
    .catch((): Sprawdzenie => "blad");
  g.__dobnerZdrowieZdjec = { wynik: pam?.wynik ?? "blad", kiedy: pam?.kiedy ?? 0, trwa };
  const wynik = await trwa;
  g.__dobnerZdrowieZdjec = { wynik, kiedy: Date.now() };
  return wynik;
}

export const GET = obsluz(async () => {
  const [salony, bazaDziala, zdjecia, magazyn] = await Promise.all([
    baza.czytaj("salony"),
    baza.czytaj("wizyty").then(
      () => true,
      () => false,
    ),
    obrobkaDziala(),
    magazynOdpowiada(),
  ]);
  const supabase = rodzajZdjec() !== "pliki";
  return ok({
    ok: true,
    dane: salony.length > 0,
    baza: RODZAJ_BAZY,
    bazaDziala,
    groq: maKluczGroq(),
    telegram: !!process.env.TELEGRAM_BOT_TOKEN?.trim(),
    sesja: !!process.env.SESJA_SEKRET?.trim(),
    zdjecia,
    magazynZdjec: supabase ? "supabase" : "pliki",
    magazynZdjecDziala: magazyn !== "blad",
    /* koszyk powstaje przy pierwszym zdjęciu z Telegrama; false przed nim to nie błąd */
    koszykZdjec: supabase ? magazyn === "ok" : null,
  });
});
