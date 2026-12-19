import { clamp, czyDotyk } from "./ruch";
import { squircle } from "./squircle";
import { dodajBlask } from "./blask";

/*
 * Mechanika szkła z rozpiski (glass() w core.js), rozdzielona od Reacta:
 * - kształt squircle dla tafli, blasku, cienia i ramki, przeliczany przy każdej zmianie rozmiaru,
 * - ramka z tęczą o stałym odsunięciu do środka (kreska 2 * --ring przycięta konturem),
 * - załamanie przy krawędzi (SVG feDisplacementMap), tylko Chrome i Edge na komputerze, tylko szkło nie-solid i nie za duże,
 *   reszta przeglądarek dostaje sam mróz (backdrop-filter blur), a dotyk tam, gdzie treść jedzie pod szkłem (globals.css),
 * - światło (Blask).
 * Komponent <WarstwySzkla/> woła podepnijSzklo() po zamontowaniu. Rodzic musi mieć klasę "glass".
 */
const NS = "http://www.w3.org/2000/svg";
let defs: SVGSVGElement | null = null;
let refrakcja: boolean | null = null;

function czyRefrakcja(): boolean {
  if (refrakcja == null) refrakcja = !czyDotyk() && CSS.supports("backdrop-filter", "url(#a)") && /Chrome\//.test(navigator.userAgent);
  return refrakcja;
}

function kontenerFiltrow(): SVGSVGElement {
  if (defs && defs.isConnected) return defs;
  defs = document.createElementNS(NS, "svg");
  defs.setAttribute("width", "0");
  defs.setAttribute("height", "0");
  defs.setAttribute("aria-hidden", "true");
  defs.style.position = "absolute";
  defs.style.pointerEvents = "none";
  document.body.append(defs);
  return defs;
}

/* Mapa załamania: szkło ugina obraz tylko przy krawędzi. */
const mapy = new Map<string, string>();
function mapaSoczewki(w: number, h: number, r: number, bezel: number): string {
  const klucz = [w, h, r, bezel.toFixed(1)].join();
  const byla = mapy.get(klucz);
  if (byla) return byla;
  const k = 0.5,
    W = Math.max(2, Math.round(w * k)),
    H = Math.max(2, Math.round(h * k)),
    c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  /* płótno w zwykłej pamięci: toDataURL z płótna w karcie graficznej czekał, aż karta skończy całą kolejkę (50 do 100 ms) */
  const x = c.getContext("2d", { willReadFrequently: true });
  if (!x) return "";
  const im = x.createImageData(W, H),
    D = im.data;
  r = Math.min(r * 1.15, w / 2, h / 2);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const px = (i + 0.5) / k - w / 2,
        py = (j + 0.5) / k - h / 2,
        qx = Math.abs(px) - w / 2 + r,
        qy = Math.abs(py) - h / 2 + r;
      let nx = 0,
        ny = 0,
        d: number;
      if (qx > 0 && qy > 0) {
        const l = Math.hypot(qx, qy);
        d = r - l;
        nx = (qx / l) * Math.sign(px);
        ny = (qy / l) * Math.sign(py);
      } else if (qx > qy) {
        d = r - qx;
        nx = Math.sign(px);
      } else {
        d = r - qy;
        ny = Math.sign(py);
      }
      const t = clamp(1 - d / bezel),
        a = t * t * t,
        o = (j * W + i) * 4;
      D[o] = 127.5 - nx * a * 127;
      D[o + 1] = 127.5 - ny * a * 127;
      D[o + 2] = 128;
      D[o + 3] = 255;
    }
  x.putImageData(im, 0, 0);
  const url = c.toDataURL();
  if (mapy.size > 60) mapy.clear();
  mapy.set(klucz, url);
  return url;
}

export type WarstwySzklaEl = {
  pane: HTMLElement;
  blask: HTMLElement;
  ring: SVGSVGElement;
  cien: SVGSVGElement;
};

export type OpcjeSzkla = {
  /** gładkość narożnika 0..1; domyślnie 0.6, a dla .tabs i .sw 0 (jak w rozpisce) */
  gladkosc?: number;
  /** wyłącz załamanie (np. dla bardzo dużych paneli) */
  bezRefrakcji?: boolean;
};

let licznik = 0;

/*
 * Jeden obserwator dla wszystkich szkieł: najpierw czyta wymiary wszystkich, potem zapisuje wszystkie kształty. Gdy każde
 * szkło mierzyło się osobno, przy starcie strony przeglądarka liczyła układ od nowa kilkadziesiąt razy (pół sekundy bez reakcji).
 */
type Pomiar = { W: number; H: number; r: number; t: number; mroz: number; ciezko: boolean };
const szkla = new Map<Element, { czytaj: () => Pomiar | null; pisz: (p: Pomiar) => void }>();
let obserwator: ResizeObserver | null = null;
function obserwuj(): ResizeObserver {
  return (obserwator ??= new ResizeObserver((es) => {
    const lista = es.flatMap((e) => szkla.get(e.target) ?? []),
      pomiary = lista.map((s) => s.czytaj());
    lista.forEach((s, i) => {
      const p = pomiary[i];
      if (p) s.pisz(p);
    });
  }));
}

/**
 * Podpina szkło do elementu el (z klasą glass). Zwraca funkcję sprzątającą.
 * Element w trakcie animacji rozmiaru może mieć atrybut data-ruch: wtedy kształt się przelicza, ale ciężka mapa
 * załamania czeka do końca ruchu.
 */
