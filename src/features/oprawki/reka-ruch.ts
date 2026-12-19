import { clamp, expoOut, mix, ss } from "@/lib/ruch";

/*
 * Podpowiedź na szklanej siatce: dłoń z palcem pokazuje, że siatkę da się przesuwać. Tu sama choreografia jako czysta
 * funkcja czasu, więc dłoń, tarcza ze strzałkami i siatka (siatka-gl.ts, rekaRuch) liczą się w każdej klatce z tej samej
 * chwili i jadą razem 1:1. Rysuje i pilnuje, kiedy wolno ją pokazać, reka.tsx.
 *   wejście (0-600 ms): dłoń wjeżdża z prawego dołu i miękko dotyka,
 *   dotyk (620): krąg od palca, tarcza i strzałki wychodzą ze środka jedna po drugiej,
 *   jazda (1150-3380): palec ciągnie siatkę w bok, na ukos w górę, w prawo i z powrotem; przy zakrętach zwalnia, nigdy nie staje,
 *   puszczenie (3380): rzut z krótkim rozpędem, strzałki chowają się, dłoń odjeżdża tam, skąd przyszła (wyjście krótsze).
 * Ruch tylko prosto w bok i na ukos (do około 50 stopni): prosto w pionie palec na telefonie przewija stronę (palec.ts).
 */
export const KLUCZ = "dobner:reka";
/** tyle ms siatka musi stać na ekranie bez dotyku i przewijania */
export const CZEKA = 3000;

const DOT = 620;
const JAZDA = 1150;
/* droga palca w jednostkach A od punktu dotyku i czas każdego odcinka */
const DROGA: [number, number][] = [
  [0, 0],
  [-1, 0.08],
  [-0.28, -0.6],
  [0.72, -0.36],
  [0.26, 0.2],
];
const ODCINKI = [640, 560, 560, 470];
const PUSC = JAZDA + ODCINKI.reduce((a, b) => a + b, 0);
const KONIEC = PUSC + 640;
const KONIEC_MNIEJ = 2600;
/** prędkość palca przy zakrętach i przy puszczeniu (ułamek średniej): zwalnia, ale nie staje, a puszcza w ruchu */
const ZAKRET = 0.18;
const RZUT = 1.5;

export type Plan = { cx: number; cy: number; A: number; k: number; mniej: boolean };
export type Poza = {
  /** czubek palca w px płótna */
  x: number;
  y: number;
  dlon: number;
  /** 0 = dłoń nad ekranem, 1 = palec dociśnięty */
  nacisk: number;
  /** palec trzyma siatkę */
  dotyk: boolean;
  tarcza: number;
  tarczaS: number;
  /** wyjście każdej strzałki (góra, prawo, dół, lewo) ze środka tarczy */
  wyj: number[];
  /** krąg od dotyku 0..1, poza tym -1 */
  fala: number;
  koniec: boolean;
};

let pamiec = false;
export function widziana(): boolean {
  if (pamiec) return true;
  try {
    return sessionStorage.getItem(KLUCZ) === "1";
  } catch {
    return false;
  }
}
/** raz na wizytę; też gdy ktoś sam przesunął siatkę albo otworzył z niej oprawkę */
export function zapamietaj() {
  pamiec = true;
  try {
    sessionStorage.setItem(KLUCZ, "1");
  } catch {
    /* bez pamięci sesji wystarczy zmienna */
  }
}

/** w - szerokość płótna, g i d - widoczna część płótna (px od jego góry) */
export function plan(w: number, g: number, d: number, mniej: boolean): Plan {
  const vis = Math.max(1, d - g);
  /* A: zasięg ruchu palca; k: skala dłoni (telefon 1, tablet i komputer 1,3: większa, ale wobec ekranu i kafli mniejsza) */
  return { cx: w * (w < 700 ? 0.57 : 0.55), cy: g + vis * 0.57, A: clamp(Math.min(w * 0.24, vis * 0.17), 56, 160), k: clamp(w / 400, 1, 1.3), mniej };
}

export const nowaPoza = (): Poza => ({ x: 0, y: 0, dlon: 0, nacisk: 0, dotyk: false, tarcza: 0, tarczaS: 1, wyj: [0, 0, 0, 0], fala: -1, koniec: false });

