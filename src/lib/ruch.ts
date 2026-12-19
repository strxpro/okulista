/*
 * Ruch: te same krzywe i pomocnicze funkcje co w rozpisce (stage.js, demos.js).
 * Zasady: expo-out na wejścia, rampa prędkości (szybko, prawie stop, nigdy zero, szybko) na przejazdy,
 * nic nie stoi całkiem martwe, ruch nigdy nie blokuje scrolla ani kliknięć, prefers-reduced-motion zawsze wygrywa.
 */
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** smoothstep: 0 przed a, 1 po b, miękko pomiędzy */
export const ss = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/* krzywe do CSS i Web Animations API */
export const EXPO = "cubic-bezier(.16,1,.3,1)";
export const RAMPA_CSS = "cubic-bezier(.8,0,.14,1)";

/* te same krzywe jako funkcje (dla GSAP: ease: expoOut) */
export const expoOut = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

/** Czy użytkownik prosi o mniej ruchu. Na serwerze zawsze false. W komponentach używaj useReduced(). */
export function czyMniejRuchu(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Czy to urządzenie z myszką (hover). Lenis, kursor i blask od kursora działają tylko wtedy. */
export function czyMyszka(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

/**
 * Telefon i tablet (palec). Ta sama granica co @media (pointer: coarse) w "lekkiej stronie" w globals.css: bez paralaks,
 * bez wiecznych animacji i bez warstw, które nic nie zmieniają dla oka, a zjadają pamięć i klatki przewijania.
 */
export function czyDotyk(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
}

/**
 * Rampa prędkości kropli w zakładkach (RAMPA z demos.js): rusza szybko, prawie staje w połowie, znowu szybko,
 * miękko ląduje. jedzie = kropla już była w ruchu, więc rusza od razu z prędkością.
 */
export const rampaKropli = (() => {
  const v = (u: number, s0: number) => {
    const a = ss(0, 0.1, u),
      b = ss(0.27, 0.43, u),
      c = ss(0.55, 0.69, u),
      d = ss(0.8, 1, u);
    return mix(s0, 2.4, a) * (1 - b) + 0.14 * b * (1 - c) + 2.6 * c * (1 - d);
  };
  const tab = (s0: number) => {
    const n = 240,
      t = [0];
    for (let i = 1; i <= n; i++) t.push(t[i - 1] + v((i - 0.5) / n, s0));
    return t.map((q) => q / t[n]);
  };
  const A = tab(0.3),
    B = tab(2.2);
  return (u: number, jedzie: boolean) => {
    const T = jedzie ? B : A,
      x = clamp(u) * 240,
      i = Math.min(239, x | 0);
    return mix(T[i], T[i + 1], x - i);
  };
})();

/**
 * Rampa prędkości galerii (galRampa z grid.js): pozycja 0..1 w czasie 0..1, prędkość w połowie spada prawie do zera.
 * Do przejazdów kamer, taśm i przewijania między kaflami.
 */
export const rampa = (() => {
  const n = 256,
    c = new Float32Array(n + 1);
  const v = (i: number) => {
    const t = i / n;
    return Math.pow(Math.sin(Math.PI * t), 0.7) * (1 - 0.86 * Math.exp(-(((t - 0.5) / 0.15) ** 2))) + 1e-4;
  };
  for (let i = 1; i <= n; i++) c[i] = c[i - 1] + (v(i) + v(i - 1)) / 2;
  for (let i = 0; i <= n; i++) c[i] /= c[n];
  return (t: number) => {
    const x = clamp(t) * n,
      i = Math.min(n - 1, x | 0);
    return c[i] + (c[i + 1] - c[i]) * (x - i);
  };
})();
