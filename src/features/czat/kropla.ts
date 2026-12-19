import { clamp, czyDotyk, mix } from "@/lib/ruch";
import { dodajBlask } from "@/lib/blask";

/*
 * Kropla czatu (rozpiska, czat.js): jasne szkło z tego samego materiału co lupa (tafla, mróz, załamanie przy brzegu,
 * krawędź z tęczą, blask, cień). W spoczynku jest idealnie okrągła i tej samej wielkości co lupa (62 px). Pięć małych
 * kropel wypływa z niej tylko pod kursorem oraz w chwili otwierania i zamykania okna, potem wtapia się z powrotem. Kształt to pole kropel liczone co klatkę na siatce 51 x 51 (co 2 px w polu 100 x 100),
 * kontur z marching squares, wygładzony krzywymi Catmull-Rom.
 *
 * Stany: hover (kursor wypuszcza krople), mysli (asystent myśli: znak obraca się powoli, kształt zostaje okrągły),
 * otw (okno otwarte; krople płyną tylko w trakcie zmiany), puls (krótkie tchnienie przy nowej wiadomości).
 * Spoczynek: dokładne koło i żadnej pracy (pętla stoi); światło na szkle dalej idzie za kursorem i przewijaniem (Blask).
 * prefers-reduced-motion: kształt rysowany tylko przy zmianie stanu, bez ruchu.
 * Czyste funkcje DOM (bez Reacta): komponent woła uruchomKrople() po zamontowaniu i zniszcz() przy odmontowaniu.
 */
const KN = 50,
  KP = KN + 1,
  KS = 100 / KN,
  PROG = 0.2,
  ZASIEG = 1 / Math.sqrt(1 - Math.cbrt(PROG)); /* jądro (1 - d²/R²)³: pojedyncza kropla ma na progu dokładnie swój promień */

/* [promień, miejsce w pierścieniu, błądzenie: zasięg, tempo, faza, orbita: zasięg, tempo, faza] */
const KROPLE: readonly (readonly number[])[] = [
  [6.8, 0, 0.42, 0.21, 0, 5, 0.29, 0.4],
  [5.4, 0.2, 0.38, 0.27, 1.9, 5.8, 0.23, 2.6],
  [6.2, -0.15, 0.45, 0.17, 3.7, 4.6, 0.34, 4.1],
  [4.6, 0.25, 0.36, 0.31, 5.1, 6.2, 0.26, 1.7],
  [5.8, -0.1, 0.4, 0.24, 2.8, 5.2, 0.2, 5.3],
];
/** promień w spoczynku: jak lupa obok przycisku kontaktu (62 px) */
const R0 = 31;
const KOLO = `M${50 - R0} 50a${R0} ${R0} 0 1 1 ${2 * R0} 0a${R0} ${R0} 0 1 1 ${-2 * R0} 0Z`;
const KREG = (2 * Math.PI) / KROPLE.length;
const NS = "http://www.w3.org/2000/svg";

export type StanKropli = "hover" | "mysli" | "otw" | "puls";
export type ElementyKropli = {
  /** pole 100 x 100 (span .cz-sz): dostaje zmienne światła --bx, --by, --bi */
  pole: HTMLElement;
  tafla: HTMLElement;
  blask: HTMLElement;
  /** ścieżki kształtu: cień, przycięcie ramki, krawędź, rant z tęczą */
  sciezki: SVGPathElement[];
  gradient: SVGLinearGradientElement | null;
};
export type Kropla = {
  ustaw(k: StanKropli, v: number): void;
  puls(): void;
  wlacz(v: boolean): void;
  zniszcz(): void;
};

