import { clamp, czyMniejRuchu, mix, rampaKropli } from "./ruch";

/*
 * Kropla w zakładkach (zakladki() z rozpiski, demos.js). Jedzie z rampą prędkości: szybko, prawie staje
 * (nigdy do zera), znowu szybko i miękko ląduje. Przód i tył kropli mają ten sam profil, tył z opóźnieniem .14:
 * w biegu kropla się wyciąga i chudnie, na pauzie zbiera. Każde kliknięcie przejmuje ruch z miejsca, w którym
 * kropla akurat jest, a jeśli już jechała, rusza od razu z prędkością.
 *
 * Czysty DOM, bez Reacta: const k = sterujKropla(kontener, kropla); k.idz(przycisk); ... k.zniszcz();
 * Kontener musi mieć position (np. klasa glass), kropla to <i class="blob"> w środku.
 */
export type Kropla = {
  idz(t: HTMLElement | null, cicho?: boolean): void;
  aktywny(): HTMLElement | null;
  zniszcz(): void;
};

export function sterujKropla(el: HTMLElement, kr: HTMLElement): Kropla {
  let teraz: HTMLElement | null = null;
  let g0: number | null = null;

  const idz = (t: HTMLElement | null, cicho = false) => {
    if (!t || !t.offsetWidth) {
      kr.style.opacity = "0";
      teraz = null;
      return;
    }
    const e = el.getBoundingClientRect(),
      k = kr.getBoundingClientRect(),
      z = el.offsetWidth / (e.width || 1),
      a = (k.left - e.left) * z,
      aw = k.width * z,
      x = t.offsetLeft,
      w = t.offsetWidth,
      byl = teraz;
    teraz = t;
    const jedzie = kr.getAnimations().some((q) => q.playState === "running");
    kr.getAnimations().forEach((q) => q.cancel());
    kr.style.opacity = "1";
    kr.style.left = x + "px";
    kr.style.width = w + "px";
    if (!byl || cicho || czyMniejRuchu() || (byl === t && !jedzie)) return;
    if (g0 == null) g0 = parseFloat(getComputedStyle(kr).top) || 6;
    const dr = Math.abs(x - a) + Math.abs(x + w - a - aw);
    if (dr < 1) return;
    const N = 40,
      lag = 0.14,
      K: Keyframe[] = [],
      prawo = x + w / 2 >= a + aw / 2;
    for (let i = 0; i <= N; i++) {
      const u = i / N,
        p = rampaKropli(u, jedzie),
        q = rampaKropli(clamp((u - lag) / (1 - lag)), jedzie),
        l = mix(a, x, prawo ? q : p),
        r = mix(a + aw, x + w, prawo ? p : q),
        cien = clamp((r - l - mix(aw, w, p)) / 70) * 3.2;
      K.push({ left: l.toFixed(2) + "px", width: (r - l).toFixed(2) + "px", top: g0 + cien + "px", bottom: g0 + cien + "px", offset: u });
    }
    kr.animate(K, { duration: clamp(520 + dr * 0.22, 600, 860), easing: "linear" });
  };

  /* zmiana rozmiaru (fonty, język, szerokość ekranu): kropla staje od razu pod aktywnym elementem */
  const ro = new ResizeObserver(() => {
    if (teraz) idz(teraz, true);
  });
  ro.observe(el);

  return { idz, aktywny: () => teraz, zniszcz: () => ro.disconnect() };
}
