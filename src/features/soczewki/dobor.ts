import { bezOgonkow } from "@/lib/utils";
import { celSoczewki, pasuje, PRODUCENCI, producent, soczewka, type Cel, type Okres, type Producent, type ProducentId, type Soczewka } from "./katalog";

/*
 * Dobór soczewek do trzech wyborów: firma, wada, jak długo. Każda trójka, którą firma robi, to dokładnie jedne soczewki,
 * więc zawsze jest gotowy wynik z ceną. Gdy takiej trójki nie ma, zostaje to, co ktoś właśnie kliknął, a reszta dopasowuje
 * się do najbliższych soczewek (wada jest ważniejsza niż firma, firma ważniejsza niż czas noszenia).
 */
export type Wybor = { firma: ProducentId; cel: Cel; okres: Okres };
export type Dobrane = {
  soczewka: Soczewka;
  cel: Cel;
  /** soczewki dokładnie takie, o jakie prosił klient */
  dokladnie: boolean;
};

export function dobierz(lista: readonly Soczewka[], chce: Wybor, kliknieto: keyof Wybor): Dobrane | null {
  const zgadza = (s: Soczewka) => ({ firma: s.producent === chce.firma, cel: pasuje(s, chce.cel), okres: s.okres === chce.okres });
  let naj: Dobrane | null = null,
    punkty = -1;
  for (const s of lista) {
    const z = zgadza(s);
    if (!z[kliknieto]) continue;
    const n = (z.cel ? 4 : 0) + (z.firma ? 2 : 0) + (z.okres ? 1 : 0);
    if (n <= punkty) continue;
    punkty = n;
    naj = { soczewka: s, cel: celSoczewki(s, chce.cel), dokladnie: n === 7 };
  }
  return naj;
}

export const norm = (t: string) => bezOgonkow(t.toLowerCase()).replace(/[^a-z0-9]+/g, " ").trim();

/* co ludzie wpisują obok nazwy: jak długo i do czego, po polsku, angielsku i włosku (bez ogonków) */
const SLOWA_OKRESU: Record<Okres, string> = {
  jednodniowe: "jednodniowe dzienne codzienne dziennie daily giornaliere 1 day",
  dwutygodniowe: "dwutygodniowe dwutygodniowki two week biweekly quindicinali 14 dni",
  miesieczne: "miesieczne miesieczna monthly mensili 30 dni",
};
const SLOWA_KONSTRUKCJI: Record<Soczewka["konstrukcja"], string> = {
  sfera: "krotkowzrocznosc dalekowzrocznosc sferyczne minusy plusy myopia hyperopia miopia ipermetropia",
  toryk: "astygmatyzm toryczne cylinder astigmatism astigmatismo toriche",
  multi: "starczowzrocznosc progresywne multifokalne progressive multifocal presbyopia presbiopia multifocali",
};
/* słowa, które niczego nie zawężają ("soczewki kontaktowe Biofinity") */
const OGOLNE = /^(soczewk\w*|soczewek|kontaktow\w*|lens|lenses|contact|lente|lenti|contatto|na|do|dla|i|for|per|le|the)$/;

export function szukaj(lista: readonly Soczewka[], q: string) {
  const slowa = norm(q)
    .split(" ")
    .filter((w) => w && !OGOLNE.test(w));
  return lista.filter((s) => {
    const p = producent(s.producent);
    const nazwy = norm(`${s.nazwa} ${p.nazwa} ${p.firma} ${s.slowa ?? ""}`);
    const worek = `${nazwy} ${SLOWA_OKRESU[s.okres]} ${SLOWA_KONSTRUKCJI[s.konstrukcja]}`;
    return slowa.every((w) => worek.includes(w) || nazwy.replace(/ /g, "").includes(w));
  });
}
/** Firma z identyfikatora albo z nazwy ("cooper", "CooperVision", "Johnson & Johnson") */
export function znajdzFirme(t: string | undefined): Producent | undefined {
  const q = norm(t ?? "");
  return q ? PRODUCENCI.find((p) => p.id === q || norm(p.nazwa) === q || norm(p.firma) === q) : undefined;
}
/** Soczewki z identyfikatora katalogu ("biofinity") albo pozycji w magazynie ("so-biofinity-6") */
export const znajdzSoczewki = (id: string | undefined): Soczewka | undefined => (id ? (soczewka(id) ?? soczewka(id.replace(/^so-/, "").replace(/-\d+$/, ""))) : undefined);