/* ---------- załamanie: jak w lupie, tylko promieniowe (Chrome i Edge na komputerze) ---------- */
let mapa = "";
let defs: SVGSVGElement | null = null;
function czyZalamanie(): boolean {
  return !czyDotyk() && CSS.supports("backdrop-filter", "url(#a)") && /Chrome\//.test(navigator.userAgent);
}
function mapaKropli(): string {
  if (mapa) return mapa;
  const W = 50,
    c = document.createElement("canvas");
  c.width = c.height = W;
  /* płótno w zwykłej pamięci: toDataURL bez czekania na kartę graficzną */
  const x = c.getContext("2d", { willReadFrequently: true });
  if (!x) return "";
  const im = x.createImageData(W, W),
    D = im.data;
  for (let j = 0; j < W; j++)
    for (let i = 0; i < W; i++) {
      const px = (i + 0.5) * 2 - 50,
        py = (j + 0.5) * 2 - 50,
        r = Math.hypot(px, py) || 1,
        nx = px / r,
        ny = py / r,
        t = clamp(1 - (R0 - r) / 26),
        a = r <= R0 ? t * t * t : 1 - 0.5 * clamp((r - R0) / 15),
        o = (j * W + i) * 4;
      D[o] = 127.5 - nx * a * 127;
      D[o + 1] = 127.5 - ny * a * 127;
      D[o + 2] = 128;
      D[o + 3] = 255;
    }
  x.putImageData(im, 0, 0);
  return (mapa = c.toDataURL());
}
function filtrZalamania(id: string): SVGFilterElement | null {
  if (!czyZalamanie()) return null;
  if (!defs || !defs.isConnected) {
    defs = document.createElementNS(NS, "svg");
    defs.setAttribute("width", "0");
    defs.setAttribute("height", "0");
    defs.setAttribute("aria-hidden", "true");
    defs.style.position = "absolute";
    defs.style.pointerEvents = "none";
    document.body.append(defs);
  }
  const f = document.createElementNS(NS, "filter");
  const rzad = (i: number) => [0, 1, 2].map((j) => [0, 1, 2, 3, 4].map((q) => (j === i && q === i ? 1 : 0)).join(" ")).join(" ") + " 0 0 0 1 0";
  f.id = id;
  const atr: Record<string, string> = {
    x: "0",
    y: "0",
    width: "100",
    height: "100",
    filterUnits: "userSpaceOnUse",
    primitiveUnits: "userSpaceOnUse",
    "color-interpolation-filters": "sRGB",
  };
  for (const [a, v] of Object.entries(atr)) f.setAttribute(a, v);
  f.innerHTML =
    `<feImage href="${mapaKropli()}" x="0" y="0" width="100" height="100" preserveAspectRatio="none" result="map"/><feGaussianBlur in="SourceGraphic" stdDeviation="5" result="soft"/>` +
    [0.92, 1, 1.08]
      .map(
        (k, i) =>
          `<feDisplacementMap in="soft" in2="map" scale="${(49.4 * k).toFixed(1)}" xChannelSelector="R" yChannelSelector="G" result="d${i}"/><feColorMatrix in="d${i}" values="${rzad(i)}" result="c${i}"/>`,
      )
      .join("") +
    '<feBlend in="c0" in2="c1" mode="screen" result="c01"/><feBlend in="c01" in2="c2" mode="screen" result="all"/><feColorMatrix in="all" type="saturate" values="1.2"/>';
  defs.append(f);
  return f;
}

let nr = 0;

/**
 * Uruchamia kroplę. ikony() zwraca znaki (svg .cz-ik), które obracają się, gdy asystent myśli;
 * ostatnie dziecko znaku (iskra) pulsuje.
 */
