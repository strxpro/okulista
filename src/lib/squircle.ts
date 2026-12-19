/*
 * Narożnik o ciągłej krzywiźnie (squircle) jak w rozpisce, core.js:
 * prosta, łagodne wejście, łuk, łagodne zejście. Zwraca ścieżkę SVG dla prostokąta w x 0..w, y 0..h.
 * Działa też na serwerze (czysta matematyka).
 *
 *   el.style.clipPath = `path("${squircle(w, h, 31)}")`
 *
 * Ramkę szkła z równym odsunięciem do środka rysujemy tak: kreska o grubości 2 * ring po TYM SAMYM konturze,
 * przycięta clipPath tego konturu. Połowa kreski leży na zewnątrz i znika, więc wewnętrzna krawędź ramki biegnie
 * w stałej odległości od brzegu także na łukach (komponent Szklo robi to sam).
 */
export function squircle(w: number, h: number, r: number, gladkosc = 0.6): string {
  const m = Math.min(w, h) / 2;
  r = Math.min(r, m / (gladkosc ? 1.12 : 1));
  const s = Math.min(gladkosc, m / r - 1),
    p = (1 + s) * r,
    rad = Math.PI / 180;
  const arc = 90 * (1 - s),
    L = Math.sin(((arc / 2) * rad)) * r * Math.SQRT2,
    al = (90 - arc) / 2,
    p34 = r * Math.tan((al / 2) * rad),
    be = 45 * s;
  const c = p34 * Math.cos(be * rad),
    d = p34 * Math.sin(be * rad),
    b = (p - L - c - d) / 3,
    a = 2 * b;
  const f = (n: number) => n.toFixed(3);
  return (
    `M${f(w - p)} 0c${f(a)} 0 ${f(a + b)} 0 ${f(a + b + c)} ${f(d)}a${f(r)} ${f(r)} 0 0 1 ${f(L)} ${f(L)}` +
    `c${f(d)} ${f(c)} ${f(d)} ${f(b + c)} ${f(d)} ${f(a + b + c)}L${f(w)} ${f(h - p)}` +
    `c0 ${f(a)} 0 ${f(a + b)} ${f(-d)} ${f(a + b + c)}a${f(r)} ${f(r)} 0 0 1 ${f(-L)} ${f(L)}` +
    `c${f(-c)} ${f(d)} ${f(-b - c)} ${f(d)} ${f(-a - b - c)} ${f(d)}L${f(p)} ${f(h)}` +
    `c${f(-a)} 0 ${f(-a - b)} 0 ${f(-a - b - c)} ${f(-d)}a${f(r)} ${f(r)} 0 0 1 ${f(-L)} ${f(-L)}` +
    `c${f(-d)} ${f(-c)} ${f(-d)} ${f(-b - c)} ${f(-d)} ${f(-a - b - c)}L0 ${f(p)}` +
    `c0 ${f(-a)} 0 ${f(-a - b)} ${f(d)} ${f(-a - b - c)}a${f(r)} ${f(r)} 0 0 1 ${f(L)} ${f(-L)}` +
    `c${f(c)} ${f(-d)} ${f(b + c)} ${f(-d)} ${f(a + b + c)} ${f(-d)}Z`
  );
}

/** Odczyt promienia z CSS (--r) elementu, jak w rozpisce. */
export function promienZCss(el: Element, domyslny = 28): number {
  return parseFloat(getComputedStyle(el).getPropertyValue("--r")) || domyslny;
}
