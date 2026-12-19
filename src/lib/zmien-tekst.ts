import { czyMniejRuchu } from "./ruch";

/*
 * zmienTekst z rozpiski (litery.js): mikroanimacja zmienionej wartości.
 * Cyfry przewijają się pionowo, każda osobno i z małym poślizgiem; zmienia się tylko cyfra, która się zmieniła.
 * Zmienione słowo gaśnie w krótkim rozmyciu, nowe wyostrza się w tym samym miejscu. Stan błyska zielenią albo czerwienią.
 * Element musi zawierać sam tekst. W Reactcie używaj <ZmienTekst/> albo <Licznik/>, nie tej funkcji wprost.
 */
const OUT = "cubic-bezier(.16,1,.3,1)",
  RAMP = "cubic-bezier(.8,0,.14,1)";
const LICZBA = /\d+(?:[    .,:]\d+)*/g;
const KOLOR = { tak: ["14,159,85", "#0e9f55"], nie: ["213,40,30", "#d5281e"] } as const;

export type StanBlysku = "tak" | "nie";
export type OpcjeZmiany = { stan?: StanBlysku; opoznienie?: number };

type Pamiec = { zt: string | null; od: string; n: number; anim: Animation[] };
const pamiec = new WeakMap<HTMLElement, Pamiec>();

const kawalki = (s: string) => {
  const t: string[] = [];
  let i = 0;
  for (const m of s.matchAll(LICZBA)) {
    t.push(s.slice(i, m.index), m[0]);
    i = (m.index ?? 0) + m[0].length;
  }
  t.push(s.slice(i));
  return t; /* tekst, liczba, tekst, ..., tekst */
};
const ile = (s: string) => +s.replace(/\D/g, "") || 0;
const brzeg = (s: string): [string, string, string] => {
  const m = s.match(/^(\s*)([\s\S]*?)(\s*)$/);
  return m ? [m[1], m[2], m[3]] : ["", s, ""];
};
const span = (k: string, t: string) => {
  const s = document.createElement("span");
  s.className = k;
  s.textContent = t;
  return s;
};
const naEkranie = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.bottom > -40 && r.top < innerHeight + 40;
};

export function blysk(el: HTMLElement, stan: StanBlysku) {
  const [rgb, k] = KOLOR[stan] ?? KOLOR.tak;
  el.animate(
    [
      { backgroundColor: `rgba(${rgb},.24)`, boxShadow: `0 0 0 .3em rgba(${rgb},.24)`, color: k, borderRadius: ".45em" },
      { backgroundColor: `rgba(${rgb},0)`, boxShadow: `0 0 0 .3em rgba(${rgb},0)`, borderRadius: ".45em" },
    ],
    { duration: 1500, easing: OUT },
  );
}

function koniec(el: HTMLElement, my: number, nowy: string) {
  const p = pamiec.get(el);
  if (!p || p.n !== my) return;
  p.anim = [];
  p.zt = null;
  el.textContent = nowy;
  el.removeAttribute("aria-busy");
}

