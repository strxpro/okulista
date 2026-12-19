"use client";

import type { SalonId } from "@/lib/typy-wspolne";
import type { Ustawienia, Wizyta, ZamowienieHurt, Zapytanie } from "@/server/typy";
import { czekaj, mniej, rozwin, zwin } from "./ruch";
import type { Sterownik } from "./sterownik";
import type { Automat, RezerwacjaPanelu, StanPanelu } from "./typy";
import { NAZWA_SALONU, dzienTxt, odm } from "./wspolne";

/*
 * Akcje panelu wspólne dla przycisków i asystenta AI. Każda woła API panelu, przyjmuje nowy stan i pokazuje tost
 * z "Cofnij" (wpis historii). Zwraca odpowiedź albo null (błąd już pokazany w toście).
 */
type Rodzaj = "oprawka" | "pozycja";

export const sprzedaj = (s: Sterownik, rodzaj: Rodzaj, id: string, salon: SalonId) =>
  s.wyslij<{ automat?: boolean }>("/api/panel/magazyn", { metoda: "PATCH", dane: { akcja: "sprzedaj", rodzaj, id, salon }, kolekcja: rodzaj === "oprawka" ? "oprawki" : "magazyn" });

export const domow = (s: Sterownik, rodzaj: Rodzaj, id: string, salon: SalonId, ilosc: number) =>
  s.wyslij("/api/panel/magazyn", { metoda: "PATCH", dane: { akcja: "domow", rodzaj, id, salon, ilosc }, kolekcja: "zamowienia_hurt" });

export const korekta = (s: Sterownik, rodzaj: Rodzaj, id: string, salon: SalonId, zmiana: number) =>
  s.wyslij("/api/panel/magazyn", { metoda: "PATCH", dane: { akcja: "stan", rodzaj, id, salon, zmiana }, kolekcja: rodzaj === "oprawka" ? "oprawki" : "magazyn" });

/** reguły automatu: od razu w panelu, potem zapis (przy błędzie stan wraca z serwera) */
export async function automat(s: Sterownik, z: Partial<Automat>) {
  const st = s.get().stan;
  if (st.automat) s.m.ustaw({ stan: { ...st, automat: { ...st.automat, ...z } } });
  const r = await s.wyslij("/api/panel/magazyn", { metoda: "PATCH", dane: { akcja: "automat", ...z }, kolekcja: "magazyn" });
  if (!r) await s.odswiez();
  return r;
}

type ZmianaUst = Partial<Omit<Ustawienia, "telegram">> & { telegram?: Partial<Ustawienia["telegram"]> };
/** ustawienia salonu i raportów: od razu w panelu, zapis po chwili (kilka szybkich kliknięć = jeden zapis) */
let ustT = 0;
let ustZbior: ZmianaUst = {};
let ustCzeka: ((v: StanPanelu | null) => void)[] = [];
export function ustawienia(s: Sterownik, z: ZmianaUst, o: { tost?: string | false } = {}): Promise<StanPanelu | null> {
  const st = s.get().stan;
  s.m.ustaw({ stan: { ...st, ustawienia: { ...st.ustawienia, ...z, telegram: { ...st.ustawienia.telegram, ...z.telegram } } } });
  ustZbior = { ...ustZbior, ...z, telegram: z.telegram || ustZbior.telegram ? { ...ustZbior.telegram, ...z.telegram } : undefined };
  if (!ustZbior.telegram) delete ustZbior.telegram;
  clearTimeout(ustT);
  return new Promise((ok) => {
    ustCzeka.push(ok);
    ustT = window.setTimeout(async () => {
      const dane = ustZbior,
        czeka = ustCzeka;
      ustZbior = {};
      ustCzeka = [];
      const r = await s.wyslij("/api/panel/ustawienia", { metoda: "PATCH", dane, kolekcja: "ustawienia", tost: o.tost });
      if (!r) await s.odswiez();
      czeka.forEach((f) => f(r?.stan ?? null));
    }, 380);
  });
}

