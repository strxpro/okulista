import { notFound } from "next/navigation";
import { pobierzManifestGalerii, pobierzOprawke, pobierzOprawki, pobierzSalony, pobierzUstawieniaPubliczne } from "@/server/publiczne";
import type { Oprawka, Salon } from "@/server/typy";
import { Galeria } from "./galeria";
import { StronaProduktu } from "./strona-produktu";
import type { SalonKrotki } from "./opis";
import "./oprawki.css";

/*
 * Sekcje funkcji oprawki (Server Components): dane z magazynu przy każdym wejściu (panel zmienia je na żywo),
 * interakcja w komponentach klienta. Kontrakt: sekcja id="oprawki" + data-sekcja, szyna galeria:otworz / galeria:filtruj,
 * rejestr.galeria, adres ?oprawka=id&kolor=slug, strona produktu /[lang]/oprawki/[id].
 */
const krotko = (s: Salon[]): SalonKrotki[] => s.map(({ id, nazwa, miasto, ulica, kod }) => ({ id, nazwa, miasto, ulica, kod }));

export async function Oprawki() {
  const [oprawki, manifest, salony, u] = await Promise.all([pobierzOprawki(), pobierzManifestGalerii(), pobierzSalony(), pobierzUstawieniaPubliczne()]);
  return <Galeria oprawki={oprawki} manifest={manifest} salony={krotko(salony)} dniRezerwacji={u.dniRezerwacji} />;
}

/** podobne oprawki: ten sam rodzaj i podobna cena, potem ta sama grupa, nowości wyżej */
function podobne(o: Oprawka, wszystkie: Oprawka[], ile = 4): Oprawka[] {
  const wynik = (x: Oprawka) =>
    (x.typ === o.typ ? 3 : 0) + (x.dla === o.dla || x.dla === "unisex" || o.dla === "unisex" ? 1.5 : 0) + (x.material === o.material ? 1 : 0) + (x.nowosc ? 0.5 : 0) - Math.abs(x.cena - o.cena) / 400;
  return wszystkie
    .filter((x) => x.id !== o.id)
    .sort((a, b) => wynik(b) - wynik(a))
    .slice(0, ile);
}

export async function StronaOprawki({ id, kolor }: { id: string; kolor?: string }) {
  const [o, wszystkie, manifest, salony, u] = await Promise.all([
    pobierzOprawke(id),
    pobierzOprawki(),
    pobierzManifestGalerii(),
    pobierzSalony(),
    pobierzUstawieniaPubliczne(),
  ]);
  if (!o) notFound();
  return <StronaProduktu o={o} manifest={manifest} salony={krotko(salony)} dniRezerwacji={u.dniRezerwacji} powiazane={podobne(o, wszystkie)} kolorStart={kolor} />;
}
