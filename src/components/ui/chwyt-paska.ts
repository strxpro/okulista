import { clamp } from "@/lib/ruch";

/*
 * Pasek przewijania w małym oknie (karta oprawki, lista wyboru) łapany palcem jak w iPhonie: przytrzymanie na uchwycie,
 * a potem ruch. Zwykłe machnięcie w tym samym miejscu dalej przewija treść, bo prawy brzeg to miejsce kciuka.
 * Zdarzeń słucha samo okno, a nie pasek: element nałożony na treść zabrałby jej przewijanie. Tylko dotyk; mysz i pióro
 * obsługuje każdy pasek po swojemu.
 */
const TRZYMA = 160,
  /** tyle palec może drgnąć, zanim przytrzymanie przestaje się liczyć, i tyle musi ruszyć złapany pasek */
  LUZ = 6,
  /** pole dotyku: szerokość od prawego brzegu uchwytu i zapas nad i pod nim */
  SZER = 38,
  ZAPAS = 10;

export function chwytPalcem(okno: HTMLElement, o: { uchwyt: HTMLElement; /** ile px ma do przejścia uchwyt */ droga: () => number; onChwyt: (trzyma: boolean) => void }): () => void {
  let id = -1,
    zeg = 0,
    raf = 0,
    x0 = 0,
    y0 = 0,
    /* palec i przewinięcie, od których liczymy */
    f0 = 0,
    s0 = 0,
    maks = 0,
    f = 0,
    zlapany = false,
    ruszyl = false;
  const ile = () => Math.max(1, okno.scrollHeight - okno.clientHeight);
  const moj = (e: TouchEvent) => Array.from(e.changedTouches).find((t) => t.identifier === id);
  const jedz = () => {
    raf = 0;
    if (!zlapany) return;
    const m = ile();
    if (m !== maks) {
      /* treść zmieniła wysokość: dalej od miejsca, w którym stoi */
      maks = m;
      f0 = f;
      s0 = okno.scrollTop;
    }
    okno.scrollTop = clamp(s0 + ((f - f0) / Math.max(1, o.droga())) * m, 0, m);
  };
  const pusc = () => {
    clearTimeout(zeg);
    cancelAnimationFrame(raf);
    raf = 0;
    id = -1;
    if (!zlapany) return;
    zlapany = false;
    okno.style.removeProperty("-webkit-user-select");
    okno.style.removeProperty("user-select");
    o.onChwyt(false);
  };
  const start = (e: TouchEvent) => {
    if (id >= 0 || e.touches.length > 1) return pusc();
    const t = e.changedTouches[0],
      r = o.uchwyt.getBoundingClientRect();
    if (!r.height || t.clientX < r.right - SZER || t.clientY < r.top - ZAPAS || t.clientY > r.bottom + ZAPAS) return;
    id = t.identifier;
    x0 = t.clientX;
    y0 = f = t.clientY;
    ruszyl = false;
    zeg = window.setTimeout(() => {
      zlapany = true;
      f0 = f;
      s0 = okno.scrollTop;
      maks = ile();
      /* rozpęd listy staje, a długie przytrzymanie nie zaznacza tekstu */
      okno.scrollTop = s0;
      okno.style.setProperty("-webkit-user-select", "none");
      okno.style.setProperty("user-select", "none");
      o.onChwyt(true);
    }, TRZYMA);
  };
  const ruch = (e: TouchEvent) => {
    if (id < 0) return;
    const t = moj(e);
    if (!t) return;
    if (!zlapany) {
      if (Math.hypot(t.clientX - x0, t.clientY - y0) > LUZ) pusc();
      else f = t.clientY;
      return;
    }
    /* od złapania ruch należy do paska: ani przeglądarka, ani arkusz pod spodem (karta oprawki) go nie dostają */
    if (e.cancelable) e.preventDefault();
    e.stopPropagation();
    f = t.clientY;
    if (!ruszyl) {
      if (Math.abs(f - f0) < 2) return;
      ruszyl = true;
      f0 = f;
    }
    if (!raf) raf = requestAnimationFrame(jedz);
  };
  const koniec = (e: TouchEvent) => {
    if (id < 0 || !moj(e)) return;
    /* pociągnięty pasek to nie kliknięcie w to, co leży pod palcem */
    if (zlapany && ruszyl) {
      if (e.cancelable) e.preventDefault();
      jedz();
    }
    pusc();
  };
  okno.addEventListener("touchstart", start, { passive: true });
  okno.addEventListener("touchmove", ruch, { passive: false });
  okno.addEventListener("touchend", koniec, { passive: false });
  okno.addEventListener("touchcancel", koniec);
  return () => {
    pusc();
    okno.removeEventListener("touchstart", start);
    okno.removeEventListener("touchmove", ruch);
    okno.removeEventListener("touchend", koniec);
    okno.removeEventListener("touchcancel", koniec);
  };
}
