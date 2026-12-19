import { clamp, czyMniejRuchu, mix, rampaKropli } from "@/lib/ruch";

/*
 * Kropla dla segmentów, które na telefonie układają się w kilku rzędach (src/lib/kropla.ts jeździ tylko w jednym).
 * Ten sam ruch: rampa prędkości, tył kropli spóźnia się za przodem, w biegu kropla chudnie w poprzek kierunku jazdy.
 */
export type Kropla2d = { idz(t: HTMLElement | null, cicho?: boolean): void; zniszcz(): void };

const LAG = 0.14,
  KLATKI = 40;

export function sterujKropla2d(el: HTMLElement, kr: HTMLElement): Kropla2d {
  let teraz: HTMLElement | null = null;

  const idz = (t: HTMLElement | null, cicho = false) => {
    if (!t || !t.offsetWidth) {
      kr.style.opacity = "0";
      teraz = null;
      return;
    }
    const e = el.getBoundingClientRect(),
      k = kr.getBoundingClientRect(),
      z = el.offsetWidth / (e.width || 1),
      /* krawędzie: lewa, prawa, góra, dół */
      a = [(k.left - e.left) * z, (k.right - e.left) * z, (k.top - e.top) * z, (k.bottom - e.top) * z],
      b = [t.offsetLeft, t.offsetLeft + t.offsetWidth, t.offsetTop, t.offsetTop + t.offsetHeight],
      byl = teraz;
    teraz = t;
    const jedzie = kr.getAnimations().some((q) => q.playState === "running");
    kr.getAnimations().forEach((q) => q.cancel());
    const styl = ([l, p, g, d]: number[]) => ({ left: `${l.toFixed(2)}px`, width: `${(p - l).toFixed(2)}px`, top: `${g.toFixed(2)}px`, height: `${(d - g).toFixed(2)}px` });
    kr.style.opacity = "1";
    Object.assign(kr.style, styl(b));
    if (!byl || cicho || czyMniejRuchu()) return;
    const droga = a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0);
    if (droga < 1) return;
    const prawo = b[0] + b[1] >= a[0] + a[1],
      dol = b[2] + b[3] >= a[2] + a[3],
      wBok = Math.abs(b[0] - a[0]) >= Math.abs(b[2] - a[2]);
    const K: Keyframe[] = [];
    for (let i = 0; i <= KLATKI; i++) {
      const s = i / KLATKI,
        p = rampaKropli(s, jedzie),
        q = rampaKropli(clamp((s - LAG) / (1 - LAG)), jedzie),
        l = mix(a[0], b[0], prawo ? q : p),
        r = mix(a[1], b[1], prawo ? p : q),
        g = mix(a[2], b[2], dol ? q : p),
        d = mix(a[3], b[3], dol ? p : q),
        dluzej = wBok ? r - l - mix(a[1] - a[0], b[1] - b[0], p) : d - g - mix(a[3] - a[2], b[3] - b[2], p),
        c = clamp(dluzej / 70) * 3.2;
      K.push({ ...styl(wBok ? [l, r, g + c, d - c] : [l + c, r - c, g, d]), offset: s });
    }
    kr.animate(K, { duration: clamp(520 + droga * 0.22, 600, 860), easing: "linear" });
  };

  /* zmiana rozmiaru (fonty, język, szerokość ekranu): kropla staje od razu pod aktywnym segmentem */
  const ro = new ResizeObserver(() => {
    if (teraz?.isConnected) idz(teraz, true);
  });
  ro.observe(el);

  return { idz, zniszcz: () => ro.disconnect() };
}
