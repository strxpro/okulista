import { clamp, czyMniejRuchu, EXPO, mix, ss } from "@/lib/ruch";

/*
 * Ruch panelu (rozpiska panel.js): sprężyna i rampa prędkości jako linear(), kropla pod zakładką, pigułka w przełącznikach
 * segmentowych, zwijanie usuwanego wiersza, FLIP po zmianie listy, wejście widoku i błysk wskazanego elementu.
 * Wszystko to czyste funkcje na DOM, wołane z efektów i z obsługi zdarzeń (nigdy w renderze).
 */
export const OUT = EXPO;
export const IN = "cubic-bezier(.7,0,.84,0)";
const linia = (p: number[]) => `linear(${p.map((v) => +v.toFixed(4)).join(",")})`;

/** sprężyna (sztywność k, tłumienie c) jako krzywa linear() i jej czas */
export function sprezyna(k: number, c: number): { e: string; ms: number } {
  let x = 0,
    v = 0;
  const o = [0],
    dt = 1 / 120;
  for (let i = 0; i < 600; i++) {
    v += (k * (1 - x) - c * v) * dt;
    x += v * dt;
    if (i % 2) o.push(x);
    if (i > 60 && Math.abs(1 - x) < 5e-4 && Math.abs(v) < 0.02) break;
  }
  o[o.length - 1] = 1;
  return { e: linia(o), ms: Math.round(((o.length - 1) * 1000) / 60) };
}
export const SPR = sprezyna(330, 20);
export const SPRm = sprezyna(210, 23);

/* szybko, prawie staje (nigdy do zera), znowu szybko i miękkie lądowanie */
const RT = (() => {
  const v = (u: number) => {
    const a = ss(0, 0.14, u),
      b = ss(0.24, 0.4, u),
      c = ss(0.52, 0.68, u),
      d = ss(0.8, 1, u);
    return mix(0.3, 2.4, a) * (1 - b) + 0.16 * b * (1 - c) + 2.5 * c * (1 - d) + 0.03;
  };
  const n = 240,
    t = [0];
  for (let i = 1; i <= n; i++) t.push(t[i - 1] + v((i - 0.5) / n));
  return t.map((q) => q / t[n]);
})();
const R = (u: number) => {
  const x = clamp(u) * 240,
    i = Math.min(239, x | 0);
  return mix(RT[i], RT[i + 1], x - i);
};
export const RAMPA = linia(RT.filter((_, i) => i % 6 === 0));

/** zmienne CSS ruchu na korzeniu panelu */
export function zmienneRuchu(el: HTMLElement) {
  el.style.setProperty("--pn-spr", SPR.e);
  el.style.setProperty("--pn-spr-t", `${SPR.ms}ms`);
  el.style.setProperty("--pn-sprm", SPRm.e);
  el.style.setProperty("--pn-sprm-t", `${SPRm.ms}ms`);
  el.style.setProperty("--pn-rampa", RAMPA);
}

