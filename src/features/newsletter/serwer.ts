import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { sciezka, type Jezyk } from "@/i18n/jezyki";
import { znacznik } from "@/lib/czas";
import { baza, noweId } from "@/server/baza";
import { pocztaGotowa } from "@/server/poczta";
import { oznacz, usunDlaEmaila } from "@/server/przypomnienia";
import type { Abonent, Przypomnienie } from "@/server/typy";
import type { Temat } from "./tematy";

/*
 * Newsletter po stronie serwera: zapis wyboru tematów, wypisanie i linki wypisania.
 * Link ma postać /wypisz?t=<rodzaj>.<id>.<podpis>: rodzaj "n" = wpis newslettera, "p" = przypomnienie o soczewkach.
 * Podpis to HMAC-SHA256 z SESJA_SEKRET (z osobnym przedrostkiem, więc nie pasuje do ciasteczka panelu ani odwrotnie).
 * W adresie nie ma e-maila, tylko id wpisu.
 */

/** wersja zdania zgody z formularza (src/i18n/newsletter.ts): zmień ją razem z treścią zgody */
const WERSJA_ZGODY = "2026-12-16";

export async function zapiszAbonenta(d: { email: string; tematy: Temat[]; jezyk: Jezyk }): Promise<void> {
  const email = d.email.trim().toLowerCase();
  const tematy = [...new Set(d.tematy)];
  const t = znacznik();
  const id = noweId("n");
  await baza.zmien("newsletter", (lista) => {
    const jest = lista.find((x) => x.email === email);
    if (jest) Object.assign(jest, { tematy, jezyk: d.jezyk, zgoda: { wersja: WERSJA_ZGODY, data: t }, zmieniono: t });
    else lista.push({ id, email, tematy, jezyk: d.jezyk, zgoda: { wersja: WERSJA_ZGODY, data: t }, utworzono: t, zmieniono: t });
  });
}

/* ---------- linki wypisania ---------- */
type Rodzaj = "n" | "p";

function podpis(rodzaj: Rodzaj, id: string): string {
  const s = process.env.SESJA_SEKRET;
  if (!s || s.length < 32) throw new Error("Brak SESJA_SEKRET (co najmniej 32 znaki).");
  return createHmac("sha256", s).update(`newsletter-wypis:v1:${rodzaj}:${id}`).digest("base64url");
}

export const tokenWypisu = (rodzaj: Rodzaj, id: string) => `${rodzaj}.${id}.${podpis(rodzaj, id)}`;
export const sciezkaWypisu = (rodzaj: Rodzaj, id: string, jezyk: Jezyk) => `${sciezka(jezyk, "/wypisz")}?t=${tokenWypisu(rodzaj, id)}`;

function odczytaj(token: string): { rodzaj: Rodzaj; id: string } | null {
  const [rodzaj, id, sig, ...reszta] = token.split(".");
  if ((rodzaj !== "n" && rodzaj !== "p") || !id || !sig || reszta.length) return null;
  const a = Buffer.from(sig),
    b = Buffer.from(podpis(rodzaj, id));
  return a.length === b.length && timingSafeEqual(a, b) ? { rodzaj, id } : null;
}

const emailWpisu = async (w: { rodzaj: Rodzaj; id: string }) =>
  (await baza.czytaj(w.rodzaj === "n" ? "newsletter" : "przypomnienia")).find((x) => x.id === w.id)?.email;

const zaslon = (e: string) => {
  const [a, b] = e.split("@");
  return `${a.slice(0, 1)}•••@${b}`;
};

/** Stan linku dla strony wypisania: zły podpis, nic do usunięcia albo adres z zasłoniętą nazwą. */
export async function sprawdzWypis(token: string): Promise<{ stan: "zly" | "pusty" } | { stan: "jest"; adres: string }> {
  const w = odczytaj(token);
  if (!w) return { stan: "zly" };
  const email = await emailWpisu(w);
  return email ? { stan: "jest", adres: zaslon(email) } : { stan: "pusty" };
}

/** Usuwa adres z newslettera i wszystkie jego przypomnienia o soczewkach. false = zły podpis linku. */
export async function wypisz(token: string): Promise<boolean> {
  const w = odczytaj(token);
  if (!w) return false;
  const email = await emailWpisu(w);
  if (!email) return true;
  /* najpierw przypomnienia: gdyby drugi zapis się nie udał, wpis newslettera zostaje i link dalej działa */
  if (w.rodzaj === "n") {
    await usunDlaEmaila(email);
    await usunZNewslettera(email);
  } else {
    await usunZNewslettera(email);
    await usunDlaEmaila(email);
  }
  return true;
}

const usunZNewslettera = (email: string) =>
  baza.zmien("newsletter", (lista) => {
    const zostaja = lista.filter((x) => x.email !== email);
    lista.splice(0, lista.length, ...zostaja);
  });

/* ---------- wysyłka przypomnień: zajęcie i oddanie ---------- */

/** Zajmuje przypomnienie do wysyłki (czeka -> wysylane). Drugi, równoległy przebieg dostanie false. */
export async function zajmij(id: string): Promise<boolean> {
  const t = znacznik();
  return baza.zmien("przypomnienia", (lista) => {
    const p = lista.find((x) => x.id === id);
    if (!p || p.stan !== "czeka") return false;
    p.stan = "wysylane";
    p.zmieniono = t;
    return true;
  });
}

/** Oddaje zajęte przypomnienie do kolejki: tylko wtedy, gdy list na pewno nie wyszedł. */
export async function oddaj(id: string): Promise<void> {
  const t = znacznik();
  await baza.zmien("przypomnienia", (lista) => {
    const p = lista.find((x) => x.id === id);
    if (p?.stan === "wysylane") {
      p.stan = "czeka";
      p.zmieniono = t;
    }
  });
}
export { oznacz };

/* ---------- panel ---------- */
export type AbonentPanelu = Pick<Abonent, "id" | "email" | "tematy" | "jezyk" | "utworzono"> & { zgoda: string; wypis?: string };
export type PrzypomnieniePanelu = Pick<Przypomnienie, "id" | "email" | "produkt" | "koniec" | "wyslijDnia" | "stan">;
export type NewsletterPanelu = { poczta: boolean; abonenci: AbonentPanelu[]; przypomnienia: PrzypomnieniePanelu[] };

/** linkWypisu: link do usunięcia adresu tylko dla osób, które mogą zmieniać karty klientów */
export async function newsletterPanelu(linkWypisu: boolean): Promise<NewsletterPanelu> {
  const [abonenci, przypomnienia] = await Promise.all([baza.czytaj("newsletter"), baza.czytaj("przypomnienia")]);
  return {
    poczta: pocztaGotowa(),
    abonenci: abonenci
      .map((a) => ({ id: a.id, email: a.email, tematy: a.tematy, jezyk: a.jezyk, utworzono: a.utworzono, zgoda: a.zgoda.data, ...(linkWypisu ? { wypis: sciezkaWypisu("n", a.id, a.jezyk) } : {}) }))
      .sort((a, b) => b.zgoda.localeCompare(a.zgoda)),
    przypomnienia: przypomnienia
      .map((p) => ({ id: p.id, email: p.email, produkt: p.produkt, koniec: p.koniec, wyslijDnia: p.wyslijDnia, stan: p.stan }))
      .sort((a, b) => a.wyslijDnia.localeCompare(b.wyslijDnia)),
  };
}