/* ---------- wizyty ---------- */
export async function przesun(s: Sterownik, w: Wizyta, data: string, godzina: string, o: { tost?: boolean } = {}) {
  const r = await s.wyslij(`/api/panel/wizyty/${w.id}`, {
    metoda: "PATCH",
    dane: { data, godzina },
    kolekcja: "wizyty",
    tost: o.tost === false ? false : `${w.imie}: ${dzienTxt(data, s.dzis()).toLowerCase()}, ${godzina}`,
  });
  if (r) s.ustawUi({ przesun: null, przD: null });
  return r;
}
export async function odwolaj(s: Sterownik, w: Wizyta, el?: HTMLElement | null) {
  const [r] = await Promise.all([
    s.wyslij(`/api/panel/wizyty/${w.id}`, { metoda: "PATCH", dane: { status: "odwolana" }, kolekcja: "wizyty", tost: `Odwołana: ${w.imie}, ${w.godzina}` }),
    el ? zwin(el) : Promise.resolve(),
  ]);
  if (!r) rozwin(el ?? null);
  else s.ustawUi({ przesun: null });
  return r;
}
export const statusWizyty = (s: Sterownik, w: Wizyta, status: Wizyta["status"], notatka?: string) =>
  s.wyslij(`/api/panel/wizyty/${w.id}`, { metoda: "PATCH", dane: notatka === undefined ? { status } : { status, notatka }, kolekcja: "wizyty" });

/* ---------- zamówienia ---------- */
async function zielonyIZwin(el: HTMLElement | null | undefined, zwijaj: boolean) {
  if (!el || mniej()) return;
  const b = el.querySelector<HTMLButtonElement>("[data-zatwierdz]");
  if (b) {
    b.disabled = true;
    b.classList.add("zrobione");
    b.textContent = "Zatwierdzone";
  }
  await czekaj(420);
  if (zwijaj) await zwin(el);
}
export async function zatwierdzHurt(s: Sterownik, h: ZamowienieHurt, el?: HTMLElement | null, zwijaj = false) {
  const [r] = await Promise.all([
    s.wyslij(`/api/panel/hurt/${h.id}`, { metoda: "PATCH", dane: { status: "zatwierdzone" }, kolekcja: "zamowienia_hurt", tost: `Wysłane do dostawcy: ${h.pozycje.map((p) => `${p.ilosc} × ${p.nazwa}`).join(", ")}` }),
    zielonyIZwin(el, zwijaj),
  ]);
  if (!r) rozwin(el ?? null);
  return r;
}
export async function zatwierdzWszystkie(s: Sterownik, wiersze: HTMLElement[] = []) {
  const n = (s.get().stan.hurt ?? []).filter((h) => h.status === "czeka").length;
  if (!n) return null;
  const [r] = await Promise.all([
    s.wyslij("/api/panel/hurt", { dane: { akcja: "zatwierdz-wszystkie" }, kolekcja: "zamowienia_hurt", tost: `Zatwierdzone: ${n} ${odm(n, "zamówienie", "zamówienia", "zamówień")}` }),
    mniej() ? Promise.resolve() : Promise.all(wiersze.map((w, i) => czekaj(i * 70).then(() => zwin(w)))),
  ]);
  if (!r) wiersze.forEach((w) => rozwin(w));
  return r;
}
export const hurtZmien = (s: Sterownik, h: ZamowienieHurt, z: { status?: ZamowienieHurt["status"]; ilosc?: number }, tost?: string) =>
  s.wyslij(`/api/panel/hurt/${h.id}`, { metoda: "PATCH", dane: z, kolekcja: "zamowienia_hurt", tost });

export const rezStatus = (s: Sterownik, r: RezerwacjaPanelu, status: RezerwacjaPanelu["status"]) =>
  s.wyslij(`/api/panel/zamowienia/${r.id}`, { metoda: "PATCH", dane: { status }, kolekcja: "zamowienia" });
export const zapStatus = (s: Sterownik, z: Zapytanie, status: Zapytanie["status"], odpowiedz?: string) =>
  s.wyslij(`/api/panel/zapytania/${z.id}`, { metoda: "PATCH", dane: odpowiedz === undefined ? { status } : { status, odpowiedz }, kolekcja: "zapytania" });

export const salonTxt = (x: SalonId) => NAZWA_SALONU[x];
