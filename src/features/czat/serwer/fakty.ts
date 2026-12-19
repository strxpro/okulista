import "server-only";
import { baza } from "@/server/baza";
import type { DzienWolny, Oprawka, Pracownik, Salon, Ustawienia } from "@/server/typy";
import { dodajDni, dzienTygodnia, dzisiaj, teraz } from "@/lib/czas";
import { godzinyWDniu, nastepneOtwarcie, najblizszaSobota, otwarteTeraz } from "@/lib/godziny";
import { NAZWY_OBSZAROW, NAZWY_USLUG, OBSZARY, OPIS_ROL, USLUGI_NA_STRONIE } from "@/lib/typy-wspolne";
import { zl } from "@/i18n/slownik";

/*
 * Fakty dla modelu liczone na serwerze z magazynu danych (świeże przy każdym pytaniu): data i godzina w Polsce,
 * salony z godzinami i stanem "otwarte teraz", najbliższe zamknięcia, usługi, katalog oprawek ze stanem w salonach,
 * soczewki i płyny. Bez danych osobowych. Przeglądarka dokłada tylko kontekst (co klient ogląda, co jest w zapytaniu).
 */
const DNI = ["pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
const g = (s: string) => s.replace(/^0(\d)/, "$1");

function dzienKrotko(data: string): string {
  const [, m, d] = data.split("-");
  return `${DNI[dzienTygodnia(data) - 1]} ${Number(d)}.${m}`;
}

function godzinySalonu(s: Salon): string {
  const grupy: { od: number; do: number; tekst: string }[] = [];
  s.godziny.forEach((p, i) => {
    const tekst = p ? `${g(p.od)}-${g(p.do)}` : "zamknięte";
    const ost = grupy[grupy.length - 1];
    if (ost && ost.tekst === tekst) ost.do = i;
    else grupy.push({ od: i, do: i, tekst });
  });
  return grupy.map((x) => `${x.od === x.do ? DNI[x.od] : `${DNI[x.od]}-${DNI[x.do]}`} ${x.tekst}`).join(", ");
}

function stanTeraz(s: Salon, wolne: readonly DzienWolny[], u: Pick<Ustawienia, "sobotaSkoczow">): string {
  const o = otwarteTeraz(s, wolne, u);
  if (o.otwarte && o.godziny) return `otwarte, do ${g(o.godziny.do)}`;
  const n = nastepneOtwarcie(s, wolne, u);
  return n ? `zamknięte, następne otwarcie ${n.data === dzisiaj() ? "dziś" : dzienKrotko(n.data)} ${g(n.od)}` : "zamknięte";
}

function zamkniecia(salony: readonly Salon[], wolne: readonly DzienWolny[], u: Pick<Ustawienia, "sobotaSkoczow">): string[] {
  const dzis = dzisiaj();
  const wynik: string[] = [];
  for (let i = 0; i < 21; i++) {
    const data = dodajDni(dzis, i);
    const zamkniete = salony.filter((s) => {
      const w = godzinyWDniu(s, data, wolne, u);
      return w.powod === "swieto" || w.powod === "zamkniete" || w.powod === "sobota";
    });
    if (!zamkniete.length) continue;
    const w = godzinyWDniu(zamkniete[0], data, wolne, u);
    const nazwa = w.wolny ? w.wolny.nazwa.pl : w.powod === "sobota" ? "sobota w Skoczowie zamknięta" : "zamknięte";
    const kto = zamkniete.length === salony.length ? "oba salony" : zamkniete.map((s) => s.miasto).join(", ");
    wynik.push(`${dzienKrotko(data)} (${nazwa}): ${kto}`);
  }
  return wynik;
}

function linijkaOprawki(o: Oprawka): string {
  const stan = `Skoczów ${o.stan.skoczow}, Bielsko-Biała ${o.stan.wapienica}`;
  const kolory = o.kolory.map((k) => `${k.nazwa.pl} (${k.slug})`).join(", ");
  return [o.id, o.nazwa, o.typ, o.dla, o.material, zl(o.cena), stan, kolory, o.nowosc ? "nowość" : "-", o.slowa, o.wymiar].join(" | ");
}

function czasTeraz(): string {
  return new Intl.DateTimeFormat("pl-PL", {
    timeZone: "Europe/Warsaw",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(teraz());
}

async function salonyTekst(): Promise<{ tekst: string; ustawienia: Readonly<Ustawienia> }> {
  const [salony, wolne, ustawienia] = await Promise.all([baza.czytaj("salony"), baza.czytaj("wolne"), baza.czytaj("ustawienia")]);
  const lista = [...salony].sort((a, b) => a.kolejnosc - b.kolejnosc);
  const sob = najblizszaSobota();
  const linie = [
    `Teraz: ${czasTeraz()} (czas polski). Dziś to ${dzisiaj()}.`,
    "Salony:",
    ...lista.map(
      (s) =>
        `- ${s.nazwa} (id ${s.id}), ${s.ulica}, ${s.kod} ${s.miasto}, tel. ${s.telefon}. Godziny: ${godzinySalonu(s)}. Teraz: ${stanTeraz(s, wolne, ustawienia)}.`,
    ),
    `Najbliższa sobota (${dzienKrotko(sob)}) w Skoczowie: ${ustawienia.sobotaSkoczow ? "otwarte 9-13" : "zamknięte"}. Salon w Bielsku-Białej w soboty jest zamknięty.`,
  ];
  const z = zamkniecia(lista, wolne, ustawienia);
  linie.push(z.length ? `Zamknięcia w najbliższych 3 tygodniach: ${z.join("; ")}.` : "W najbliższych 3 tygodniach bez dodatkowych zamknięć.");
  return { tekst: linie.join("\n"), ustawienia };
}

/** Fakty dla czatu na stronie. */
export async function faktyStrony(): Promise<string> {
  const [{ tekst, ustawienia }, oprawki, magazyn] = await Promise.all([salonyTekst(), baza.czytaj("oprawki"), baza.czytaj("magazyn")]);
  const uslugi = USLUGI_NA_STRONIE.map((u) => `${u} (${NAZWY_USLUG[u].pl})`).join(", ");
  const produkty = magazyn.pozycje
    .filter((p) => p.naStronie)
    .map((p) => `${p.nazwa.pl} | ${p.producent} | ${p.opakowanie} | ${zl(p.cena)} | w salonach: Skoczów ${p.stan.skoczow}, Bielsko-Biała ${p.stan.wapienica}`);
  return [
    tekst,
    `Usługi do rezerwacji online (id i nazwa): ${uslugi}. Wizyta trwa 45 minut. W salonie także odbiór okularów i regulacja oprawek. Cennika badań nie podajemy na czacie: zapytaj w salonie.`,
    `Wizyty można rezerwować do końca ${ustawienia.miesiaceWizyt}. miesiąca po bieżącym. Rezerwacja oprawek: odbiór w salonie, płatność przy odbiorze, salon trzyma rezerwację ${ustawienia.dniRezerwacji} dni.`,
    "Sekcje strony (id): start, nowosci, litery, oprawki, wizyta, soczewki, salony, kontakt.",
    "Katalog oprawek (id | nazwa | typ | dla | materiał | cena | sztuk w salonach | kolory: nazwa (slug) | nowość | słowa | wymiar):",
    ...oprawki.filter((o) => o.aktywna).map(linijkaOprawki),
    "Soczewki kontaktowe i płyny (nazwa | producent | opakowanie | cena | stan):",
    ...produkty,
  ].join("\n");
}

/** Fakty dla asystenta panelu: salony, data, kto pyta i co mu wolno. */
export async function faktyPanelu(p: Pracownik): Promise<string> {
  const { tekst } = await salonyTekst();
  const POZ = ["brak", "widzi", "edytuje"];
  const prawa = OBSZARY.map((o) => `${NAZWY_OBSZAROW[o]}: ${POZ[p.prawa[o]]}`).join(", ");
  return [
    tekst,
    `Rozmawiasz z pracownikiem w roli: ${OPIS_ROL[p.rola].nazwa}. Jego salony: ${p.salony.map((s) => (s === "skoczow" ? "Skoczów" : "Bielsko-Biała")).join(", ")}.`,
    `Uprawnienia: ${prawa}.`,
  ].join("\n");
}