export const mniej = () => czyMniejRuchu();
export const czekaj = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/* ---- kropla pod wybraną zakładką: rampa prędkości, przód prowadzi, tył dogania, w biegu kropla chudnie ---- */
export function stworzKrople(nav: HTMLElement, kr: HTMLElement) {
  let teraz: HTMLElement | null = null,
    byl = false;
  const idz = (t: HTMLElement | null, bez = false) => {
    if (!t || !t.offsetWidth) return;
    teraz = t;
    const n = nav.getBoundingClientRect(),
      k = kr.getBoundingClientRect();
    const z = { x: k.left - n.left + nav.scrollLeft, y: k.top - n.top + nav.scrollTop, w: k.width, h: k.height },
      p = { x: t.offsetLeft, y: t.offsetTop, w: t.offsetWidth, h: t.offsetHeight };
    kr.getAnimations().forEach((a) => a.cancel());
    Object.assign(kr.style, { transform: `translate(${p.x}px,${p.y}px)`, width: `${p.w}px`, height: `${p.h}px`, opacity: "1" });
    if (bez || mniej() || !byl || !z.w) {
      byl = true;
      return;
    }
    const pion = Math.abs(p.y - z.y) >= Math.abs(p.x - z.x),
      [a0, a1, b0, b1] = pion ? [z.y, z.y + z.h, p.y, p.y + p.h] : [z.x, z.x + z.w, p.x, p.x + p.w],
      dr = Math.abs(b0 - a0);
    if (dr < 1) return;
    const naprzod = b0 > a0,
      N = 40,
      lag = 0.16,
      K: Keyframe[] = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N,
        f = R(u),
        q = R(clamp((u - lag) / (1 - lag))),
        s = mix(a0, b0, naprzod ? q : f),
        e = mix(a1, b1, naprzod ? f : q),
        dl = e - s,
        chudnie = clamp((dl - mix(a1 - a0, b1 - b0, f)) / 90) * 5;
      const cx = pion ? mix(z.x, p.x, f) + chudnie : s,
        cy = pion ? s : mix(z.y, p.y, f) + chudnie;
      K.push({
        transform: `translate(${cx.toFixed(2)}px,${cy.toFixed(2)}px)`,
        width: `${(pion ? mix(z.w, p.w, f) - 2 * chudnie : dl).toFixed(2)}px`,
        height: `${(pion ? dl : mix(z.h, p.h, f) - 2 * chudnie).toFixed(2)}px`,
        offset: u,
      });
    }
    kr.animate(K, { duration: clamp(460 + dr * 0.55, 520, 860), easing: "linear" });
  };
  const ro = new ResizeObserver(() => teraz && idz(teraz, true));
  ro.observe(nav);
  return { idz, zniszcz: () => ro.disconnect() };
}

/* ---- przełącznik segmentowy: biała pigułka jedzie na sprężynie ---- */
export function segPill(s: HTMLElement, od: readonly [number, number] | null, anim: boolean): [number, number] | null {
  const k = s.querySelector<HTMLElement>(".pn-seg-k"),
    b = s.querySelector<HTMLElement>("[aria-pressed=true]");
  if (!k) return null;
  if (!b || !b.offsetWidth) {
    k.style.opacity = "0";
    return null;
  }
  const L = b.offsetLeft,
    W = b.offsetWidth;
  k.getAnimations().forEach((a) => a.cancel());
  k.style.opacity = "1";
  k.style.transform = `translateX(${L}px)`;
  k.style.width = `${W}px`;
  if (anim && od && !mniej() && (Math.abs(od[0] - L) > 0.5 || Math.abs(od[1] - W) > 0.5))
    k.animate(
      [
        { transform: `translateX(${od[0]}px)`, width: `${od[1]}px` },
        { transform: `translateX(${L}px)`, width: `${W}px` },
      ],
      { duration: SPR.ms, easing: SPR.e },
    );
  return [L, W];
}

/* ---- zwijanie usuwanego wiersza: wysokość do zera, reszta listy dojeżdża sama ---- */
export async function zwin(el: HTMLElement | null) {
  if (!el || mniej()) return;
  const h = el.offsetHeight,
    cs = getComputedStyle(el);
  el.style.overflow = "hidden";
  el.style.pointerEvents = "none";
  await el
    .animate(
      [
        { height: `${h}px`, opacity: 1, transform: "none", marginBottom: cs.marginBottom },
        { height: "0px", opacity: 0, transform: "scale(.97)", marginBottom: "-8px", paddingTop: "0px", paddingBottom: "0px" },
      ],
      { duration: 380, easing: "cubic-bezier(.65,0,.35,1)", fill: "forwards" },
    )
    .finished.catch(() => {});
}
/** po nieudanej zmianie: wiersz wraca */
export function rozwin(el: HTMLElement | null) {
  if (!el) return;
  el.getAnimations().forEach((a) => a.cancel());
  el.style.overflow = "";
  el.style.pointerEvents = "";
}

