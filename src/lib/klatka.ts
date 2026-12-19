/*
 * Jedna klatka ruchu dla całej strony: najpierw wszystkie pomiary, potem wszystkie zapisy.
 * Osobne pętle requestAnimationFrame mierzyły (getBoundingClientRect, scrollY, clientWidth) po zapisach innych pętli
 * (transform, zmienne CSS), więc przeglądarka liczyła style i układ kilka razy w jednej klatce: na komputerze przy
 * przewijaniu kółkiem zjadało to większą część klatki. Tu klatka ma trzy fazy:
 *   przed:  Lenis stawia stronę w nowym miejscu (wszyscy mierzą ją już tam, gdzie ta klatka ją pokaże),
 *   czytaj: tylko pomiary (układ jest jeszcze czysty, więc kosztują tyle co nic),
 *   pisz:   tylko zapisy do DOM, bez pomiarów; scrollY i wymiary okna z tej klatki daje przewiniecie() i okno().
 * Użycie jak requestAnimationFrame: wKlatce(zadanie) zamawia jedną klatkę, pętla zamawia się znowu w swoim "pisz".
 */
export type KrokKlatki = (t: number) => void;
export type Zadanie = { przed?: KrokKlatki; czytaj?: KrokKlatki; pisz?: KrokKlatki };

let kolejka = new Set<Zadanie>();
let biezaca: Set<Zadanie> | null = null;
let raf = 0;
let trwa = false;
let sy = 0,
  vw = 0,
  vh = 0;

const zglos = (e: unknown) =>
  queueMicrotask(() => {
    throw e;
  });

function tik(t: number) {
  raf = 0;
  const teraz = (biezaca = kolejka);
  kolejka = new Set();
  for (const z of teraz)
    if (z.przed)
      try {
        z.przed(t);
      } catch (e) {
        zglos(e);
      }
  trwa = true;
  sy = window.scrollY;
  vw = innerWidth;
  vh = innerHeight;
  for (const z of teraz)
    if (z.czytaj)
      try {
        z.czytaj(t);
      } catch (e) {
        zglos(e);
      }
  for (const z of teraz)
    if (z.pisz)
      try {
        z.pisz(t);
      } catch (e) {
        zglos(e);
      }
  trwa = false;
  biezaca = null;
}

/** Zamów najbliższą klatkę dla zadania (drugie zamówienie tego samego zadania w tej samej klatce nic nie zmienia). */
export function wKlatce(z: Zadanie) {
  kolejka.add(z);
  if (!raf) raf = requestAnimationFrame(tik);
}

/** Odwołaj zamówioną klatkę (także trwającą: zadanie nie dostanie już kolejnych faz). */
export function bezKlatki(z: Zadanie) {
  kolejka.delete(z);
  biezaca?.delete(z);
}

/** scrollY z bieżącej klatki (zmierzone raz, na czystym układzie); poza klatką prosto z okna. */
export function przewiniecie(): number {
  return trwa ? sy : window.scrollY;
}

/** Szerokość i wysokość okna z bieżącej klatki (na telefonie innerHeight też potrafi wymusić układ). */
export function okno(): { w: number; h: number } {
  return trwa ? { w: vw, h: vh } : { w: innerWidth, h: innerHeight };
}
