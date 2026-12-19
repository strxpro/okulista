import { obsluz, ok, tenSamOrigin } from "@/server/api";
import { requirePracownik } from "@/server/auth";
import { dopiszHistorie } from "@/server/baza";
import { rozlaczBota } from "@/server/telegram/panel";

/*
 * POST /api/telegram/rozlacz (Ustawienia: edytuje) -> stan jak GET /api/telegram/stan (polaczony: false, nowy kod).
 * Odłączony czat dostaje jedno neutralne zdanie i znika mu klawiatura bota; potem bot do niego nie pisze.
 */
export const POST = obsluz(async (req) => {
  tenSamOrigin(req);
  const ja = await requirePracownik("ustawienia", "edytuje");
  const stan = await rozlaczBota();
  await dopiszHistorie({ kto: { id: ja.id, nazwa: `${ja.imie} ${ja.nazwisko}`.trim() }, kolekcja: "telegram", akcja: "zmien", opis: "Telegram rozłączony" });
  return ok(stan);
});