/* Hermite z zadaną prędkością na początku i końcu (ułamek średniej): rampa prędkości odcinka */
const herm = (u: number, v0: number, v1: number) => (v0 + v1 - 2) * u ** 3 + (3 - 2 * v0 - v1) * u ** 2 + v0 * u;
const styczna = (i: number): [number, number] => {
  if (i === 0) return [(DROGA[1][0] - DROGA[0][0]) * 0.5, (DROGA[1][1] - DROGA[0][1]) * 0.5];
  if (i === DROGA.length - 1) return [DROGA[i][0] - DROGA[i - 1][0], DROGA[i][1] - DROGA[i - 1][1]];
  return [(DROGA[i + 1][0] - DROGA[i - 1][0]) / 2, (DROGA[i + 1][1] - DROGA[i - 1][1]) / 2];
};
/** punkt drogi (jednostki A) po ms od początku jazdy */
function droga(ms: number): [number, number] {
  let i = 0,
    t = ms;
  while (i < ODCINKI.length - 1 && t > ODCINKI[i]) t -= ODCINKI[i++];
  const u = clamp(t / ODCINKI[i]),
    s = herm(u, i === 0 ? 0 : ZAKRET, i === ODCINKI.length - 1 ? RZUT : ZAKRET),
    [a, b] = [DROGA[i], DROGA[i + 1]],
    [ta, tb] = [styczna(i), styczna(i + 1)],
    h00 = 2 * s ** 3 - 3 * s ** 2 + 1,
    h10 = s ** 3 - 2 * s ** 2 + s,
    h01 = -2 * s ** 3 + 3 * s ** 2,
    h11 = s ** 3 - s ** 2;
  return [h00 * a[0] + h10 * ta[0] + h01 * b[0] + h11 * tb[0], h00 * a[1] + h10 * ta[1] + h01 * b[1] + h11 * tb[1]];
}

export function poza(ms: number, p: Plan, o: Poza): Poza {
  const { cx, cy, A } = p;
  if (p.mniej) {
    /* mniej ruchu: dłoń ze strzałkami spokojnie się pojawia i znika, nic nie jedzie */
    const a = ss(0, 450, ms) * (1 - ss(KONIEC_MNIEJ - 420, KONIEC_MNIEJ - 20, ms));
    Object.assign(o, { x: cx, y: cy, dlon: a, nacisk: 1, dotyk: false, tarcza: a, tarczaS: 1, fala: -1, koniec: ms >= KONIEC_MNIEJ });
    o.wyj.fill(1);
    return o;
  }
  let x = cx,
    y = cy;
  if (ms < DOT) {
    /* wjeżdża z prawego dołu i zwalnia aż do dotyku */
    const q = 1 - expoOut(clamp(ms / 600));
    x += (0.55 * A + 24) * q;
    y += (0.72 * A + 34) * q;
  } else if (ms >= JAZDA) {
    const [dx, dy] = droga(Math.min(ms, PUSC) - JAZDA);
    x += dx * A;
    y += dy * A;
    if (ms > PUSC) {
      /* puszczony palec jeszcze chwilę płynie w tę samą stronę, potem dłoń odjeżdża w prawy dół */
      const [ex, ey] = droga(PUSC - JAZDA),
        [fx, fy] = droga(PUSC - JAZDA - 16),
        v = 16,
        po = ms - PUSC,
        dryf = 110 * (1 - Math.exp(-po / 110)),
        q = clamp((po - 180) / 460) ** 2;
      x += (((ex - fx) * A) / v) * dryf + (0.4 * A + 20) * q;
      y += (((ey - fy) * A) / v) * dryf + (0.55 * A + 30) * q;
    }
  }
  o.x = x;
  o.y = y;
  o.dlon = ss(0, 320, ms) * (1 - ss(PUSC + 300, PUSC + 620, ms));
  o.nacisk = ms < PUSC ? ss(DOT - 220, DOT + 40, ms) : 1 - ss(PUSC, PUSC + 240, ms);
  o.dotyk = ms >= DOT && ms < PUSC;
  o.tarcza = ss(DOT - 20, DOT + 240, ms) * (1 - ss(PUSC + 60, PUSC + 320, ms));
  o.tarczaS = mix(0.55, 1, expoOut(clamp((ms - DOT + 20) / 520))) * mix(1, 0.84, ss(PUSC, PUSC + 320, ms));
  for (let k = 0; k < 4; k++) o.wyj[k] = expoOut(clamp((ms - DOT - 60 - k * 70) / 480)) * (1 - ss(PUSC + 30 + k * 30, PUSC + 250 + k * 30, ms));
  o.fala = ms >= DOT && ms < DOT + 700 ? (ms - DOT) / 700 : -1;
  o.koniec = ms >= KONIEC;
  return o;
}
