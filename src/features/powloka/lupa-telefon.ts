import { clamp, mix, ss } from "@/lib/ruch";

/*
 * Lupa na dotyku. Okno od razu stoi na swoim miejscu w pełnym rozmiarze (układ liczy się raz, pole jest u góry ekranu,
 * więc klawiatura iPhone'a nie przesuwa strony), a z kółka wyrasta samo tło: cztery krążki narożników i dwa prostokąty
 * w jednym kolorze. Krążki tylko jadą i rosną równo, prostokąty się rozciągają, więc narożnik jest okrągły w każdej
 * klatce, a cały ruch to transform i opacity liczone poza głównym wątkiem (Web Animations). Zmiana szerokości
 * i wysokości okna co klatkę przeliczała na telefonie układ, kształt szkła i rozmycie: do 190 ms na klatkę.
 */
export type Prost = { l: number; t: number; w: number; h: number; r: number };

/** promień krążka i bok prostokąta przed skalowaniem (powloka.css, .pw-rosnie) */
const R = 42,
  BOK = 100,
  KROKI = 30;
/** postęp, od którego widać treść okna: tło ma wtedy prawie cały rozmiar */
const TRESC = [0.8, 0.98] as const;
/** najmniejsza przezroczystość okna: poniżej 0,01 Safari uznaje pole za niewidoczne i chowa w nim karetkę */
const PROG = 0.012;

export type Wzrost = { /** postęp 0..1 w tej chwili */ teraz(): number; koniec: Promise<void>; sprzatnij(): void };

/** Ruch od postępu p0 do p1. Kształt dla postępu daje wywołujący, ten sam co na komputerze. */
export function rosnij(kawalki: HTMLElement, okno: HTMLElement, ksztalt: (p: number) => Prost, p0: number, p1: number, ms: number): Wzrost {
  const el = Array.from(kawalki.children) as (HTMLElement | SVGElement)[],
    klatki: Keyframe[][] = el.map(() => []),
    tresc: Keyframe[] = [];
  const px = (v: number) => v.toFixed(2),
    sk = (v: number) => v.toFixed(4);
  for (let i = 0; i <= KROKI; i++) {
    const p = mix(p0, p1, i / KROKI),
      { l, t, w, h, r } = ksztalt(p),
      d = 2 * r,
      krazek = (x: number, y: number) => `translate(${px(x)}px,${px(y)}px) scale(${sk(r / R)})`,
      prost = (x: number, y: number, a: number, b: number) => `translate(${px(x)}px,${px(y)}px) scale(${sk(Math.max(0, a) / BOK)},${sk(Math.max(0, b) / BOK)})`;
    [
      krazek(l, t),
      krazek(l + w - d, t),
      krazek(l, t + h - d),
      krazek(l + w - d, t + h - d),
      prost(l, t + r, w, h - d),
      prost(l + r, t, w - d, h),
    ].forEach((transform, j) => klatki[j].push({ transform }));
    klatki[6].push({ transform: `translate(${px(l + w / 2)}px,${px(t + h / 2)}px)`, opacity: 1 - ss(0, 0.3, p) });
    tresc.push({ opacity: mix(PROG, 1, ss(TRESC[0], TRESC[1], p)) });
  }
  const o: KeyframeAnimationOptions = { duration: ms, easing: "linear", fill: "both" },
    ruchy = [...el.map((x, j) => x.animate(klatki[j], o)), okno.animate(tresc, o)];
  const lider = ruchy[0];
  return {
    teraz: () => mix(p0, p1, clamp(Number(lider.currentTime ?? 0) / ms)),
    koniec: Promise.all(ruchy.map((x) => x.finished)).then(
      () => undefined,
      () => undefined,
    ),
    sprzatnij: () => ruchy.forEach((x) => x.cancel()),
  };
}
