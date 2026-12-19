import { obsluz, ok } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { baza } from "@/server/baza";
import { KOLEKCJE, type Kolekcja } from "@/lib/typy-wspolne";

/* GET /api/dane -> {kolekcje: {oprawki: 16, ...}} : ile rekordów w każdej kolekcji (panel, ustawienia: widzi). */
export const GET = obsluz(async () => {
  await requirePracownik("ustawienia", "widzi");
  const kolekcje = {} as Record<Kolekcja, number>;
  for (const k of KOLEKCJE) {
    const d = await baza.czytaj(k);
    kolekcje[k] = Array.isArray(d) ? d.length : k === "magazyn" ? (d as { pozycje: unknown[] }).pozycje.length : 1;
  }
  return ok({ kolekcje });
});
