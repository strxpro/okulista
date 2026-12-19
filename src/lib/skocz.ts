import { clamp, czyMniejRuchu } from "./ruch";
import { przewinDo } from "./przewijanie";

/*
 * Skoki do sekcji (Teleport i skocz z rozpiski).
 *
 * Lądowanie: nagłówek celu (h2/h3 w sekcji, a gdy stoi w bloku .para obok formularza, cały blok) zaczyna się tuż pod
 * górnym menu, zawsze z tym samym oddechem (16/22/28 px zależnie od wysokości ekranu). Sekcje na cały ekran
 * (atrybut data-pelny) lądują górną krawędzią na górze ekranu. Po skoku pilnujemy miejsca, dopóki coś nad celem
 * się układa (obrazki, fonty), ale oddajemy stronę, gdy tylko użytkownik sam przewinie, kliknie albo naciśnie klawisz.
 *
 * Teleport: soczewka rośnie z klikniętego miejsca, na środku pojawia się nazwa sekcji, strona pod spodem już jest
 * na miejscu, soczewka otwiera się od środka. Warstwę rysuje <Teleport/> (w layoucie strony).
 *
 * Najprościej: <a href="#wizyta" data-tele="Wizyta">  albo  <PrzyciskLink href="#wizyta" tele="Wizyta">.
 * Z kodu: skocz("wizyta", { etykieta: "Wizyta", zrodlo: przycisk }).
 */
type Cel = HTMLElement & { _gora?: number | null; _blok?: HTMLElement };

let token = 0;
let warstwa: { el: HTMLElement; nazwa: HTMLElement; ring: HTMLElement } | null = null;

/** Rejestruje warstwę teleportu (robi to <Teleport/>). */
export function ustawWarstweTeleportu(w: typeof warstwa) {
  warstwa = w;
}

/** Dolna krawędź górnego menu w px od góry ekranu. Menu oznacza swój pasek atrybutem data-menu-pasek. */
export function menuDol(): number {
  const p = document.querySelector<HTMLElement>("[data-menu-pasek]");
  if (p) {
    const r = p.getBoundingClientRect();
    if (r.height) return Math.max(0, r.bottom);
  }
  const z = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--menu-dol"));
  return Number.isFinite(z) ? z : 92;
}

const oddech = () => (innerHeight < 600 ? 16 : innerHeight < 820 ? 22 : 28);

/** Pozycja przewinięcia, przy której cel ląduje pod menu. */
export function celSkoku(to: Cel): number {
  const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
  if (to._gora != null) return clamp(scrollY + to.getBoundingClientRect().top - to._gora, 0, max);
  const b = to._blok || (to.closest(".para") as HTMLElement | null) || to;
  return clamp(scrollY + b.getBoundingClientRect().top - menuDol() - oddech(), 0, max);
}

const skoczY = (y: number) => przewinDo(y, { natychmiast: true });

/** Trzyma cel na miejscu przez ms. po: ile ms czekać z poprawkami (trwa płynny przejazd); palec, kółko i klawisz liczą się od razu. */
function pilnuj(to: Cel, ms: number, my: number, po = 0) {
  let sam = false;
  const stop = () => {
    sam = true;
  };
  const Z = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
  Z.forEach((z) => addEventListener(z, stop, { passive: true, capture: true }));
  const t0 = performance.now() + po;
  const f = (n: number) => {
    if (sam || my !== token || n - t0 > ms || !to.isConnected) {
      Z.forEach((z) => removeEventListener(z, stop, { capture: true }));
      return;
    }
    if (n >= t0) {
      const y = celSkoku(to);
      if (Math.abs(y - scrollY) > 1) skoczY(y);
    }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}

const krzywa = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - 8 * (1 - t) ** 4); /* wolno, bardzo szybko, wolno */
const anim = (ms: number, fn: (t: number) => void, my: number) =>
  new Promise<boolean>((res) => {
    const t0 = performance.now();
    const f = (n: number) => {
      if (my !== token) return res(false);
      const t = clamp((n - t0) / ms);
      fn(t);
      if (t < 1) requestAnimationFrame(f);
      else res(true);
    };
    requestAnimationFrame(f);
  });

