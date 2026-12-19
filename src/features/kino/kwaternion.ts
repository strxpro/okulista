import { clamp, ss } from "@/lib/ruch";

/* Poza pary w przestrzeni: kwaternion [x, y, z, w], osie ekranu (x w prawo, y w górę, z do widza) */
export type Q = readonly [number, number, number, number];
export type Wektor = readonly [number, number, number];
export const PROSTO: Q = [0, 0, 0, 1];

/** obrót wokół pionowej osi okularów, potem pochylenie wokół poziomej osi ekranu (rad): pozy postoju i kołysanie */
export const obrotnica = (obrot: number, pochyl: number): Q => {
  const sy = Math.sin(obrot / 2),
    cy = Math.cos(obrot / 2),
    sx = Math.sin(pochyl / 2),
    cx = Math.cos(pochyl / 2);
  return [sx * cy, cx * sy, sx * sy, cx * cy];
};
/** najpierw b, potem a */
export const razy = ([a, b, c, d]: Q, [x, y, z, w]: Q): Q => [
  d * x + a * w + b * z - c * y,
  d * y - a * z + b * w + c * x,
  d * z + a * y - b * x + c * w,
  d * w - a * x - b * y - c * z,
];
export const odwroc = ([x, y, z, w]: Q): Q => [-x, -y, -z, w];
/** obrót o kąt równy długości wektora wokół jego kierunku (rad) i z powrotem (zawsze krótszą stroną) */
export const zWektora = ([x, y, z]: Wektor): Q => {
  const k = Math.hypot(x, y, z),
    s = k > 1e-9 ? Math.sin(k / 2) / k : 0.5;
  return [x * s, y * s, z * s, Math.cos(k / 2)];
};
export const naWektor = ([x, y, z, w]: Q): Wektor => {
  const s = Math.hypot(x, y, z),
    k = s > 1e-9 ? ((w < 0 ? -2 : 2) * Math.atan2(s, Math.abs(w))) / s : 2;
  return [x * k, y * k, z * k];
};
/** kąt między pozami (rad) */
export const katMiedzy = (a: Q, b: Q) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])));

/** dokąd patrzy przód (wektor obrotu bez przechyłu: pochylenie, skręt) i przechył na bok (rad) */
export const rozloz = (q: Q): { v: Wektor; bok: number } => {
  const s = q[3] < 0 ? -1 : 1,
    h = Math.hypot(q[2], q[3]) || 1;
  return { v: naWektor(razy(q, [0, 0, (-q[2] * s) / h, (q[3] * s) / h])), bok: 2 * Math.atan2(q[2] * s, q[3] * s) };
};
const naBok = (a: number): Q => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];

/**
 * Para idzie za palcem (dx w prawo, dy w dół, rad) w każdą stronę i bez granic. Z przodu przód pary jedzie dokładnie tam, gdzie
 * palec, tak jak patrzy oko: po skosie bez przekręcania na bok, a po zatoczeniu koła wraca tam, skąd ruszył. Z tyłu para toczy się
 * pod palcem jak kula i po trochu wraca do poziomu. Między nimi (100-135° od widza) jedno płynnie przechodzi w drugie.
 */
export function obroc(q: Q, dx: number, dy: number): Q {
  const d = Math.hypot(dx, dy);
  if (!d) return q;
  const tyl = ss(0.6, 0.85, q[0] * q[0] + q[1] * q[1]);
  let a: Q | null = null,
    b: Q | null = null;
  if (tyl < 1) {
    const { v, bok } = rozloz(q);
    a = razy(zWektora([v[0] + dy, v[1] + dx, 0]), naBok(bok - d * clamp(2 * bok, -0.9, 0.9)));
  }
  if (tyl > 0) {
    b = razy(zWektora([dy, dx, 0]), q);
    b = razy(b, naBok(-0.6 * d * Math.sin(4 * Math.atan2(b[0], b[1]))));
  }
  const A = a ?? b ?? q,
    B = b ?? A,
    t = a && b ? tyl : 0,
    z = A[0] * B[0] + A[1] * B[1] + A[2] * B[2] + A[3] * B[3] < 0 ? -t : t,
    r = A.map((w, i) => w * (1 - t) + B[i] * z),
    k = 1 / Math.hypot(...r);
  return [r[0] * k, r[1] * k, r[2] * k, r[3] * k];
}

/** macierz 3x3 kolumnami (dla WebGL) */
export const macierz = ([x, y, z, w]: Q) => [
  1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w),
  2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w),
  2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y),
];