export function podepnijSzklo(el: HTMLElement, w: WarstwySzklaEl, o: OpcjeSzkla = {}): () => void {
  const id = "sz" + ++licznik;
  const solid = el.classList.contains("solid");
  const gladkosc = o.gladkosc ?? (el.matches(".tabs,.sw") ? 0 : 0.6);
  const clip = w.ring.querySelector("clipPath");
  const grad = w.ring.querySelector("linearGradient");
  const rim = w.ring.querySelector<SVGPathElement>(".rim");
  const edge = w.ring.querySelector<SVGPathElement>(".edge");
  if (clip) clip.id = id + "c";
  if (grad) grad.id = id + "s";
  rim?.setAttribute("stroke", `url(#${id}s)`);
  w.ring.querySelector("g")?.setAttribute("clip-path", `url(#${id}c)`);
  let klucz = "";
  let filtr: SVGFilterElement | null = null;

  const czytaj = (): Pomiar | null => {
    const W = el.offsetWidth,
      H = el.offsetHeight;
    if (!W || !H) return null;
    const cs = getComputedStyle(el);
    return {
      W,
      H,
      r: parseFloat(cs.getPropertyValue("--r")) || 28,
      t: parseFloat(cs.getPropertyValue("--ring")) || 1.5,
      mroz: parseFloat(cs.getPropertyValue("--frost")) || 2,
      ciezko: !el.hasAttribute("data-ruch"),
    };
  };
  const pisz = ({ W, H, r, t, mroz, ciezko }: Pomiar) => {
    const k = [W, H, r, t, ciezko].join();
    if (k === klucz) return;
    klucz = k;
    const d = squircle(W, H, r, gladkosc);
    w.pane.style.clipPath = w.blask.style.clipPath = `path("${d}")`;
    for (const s of [w.ring, w.cien]) {
      s.setAttribute("viewBox", `0 0 ${W} ${H}`);
      s.setAttribute("width", String(W));
      s.setAttribute("height", String(H));
    }
    w.ring.querySelectorAll("path").forEach((p) => p.setAttribute("d", d));
    w.cien.querySelector("path")?.setAttribute("d", d);
    if (rim) rim.style.strokeWidth = String(t * 2);
    if (edge) edge.style.strokeWidth = "1";
    el.setAttribute("data-sq", "");
    if (!o.bezRefrakcji && ciezko && !solid && czyRefrakcja() && W * H < 900000) {
      if (!filtr) {
        filtr = document.createElementNS(NS, "filter");
        filtr.id = id;
        kontenerFiltrow().append(filtr);
      }
      const atr: Record<string, string> = {
        x: "0",
        y: "0",
        width: String(W),
        height: String(H),
        filterUnits: "userSpaceOnUse",
        primitiveUnits: "userSpaceOnUse",
        "color-interpolation-filters": "sRGB",
      };
      for (const [a, v] of Object.entries(atr)) filtr.setAttribute(a, v);
      const bz = Math.min(W, H) * 0.42,
        sc = Math.min(96, bz * 1.9),
        rzad = (i: number) =>
          [0, 1, 2].map((j) => [0, 1, 2, 3, 4].map((q) => (j === i && q === i ? 1 : 0)).join(" ")).join(" ") + " 0 0 0 1 0";
      filtr.innerHTML =
        `<feImage href="${mapaSoczewki(W, H, r, bz)}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none" result="map"/>` +
        `<feGaussianBlur in="SourceGraphic" stdDeviation="${mroz}" result="soft"/>` +
        [0.92, 1, 1.08]
          .map(
            (m, i) =>
              `<feDisplacementMap in="soft" in2="map" scale="${sc * m}" xChannelSelector="R" yChannelSelector="G" result="d${i}"/>` +
              `<feColorMatrix in="d${i}" values="${rzad(i)}" result="c${i}"/>`,
          )
          .join("") +
        '<feBlend in="c0" in2="c1" mode="screen" result="c01"/><feBlend in="c01" in2="c2" mode="screen" result="all"/><feColorMatrix in="all" type="saturate" values="1.2"/>';
      w.pane.style.backdropFilter = `url(#${id})`;
    } else if (filtr && !ciezko) {
      /* w trakcie ruchu rozmiaru sam mróz tej samej siły: stara mapa łamała tylko dawny prostokąt, a przeliczana
         co klatkę na rosnącym szkle (lupa, czat) zabierała komputerowi klatki */
      w.pane.style.backdropFilter = `blur(${mroz}px) saturate(1.2)`;
    }
  };

  const dopasuj = () => {
    const p = czytaj();
    if (p) pisz(p);
  };
  /* pierwszy pomiar robi obserwator: w tej samej klatce, jeszcze przed malowaniem, razem z innymi szkłami */
  szkla.set(el, { czytaj, pisz });
  obserwuj().observe(el);
  /* koniec animacji rozmiaru: zdjęcie data-ruch przelicza mapę załamania. Nie obserwujemy "style",
     bo Blask pisze tam zmienne co klatkę. Zmiana --r w locie: przełącz data-ruch, żeby kształt się przeliczył. */
  const mo = new MutationObserver(() => dopasuj());
  mo.observe(el, { attributes: true, attributeFilter: ["data-ruch", "class"] });
  const odpisz = dodajBlask(el, grad);

  return () => {
    obserwator?.unobserve(el);
    szkla.delete(el);
    mo.disconnect();
    odpisz();
    filtr?.remove();
    el.removeAttribute("data-sq");
  };
}