async function teleport(to: Cel, etykieta: string, x = innerWidth / 2, y = 40) {
  const idz = () => skoczY(celSkoku(to));
  const w = warstwa;
  if (czyMniejRuchu() || !w) {
    const my = ++token;
    idz();
    pilnuj(to, 1200, my);
    return;
  }
  const { el, nazwa, ring } = w;
  const my = ++token,
    R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 40;
  nazwa.textContent = etykieta;
  nazwa.style.fontSize = `min(15vh, ${(150 / Math.max(5, etykieta.length)).toFixed(1)}vw)`;
  el.style.display = "grid";
  const ustaw = (cx: number, cy: number, r: number, odwrotnie?: boolean) => {
    const g = `radial-gradient(circle at ${cx}px ${cy}px, ${odwrotnie ? "transparent" : "#000"} ${Math.max(0, r - 0.5)}px, ${odwrotnie ? "#000" : "transparent"} ${r + 0.5}px)`;
    el.style.maskImage = g;
    el.style.setProperty("-webkit-mask-image", g);
    ring.style.cssText = `left:${cx}px;top:${cy}px;width:${r * 2}px;height:${r * 2}px;opacity:${r > 4 ? 1 : 0}`;
  };
  const main = document.querySelector("main");
  const ok1 = await anim(
    430,
    (t) => {
      const k = krzywa(t);
      ustaw(x, y, R * k);
      if (main) {
        main.style.transformOrigin = `${x}px ${scrollY + y}px`;
        main.style.transform = `scale(${1 + 0.09 * k})`;
      }
      nazwa.style.filter = `blur(${(1 - k) * 34}px)`;
      nazwa.style.opacity = String(k);
      nazwa.style.transform = `scale(${1.5 - 0.5 * k})`;
      nazwa.style.letterSpacing = `${(1 - k) * 0.28}em`;
    },
    my,
  );
  if (main) main.style.transform = "";
  if (!ok1) return;
  idz();
  pilnuj(to, 1700, my);
  if (!(await anim(260, (t) => (nazwa.style.transform = `scale(${1 + t * 0.025})`), my))) return;
  const X = innerWidth / 2,
    Y = innerHeight / 2,
    R2 = Math.hypot(X, Y) + 40;
  if (
    !(await anim(
      620,
      (t) => {
        const k = krzywa(t);
        ustaw(X, Y, R2 * k, true);
        nazwa.style.transform = `scale(${1.025 + k * 1.6})`;
        nazwa.style.filter = `blur(${k * 26}px)`;
        nazwa.style.opacity = String(1 - k);
      },
      my,
    ))
  )
    return;
  el.style.display = "none";
}

export type OpcjeSkoku = {
  /** nazwa sekcji na ekranie teleportu; bez niej strona przewija się płynnie */
  etykieta?: string;
  /** skąd rośnie soczewka: element (przycisk) albo punkt na ekranie */
  zrodlo?: Element | { x: number; y: number } | null;
  /** bez animacji (np. wejście z linku /#wizyta) */
  natychmiast?: boolean;
};

/** Skok do sekcji: id ("wizyta" albo "#wizyta") albo element. */
export function skocz(cel: string | HTMLElement, o: OpcjeSkoku = {}) {
  const t = typeof cel === "string" ? document.getElementById(cel.replace(/^#/, "")) : cel;
  if (!t) return;
  const pelny = t.hasAttribute("data-pelny");
  const h = (pelny ? t : (t.querySelector<HTMLElement>("h2,h3") ?? t)) as Cel;
  h._gora = pelny ? 0 : null;
  if (!h.hasAttribute("tabindex")) h.tabIndex = -1;
  if (o.natychmiast) {
    const my = ++token;
    skoczY(celSkoku(h));
    pilnuj(h, 1500, my);
  } else if (o.etykieta) {
    let x = innerWidth / 2,
      y = innerHeight / 2;
    if (o.zrodlo instanceof Element) {
      const r = o.zrodlo.getBoundingClientRect();
      if (r.width) {
        x = r.left + r.width / 2;
        y = r.top + r.height / 2;
      }
    } else if (o.zrodlo) {
      x = o.zrodlo.x;
      y = o.zrodlo.y;
    }
    void teleport(h, o.etykieta, x, y);
  } else {
    const my = ++token;
    przewinDo(celSkoku(h));
    pilnuj(h, 900, my, 900);
  }
  h.focus({ preventScroll: true });
}
