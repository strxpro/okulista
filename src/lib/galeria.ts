import type { ManifestGalerii, Oprawka } from "@/server/typy";

/*
 * Ścieżki zdjęć oprawek (jak GALERIA.kadry w rozpisce, grid.js). Czysta funkcja: serwer i przeglądarka.
 * Kafel: /oprawki/<id>.webp. Podgląd: /galeria/<id>/<kolor>-<kat>.webp, mapa głębi: <kolor>-glebia.webp (hero)
 * albo <kolor>-<kat>-glebia.webp, z ?v= z manifestu. Bez wpisu w manifeście zostaje zdjęcie z kafla.
 * Oprawka dodana przez bota Telegram ma pole foto: wtedy kafel i ujęcia idą z /api/zdjecia/<plik>.webp (nasza domena,
 * nazwy z haszem, więc pamięć podręczna "immutable"; ta sama domena działa z WebGL i next/image).
 */
export const KATY = ["hero", "przod", "bok", "detal"] as const;
export type Kadr = { kat: string; src: string; glebia: string | null };
type ZFoto = Pick<Oprawka, "id"> & { foto?: Oprawka["foto"] };

/** Adres zdjęcia z bota: 1080 x 810 (kafel), 540 x 405 (miniatura), 1600 x 1200 (podgląd). */
export const adresZdjecia = (plik: string, rozmiar?: 540 | 1600) => `/api/zdjecia/${plik}${rozmiar ? `-${rozmiar}` : ""}.webp`;

export function zdjecieKafla(o: ZFoto, rozmiar?: 540): string {
  const plik = o.foto?.pliki[0];
  return plik ? adresZdjecia(plik, rozmiar) : `/oprawki/${o.id}.webp`;
}

export function kadry(m: ManifestGalerii, o: Pick<Oprawka, "id" | "kolory"> & { foto?: Oprawka["foto"] }, kolor?: string): Kadr[] {
  if (o.foto?.pliki.length) return o.foto.pliki.map((p, i) => ({ kat: i ? `zdjecie${i + 1}` : "hero", src: adresZdjecia(p, 1600), glebia: null }));
  const wpisy = m.oprawki[o.id];
  const domyslny = o.kolory[0]?.slug;
  const k = kolor && wpisy?.[kolor] ? kolor : domyslny;
  const e = k ? wpisy?.[k] : undefined;
  if (!e || !e.katy.length || !k) return [{ kat: "hero", src: zdjecieKafla(o), glebia: null }];
  const baza = `/galeria/${o.id}/${k}-`,
    v = e.v ? `?v=${e.v}` : "";
  return e.katy.map((kat) => ({
    kat,
    src: `${baza}${kat}.webp${v}`,
    glebia: e.glebia.includes(kat) ? `${baza}${kat === "hero" ? "glebia" : kat + "-glebia"}.webp${v}` : null,
  }));
}

const INNE_UJECIE = { pl: "inne ujęcie", en: "another view", it: "altra vista" };
export const NAZWY_KATOW: Record<string, { pl: string; en: string; it: string }> = {
  hero: { pl: "ujęcie główne", en: "main view", it: "vista principale" },
  przod: { pl: "na wprost", en: "front", it: "fronte" },
  bok: { pl: "z boku", en: "side", it: "lato" },
  detal: { pl: "detal przy zawiasie", en: "hinge detail", it: "dettaglio della cerniera" },
  zdjecie2: INNE_UJECIE,
  zdjecie3: INNE_UJECIE,
  zdjecie4: INNE_UJECIE,
};