export function zmienTekst(el: HTMLElement | null, nowyArg: string | number, o: OpcjeZmiany = {}) {
  if (!el) return;
  const nowy = String(nowyArg);
  const p: Pamiec = pamiec.get(el) ?? { zt: null, od: "", n: 0, anim: [] };
  pamiec.set(el, p);
  const stary = p.zt != null ? p.zt : (el.textContent ?? "");
  if (stary === nowy) return;
  const my = ++p.n;
  p.anim.forEach((a) => a.cancel());
  p.anim = [];
  if (o.stan) blysk(el, o.stan);
  if (czyMniejRuchu() || !naEkranie(el)) {
    p.zt = null;
    el.textContent = nowy;
    return;
  }
  p.zt = nowy;
  p.od = stary;
  el.setAttribute("aria-busy", "true");
  const A = kawalki(stary),
    B = kawalki(nowy),
    d0 = o.opoznienie || 0;
  /* gdy zmienia się całe zdanie, a nie jeden detal, przenika cały element */
  const slowa = (T: string[]) =>
    new Set(
      T.filter((_, i) => !(i % 2))
        .join(" ")
        .split(/\s+/)
        .filter(Boolean),
    );
  const sa = slowa(A);
  const wspolne = [...slowa(B)].some((w) => sa.has(w)),
    duze = B.some((t, i) => !(i % 2) && t !== A[i] && Math.max(t.trim().length, (A[i] || "").trim().length) > 2);
  if (A.length !== B.length || (duze && !wspolne)) {
    const a = el.animate([{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(7px)" }], { duration: 150, delay: d0, easing: RAMP, fill: "forwards" });
    p.anim.push(a);
    a.finished
      .then(() => {
        if (p.n !== my) return;
        el.textContent = nowy;
        a.cancel();
        const b = el.animate([{ opacity: 0, filter: "blur(7px)" }, { opacity: 1, filter: "blur(0)" }], { duration: 480, easing: OUT });
        p.anim.push(b);
        return b.finished;
      })
      .then(
        () => koniec(el, my, nowy),
        () => {},
      );
    return;
  }
  const f = document.createDocumentFragment(),
    anim: Animation[] = [];
  let k = 0;
  const wejdz = (n: Element, kier: number, d: number, rozmyj: number) =>
    anim.push(
      n.animate(
        [
          { transform: `translateY(${0.62 * kier}em)`, opacity: 0, filter: `blur(${rozmyj}px)` },
          { transform: "none", opacity: 1, filter: "blur(0)" },
        ],
        { duration: 640, delay: d, easing: OUT, fill: "backwards" },
      ),
    );
  const wyjdz = (n: Element, kier: number, d: number, rozmyj: number) =>
    anim.push(
      n.animate(
        [
          { transform: "none", opacity: 1, filter: "blur(0)" },
          { transform: `translateY(${-0.62 * kier}em)`, opacity: 0, filter: `blur(${rozmyj}px)` },
        ],
        { duration: 420, delay: d, easing: OUT, fill: "forwards" },
      ),
    );
  B.forEach((t, i) => {
    const s = A[i];
    if (t === s) {
      f.append(t);
      return;
    }
    if (i % 2) {
      /* liczba: wyrównana do prawej, przewija się tylko cyfra, która się zmieniła */
      const zn = (n: number, z: string | undefined) => (/[−-]$/.test(z || "") ? -n : n),
        kier = zn(ile(t), B[i - 1]) >= zn(ile(s), A[i - 1]) ? 1 : -1,
        n = Math.max(t.length, s.length),
        a = [...s.padStart(n, "\0")],
        b = [...t.padStart(n, "\0")];
      b.forEach((c, j) => {
        const pz = a[j] === "\0" ? "" : a[j],
          q = c === "\0" ? "" : c;
        if (pz === q) {
          f.append(q);
          return;
        }
        const w = span("zt-c", ""),
          nn = span("zt-n", q);
        w.append(nn);
        const d = d0 + k++ * 42;
        if (pz) {
          const st = span("zt-o", pz);
          st.setAttribute("aria-hidden", "true");
          w.append(st);
          wyjdz(st, kier, d, 3);
        }
        if (q) wejdz(nn, kier, d, 3);
        f.append(w);
      });
    } else {
      /* słowa: wspólny początek i koniec zostają, zmienione słowo gaśnie w rozmyciu, nowe wyostrza się w tym samym miejscu */
      const x = (s || "").split(/(\s+)/),
        y = t.split(/(\s+)/);
      let pp = 0,
        q = 0;
      while (pp < x.length && pp < y.length && x[pp] === y[pp]) pp++;
      while (q < x.length - pp && q < y.length - pp && x[x.length - 1 - q] === y[y.length - 1 - q]) q++;
      f.append(y.slice(0, pp).join(""));
      const [l, c, r] = brzeg(y.slice(pp, y.length - q).join("")),
        [, so] = brzeg(x.slice(pp, x.length - q).join(""));
      f.append(l);
      const w = span("zt-c", ""),
        nn = span("zt-t", c);
      w.append(nn);
      const d = d0 + k++ * 42;
      if (so) {
        const st = span("zt-o", so);
        st.setAttribute("aria-hidden", "true");
        w.append(st);
        anim.push(st.animate([{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(6px)" }], { duration: 260, delay: d, easing: OUT, fill: "forwards" }));
      }
      if (c) anim.push(nn.animate([{ opacity: 0, filter: "blur(6px)" }, { opacity: 1, filter: "blur(0)" }], { duration: 520, delay: d + 60, easing: OUT, fill: "backwards" }));
      f.append(w, r, y.slice(y.length - q).join(""));
    }
  });
  el.replaceChildren(f);
  p.anim = anim;
  Promise.all(anim.map((a) => a.finished)).then(
    () => koniec(el, my, nowy),
    () => {},
  );
}