/* ---- FLIP: elementy z data-k dojeżdżają na nowe miejsce na sprężynie ---- */
export type Pozycje = Map<string, { x: number; y: number }>;
export function pozycje(root: HTMLElement): Pozycje {
  const m: Pozycje = new Map(),
    r0 = root.getBoundingClientRect(),
    vh = window.innerHeight;
  root.querySelectorAll<HTMLElement>("[data-k]").forEach((e) => {
    const r = e.getBoundingClientRect();
    if (r.bottom > -300 && r.top < vh + 300) m.set(e.dataset.k!, { x: r.left - r0.left, y: r.top - r0.top });
  });
  return m;
}
export function flip(root: HTMLElement, przed: Pozycje | null) {
  if (mniej() || !przed) return;
  const r0 = root.getBoundingClientRect(),
    vh = window.innerHeight;
  let n = 0;
  root.querySelectorAll<HTMLElement>("[data-k]").forEach((e) => {
    const b = e.getBoundingClientRect();
    if (b.bottom < -100 || b.top > vh + 100) return;
    const a = przed.get(e.dataset.k!);
    if (!a) {
      if (przed.size && n++ < 20)
        e.animate(
          [
            { opacity: 0, transform: "translateY(10px) scale(.97)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 520, easing: OUT },
        );
      return;
    }
    const dx = a.x - (b.left - r0.left),
      dy = a.y - (b.top - r0.top);
    if (Math.abs(dx) + Math.abs(dy) < 1 || n++ > 40) return;
    if (e.getAnimations().some((x) => x.playState === "running")) return;
    e.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], { duration: SPRm.ms, easing: SPRm.e });
  });
}

/* ---- wejście widoku: karty wpływają kolejno, z lekkim rozmyciem ---- */
export function wejscie(root: HTMLElement) {
  if (mniej()) return;
  Array.from(root.children)
    .slice(0, 10)
    .forEach((el, i) =>
      el.animate(
        [
          { opacity: 0, transform: "translateY(24px) scale(.985)", filter: "blur(6px)" },
          { opacity: 1, transform: "none", filter: "blur(0px)" },
        ],
        { duration: 640, delay: 20 + i * 50, easing: OUT, fill: "backwards" },
      ),
    );
  Array.from(root.querySelectorAll(".pn-lista > *, .pn-os > *, .pn-grupa > .pn-kl"))
    .slice(0, 9)
    .forEach((el, i) =>
      el.animate(
        [
          { opacity: 0, transform: "translateY(16px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 560, delay: 120 + i * 34, easing: OUT, fill: "backwards" },
      ),
    );
}

/* ---- wskazany element: przewiń, żeby był widać pod lepkim nagłówkiem, i błyśnij ---- */
export function podswietl(glowna: HTMLElement, korzen: HTMLElement, el: Element | null) {
  if (!el) return;
  const g = glowna.getBoundingClientRect(),
    r = el.getBoundingClientRect(),
    cs = getComputedStyle(korzen),
    off = (parseFloat(cs.getPropertyValue("--pn-gh")) || 90) + (parseFloat(cs.getPropertyValue("--pn-ph")) || 0);
  if (r.top < g.top + off || r.bottom > g.bottom - 30) glowna.scrollTo({ top: glowna.scrollTop + r.top - g.top - off - 18, behavior: mniej() ? "auto" : "smooth" });
  el.classList.remove("pn-blysk");
  void (el as HTMLElement).offsetWidth;
  el.classList.add("pn-blysk");
  setTimeout(() => el.classList.remove("pn-blysk"), 1800);
}

/** gumowy opór na krańcach (przeciąganie wizyty, szuflada) */
export const guma = (x: number, c = 110) => c * (1 - 1 / ((Math.abs(x) / c) * 0.6 + 1)) * Math.sign(x);