export function uruchomKrople(el: ElementyKropli, ikony: () => Iterable<SVGElement>, mniejRuchu: boolean): Kropla {
  const RED = mniejRuchu;
  const filtr = filtrZalamania(`czk${++nr}`);
  if (filtr) el.tafla.style.backdropFilter = `url(#${filtr.id})`;
  const odpiszBlask = dodajBlask(el.pole, el.gradient);

  const cel: Record<StanKropli, number> = { hover: 0, mysli: 0, otw: 0, puls: 0 };
  const cur: Record<StanKropli, number> = { ...cel };
  const kule = new Float32Array((KROPLE.length + 1) * 3);
  const E = 2 * KP * KP,
    V = new Float32Array(KP * KP),
    EX = new Float32Array(E),
    EY = new Float32Array(E),
    N1 = new Int32Array(E),
    N2 = new Int32Array(E),
    BY = new Uint32Array(E),
    BYL = new Uint32Array(E),
    dot: number[] = [];
  const ostatnie = new WeakMap<Element, string>();
  let th = 0,
    kat = 0,
    przebieg = 0,
    last = 0,
    raf = 0,
    wl = true,
    plyn = 0,
    zmiana = 0,
    dPop = "";
  const t0 = performance.now();

  /* gdzie są krople: w spoczynku schowane w środku, kursor i zmiana okna wypuszczają je na pierścień (plyn 0..1) */
  const uloz = (t: number, dt: number) => {
    for (const k of Object.keys(cel) as StanKropli[]) {
      cur[k] = RED ? cel[k] : cur[k] + (cel[k] - cur[k]) * (1 - Math.exp(-dt * (k === "puls" ? 3.2 : k === "mysli" ? 2.6 : 6)));
    }
    for (const k of Object.keys(cel) as StanKropli[]) if (Math.abs(cel[k] - cur[k]) < 0.003) cur[k] = cel[k];
    if (RED) cur.puls = 0;
    const h = cur.hover,
      m = cur.mysli,
      o = cur.otw,
      p = cur.puls;
    /* okno się otwiera albo zamyka: krople wypływają na chwilę i wracają, także gdy okno zostaje otwarte */
    const zm = Math.min(1, Math.abs(cel.otw - o) / 0.2);
    zmiana += (zm - zmiana) * (1 - Math.exp(-dt * (zm > zmiana ? 14 : 5)));
    if (zm === 0 && zmiana < 0.003) zmiana = 0;
    plyn = RED ? 0 : Math.max(h, zmiana);
    const z = plyn * plyn * (3 - 2 * plyn);
    if (!RED) th += dt * (0.06 + 0.5 * z);
    const Rb = mix(R0, 26, z) * (1 + 0.05 * p);
    kule[0] = kule[1] = 50;
    kule[2] = (Rb * ZASIEG) ** 2;
    KROPLE.forEach(([r, j, A, w, f, B, w2, f2], i) => {
      const a = th + i * KREG + j + A * Math.sin(w * t + f),
        rho = mix(12, 31.5 + B * Math.sin(w2 * t + f2), z),
        rr = r * 1.08 * z,
        q = (i + 1) * 3;
      kule[q] = 50 + Math.cos(a) * rho;
      kule[q + 1] = 50 + Math.sin(a) * rho;
      kule[q + 2] = (rr * ZASIEG) ** 2;
    });
    /* znak obraca się powoli, kiedy asystent myśli, a potem dojeżdża do pełnego obrotu, bez skoku */
    if (!RED) {
      const TAU = 2 * Math.PI,
        zost = Math.ceil(kat / TAU - 1e-6) * TAU - kat;
      if (m > 0.01) kat += dt * 1.25 * m;
      else if (zost > 1e-3) kat += Math.min(zost, dt * Math.min(1.8, 0.2 + zost * 2.2));
      else kat = 0;
      const s = 1 - 0.42 * m * (0.5 + 0.5 * Math.sin(t * 4.6)),
        rot = m <= 0.01 && zost <= 1e-3 ? "" : `${kat.toFixed(3)}rad`,
        sk = s > 0.999 ? "" : `scale(${s.toFixed(3)})`;
      for (const ik of ikony()) {
        if (ostatnie.get(ik) !== rot) {
          ostatnie.set(ik, rot);
          ik.style.rotate = rot;
        }
        const sp = ik.lastElementChild as SVGElement | null;
        if (sp && ostatnie.get(sp) !== sk) {
          ostatnie.set(sp, sk);
          sp.style.transform = sk;
        }
      }
    }
  };

  /* każda kropla liczy tylko swój kwadrat siatki (poza zasięgiem jądro i tak jest zerem) */
  const pole = () => {
    V.fill(0);
    for (let k = 0; k < kule.length; k += 3) {
      const cx = kule[k],
        cy = kule[k + 1],
        r2 = kule[k + 2],
        R = Math.sqrt(r2),
        i0 = Math.max(0, Math.floor((cx - R) / KS)),
        i1 = Math.min(KN, Math.ceil((cx + R) / KS)),
        j0 = Math.max(0, Math.floor((cy - R) / KS)),
        j1 = Math.min(KN, Math.ceil((cy + R) / KS));
      for (let j = j0; j <= j1; j++) {
        const dy = j * KS - cy,
          dy2 = dy * dy,
          w = j * KP;
        for (let i = i0; i <= i1; i++) {
          const dx = i * KS - cx,
            q = (dx * dx + dy2) / r2;
          if (q < 1) {
            const u = 1 - q;
            V[w + i] += u * u * u;
          }
        }
      }
    }
  };
  const punkt = (e: number) => {
    if (BY[e] === przebieg) return;
    BY[e] = przebieg;
    dot.push(e);
    N1[e] = N2[e] = -1;
    const p = e >> 1,
      i = p % KP,
      j = (p / KP) | 0,
      a = V[p],
      b = e & 1 ? V[p + KP] : V[p + 1],
      t = (PROG - a) / (b - a);
    if (e & 1) {
      EX[e] = i * KS;
      EY[e] = (j + t) * KS;
    } else {
      EX[e] = (i + t) * KS;
      EY[e] = j * KS;
    }
  };
  const lacz = (a: number, b: number) => {
    punkt(a);
    punkt(b);
    if (N1[a] < 0) N1[a] = b;
    else N2[a] = b;
    if (N1[b] < 0) N1[b] = a;
    else N2[b] = a;
  };
  const r1 = (v: number) => Math.round(v * 10) / 10;
  /* zamknięta pętla punktów: jedno wygładzenie, przerzedzenie do ~3 px i krzywe Catmull-Rom */
  const krzywa = (L: number[]) => {
    const n = L.length >> 1,
      X: number[] = [],
      Y: number[] = [];
    for (let k = 0; k < n; k++) {
      const a = (k + n - 1) % n,
        b = (k + 1) % n,
        x = (L[2 * a] + 2 * L[2 * k] + L[2 * b]) / 4,
        y = (L[2 * a + 1] + 2 * L[2 * k + 1] + L[2 * b + 1]) / 4;
      if (!X.length || (x - X[X.length - 1]) ** 2 + (y - Y[Y.length - 1]) ** 2 > 9) {
        X.push(x);
        Y.push(y);
      }
    }
    const m = X.length;
    if (m < 4) return "";
    let s = `M${r1(X[0])} ${r1(Y[0])}`;
    for (let k = 0; k < m; k++) {
      const a = (k + m - 1) % m,
        b = (k + 1) % m,
        c = (k + 2) % m;
      s += `C${r1(X[k] + (X[b] - X[a]) / 6)} ${r1(Y[k] + (Y[b] - Y[a]) / 6)} ${r1(X[b] - (X[c] - X[k]) / 6)} ${r1(Y[b] - (Y[c] - Y[k]) / 6)} ${r1(X[b])} ${r1(Y[b])}`;
    }
    return s + "Z";
  };
  const kontur = () => {
    przebieg++;
    dot.length = 0;
    for (let j = 0; j < KN; j++)
      for (let i = 0; i < KN; i++) {
        const p = j * KP + i,
          v0 = V[p],
          v1 = V[p + 1],
          v2 = V[p + KP + 1],
          v3 = V[p + KP],
          c = Number(v0 > PROG) | (Number(v1 > PROG) << 1) | (Number(v2 > PROG) << 2) | (Number(v3 > PROG) << 3);
        if (c === 0 || c === 15) continue;
        const T = 2 * p,
          R = 2 * (p + 1) + 1,
          B = 2 * (p + KP),
          L = 2 * p + 1,
          sr = (v0 + v1 + v2 + v3) / 4 > PROG;
        switch (c) {
          case 1:
          case 14:
            lacz(L, T);
            break;
          case 2:
          case 13:
            lacz(T, R);
            break;
          case 3:
          case 12:
            lacz(L, R);
            break;
          case 4:
          case 11:
            lacz(R, B);
            break;
          case 6:
          case 9:
            lacz(T, B);
            break;
          case 7:
          case 8:
            lacz(L, B);
            break;
          case 5:
            if (sr) {
              lacz(T, R);
              lacz(L, B);
            } else {
              lacz(L, T);
              lacz(R, B);
            }
            break;
          case 10:
            if (sr) {
              lacz(L, T);
              lacz(R, B);
            } else {
              lacz(T, R);
              lacz(L, B);
            }
            break;
        }
      }
    let d = "";
    for (const e of dot) {
      if (BYL[e] === przebieg) continue;
      const L: number[] = [];
      let prev = -1,
        c = e,
        n = 0;
      while (c >= 0 && BYL[c] !== przebieg && n++ < 3000) {
        BYL[c] = przebieg;
        L.push(EX[c], EY[c]);
        const nx = N1[c] !== prev ? N1[c] : N2[c];
        prev = c;
        c = nx;
      }
      if (L.length >= 8) d += krzywa(L);
    }
    return d;
  };
  const rysuj = (n: number) => {
    const t = RED ? 0 : (n - t0) / 1000,
      dt = last ? Math.min(0.05, (n - last) / 1000) : 0.016;
    last = n;
    uloz(t, dt);
    let d = KOLO;
    if (plyn > 0.001 || cur.puls > 0) {
      pole();
      d = kontur();
    }
    if (d && d !== dPop) {
      dPop = d;
      for (const p of el.sciezki) p.setAttribute("d", d);
      el.tafla.style.clipPath = el.blask.style.clipPath = `path("${d}")`;
    }
  };
  /* spoczynek: nic się nie zmienia i znak dojechał do pełnego obrotu, więc pętla staje do następnej zmiany stanu */
  const spokoj = () => cel.mysli === 0 && cur.hover === 0 && plyn === 0 && kat === 0 && (Object.keys(cel) as StanKropli[]).every((k) => cur[k] === cel[k]);
  const petla = (n: number) => {
    raf = 0;
    if (!wl || document.hidden) return;
    rysuj(n);
    if (!RED && !spokoj()) raf = requestAnimationFrame(petla);
    else last = 0;
  };
  const budz = () => {
    if (!raf && wl) raf = requestAnimationFrame(petla);
  };
  const widocznosc = () => {
    if (!document.hidden) {
      last = 0;
      budz();
    }
  };
  document.addEventListener("visibilitychange", widocznosc);
  rysuj(performance.now());
  budz();

  return {
    ustaw(k, v) {
      cel[k] = v;
      budz();
    },
    puls() {
      if (!RED) cur.puls = 1;
      budz();
    },
    wlacz(v) {
      if (v === wl) return;
      wl = v;
      if (v) {
        last = 0;
        budz();
      } else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    zniszcz() {
      wl = false;
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", widocznosc);
      odpiszBlask();
      filtr?.remove();
    },
  };
}
