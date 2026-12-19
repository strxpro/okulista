import { pobierzSalony, pobierzUstawieniaPubliczne, pobierzWolne } from "@/server/publiczne";
import { PowlokaKlient } from "./klient";
import "./powloka.css";

/*
 * Powłoka strony (funkcja powloka), montowana w app/[lang]/layout.tsx po treści:
 * górne menu ze szklanymi zakładkami i przełącznikiem języka, dolny pasek "Skontaktuj się" z lupą (szukaj albo zapytaj),
 * progresywne rozmycie krawędzi ekranu, szklany pasek przewijania, kursor z płynnego szkła (rejestr.kursor.duch),
 * odsłony tekstu, płynna zmiana sekcji i statystyki odsłon bez ciasteczek.
 * Ściany z tynku: <Sciany /> (przed treścią), stopka: <Stopka />, strony prawne: <StronaPrawna />, 404: <NieZnaleziono />.
 */
export async function Powloka() {
  const [salony, wolne, ust] = await Promise.all([pobierzSalony(), pobierzWolne(), pobierzUstawieniaPubliczne()]);
  return (
    <PowlokaKlient
      dane={{
        salony: [...salony].sort((a, b) => a.kolejnosc - b.kolejnosc),
        wolne,
        ustawienia: { sobotaSkoczow: ust.sobotaSkoczow },
        czatWlaczony: ust.czatWlaczony,
      }}
    />
  );
}
