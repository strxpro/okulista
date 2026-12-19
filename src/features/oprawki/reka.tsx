"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { bezKlatki, okno, wKlatce, type Zadanie } from "@/lib/klatka";
import { clamp, czyMniejRuchu, EXPO, expoOut, mix, ss } from "@/lib/ruch";
import { CZEKA, nowaPoza, plan, poza, widziana, zapamietaj, type Plan } from "./reka-ruch";
import type { SiatkaSzkla } from "./siatka-gl";

/*
 * Podpowiedź na szklanej siatce (choreografia w reka-ruch.ts). Rusza, gdy siatka stoi na ekranie co najmniej 3 s bez dotyku,
 * przewijania, ruchu myszy i kliknięć, nic nad nią nie jest otwarte, a nikt jej jeszcze sam nie przesuwał; raz na wizytę.
 * Dotknięcie, przewinięcie, kółko, ruch myszy, klik albo klawisz w dowolnej chwili: dłoń gaśnie w 160 ms, a gest idzie już do siatki
 * (nakładka nie łapie wskaźnika, siatkę oddajemy w fazie przechwytywania, zanim zdarzenie do niej dojdzie).
 * Elementy istnieją tylko na czas pokazu; ruch wyłącznie transform i opacity, pętla we wspólnej klatce (lib/klatka.ts).
 */
type Props = { siatka: RefObject<SiatkaSzkla | null>; wlaczona: boolean };

/* coś leży nad siatką: podgląd, lupa, arkusz filtrów, czat na telefonie (html.stop), menu, czat, panel filtrów */
const cosOtwarte = () => document.documentElement.classList.contains("stop") || !!document.querySelector(".tabs.open,.cz.otwarte,.op-chipy[data-f='panel'],.pw-mgla.on");
const ZDARZENIA = ["scroll", "wheel", "touchstart", "pointerdown", "keydown"] as const;
/* kąt dłoni: palec idzie w lewo w górę, dłoń z prawego dołu (praworęczny), strzałka w dół zostaje widoczna obok palca */
const KAT = -38;
const KIERUNKI = [-90, 0, 90, 180];
const OSIE: [number, number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

export function Reka({ siatka, wlaczona }: Props) {
  const [pokaz, setPokaz] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const uruchom = useRef<((el: HTMLDivElement) => void) | null>(null);

  useEffect(() => {
    const sz = siatka.current,
      c = sz?.canvas;
    if (!wlaczona || !sz || !c || widziana()) return;
    let widac = false,
      ost = performance.now(),
      zegar = 0,
      trwa = false,
      zyje = true,
      zgas: (() => void) | null = null;
    const nastaw = (ms: number) => {
      window.clearTimeout(zegar);
      if (zyje) zegar = window.setTimeout(sprawdz, ms);
    };
    function sprawdz() {
      if (!zyje || !widac || trwa || !sz) return;
      if (widziana() || sz.przesuwana) {
        zapamietaj();
        return sprzataj();
      }
      const zostalo = CZEKA - (performance.now() - ost);
      if (zostalo > 0) return nastaw(zostalo + 20);
      if (document.hidden || cosOtwarte() || !sz.stoi) return nastaw(700);
      trwa = true;
      setPokaz((n) => n + 1);
    }
    /* każdy ruch człowieka liczy 3 s od nowa, a w trakcie pokazu go przerywa */
    const ruch = () => {
      ost = performance.now();
      if (trwa) zgas?.();
      else if (widac) nastaw(CZEKA + 20);
    };
    /* mysz też jest ruchem: kto wodzi nią po siatce, ten ją ogląda i dłoń by mu przeszkadzała. Liczy się przesunięcie
       o kilka pikseli (przeglądarka wysyła też ruch bez przesunięcia, gdy treść pod stojącą myszą się zmienia) */
    let mx = NaN,
      my = NaN;
    const mysz = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const pierwszy = Number.isNaN(mx);
      if (!pierwszy && Math.abs(e.clientX - mx) + Math.abs(e.clientY - my) < 6) return;
      mx = e.clientX;
      my = e.clientY;
      if (!pierwszy) ruch();
    };
    const io = new IntersectionObserver(
      (es) => {
        const e = es[es.length - 1],
          okH = e.rootBounds?.height || innerHeight;
        widac = e.isIntersecting && (e.intersectionRatio >= 0.7 || e.intersectionRect.height >= 0.75 * okH);
        if (widac) {
          ost = Math.max(ost, performance.now());
          if (!trwa) nastaw(CZEKA + 20);
        } else {
          window.clearTimeout(zegar);
          if (trwa) zgas?.();
        }
      },
      { threshold: [0, 0.35, 0.5, 0.7, 0.85, 1] },
    );
    io.observe(c);
    for (const n of ZDARZENIA) addEventListener(n, ruch, { capture: true, passive: true });
    addEventListener("pointermove", mysz, { capture: true, passive: true });
    const ukryta = () => {
      if (document.hidden) ruch();
    };
    document.addEventListener("visibilitychange", ukryta);

    uruchom.current = (el) => {
      const q = (s: string) => el.querySelector<HTMLElement>(s)!,
        tarcza = q(".op-reka-tarcza"),
        fala = q(".op-reka-fala"),
        dlon = q(".op-reka-dlon"),
        cien = q(".op-reka-cien"),
        strz = Array.from(el.querySelectorAll<HTMLElement>(".op-reka-s")),
        trz = Array.from(el.querySelectorAll<HTMLElement>(".op-reka-t")),
        mniej = czyMniejRuchu(),
        P = nowaPoza(),
        akt = [0, 0, 0, 0];
      let pl: Plan | null = null,
        t0 = 0,
        dotyk = false,
        zapisana = false,
        gasnie = false,
        px = 0,
        py = 0,
        pt = 0,
        vx = 0,
        vy = 0,
        lean = 0,
        fx = 0,
        fy = 0;
      const koniec = () => {
        trwa = false;
        zgas = null;
        setPokaz(0);
        if (widziana()) sprzataj();
        else if (widac) nastaw(CZEKA + 20);
      };
      const zad: Zadanie = {
        czytaj: (t) => {
          if (!pl) {
            /* pierwsza klatka: gdzie jest widoczna część sceny (jeden pomiar na czystym układzie) */
            const r = sz.canvas.getBoundingClientRect(),
              { w, h } = sz.wymiary,
              vh = okno().h;
            pl = plan(w, clamp(-r.top, 0, h), clamp(vh - r.top, 0, h), mniej);
            t0 = t;
          }
          const ms = t - t0;
          poza(ms, pl, P);
          if (!zapisana && ms > (mniej ? 450 : 620)) {
            zapisana = true;
            zapamietaj();
          }
          /* siatka jedzie z palcem: ta sama chwila co dłoń, zanim siatka narysuje tę klatkę (jej faza pisz) */
          if (P.dotyk) {
            if (!dotyk) {
              dotyk = true;
              fx = P.x;
              fy = P.y;
              sz.rekaDotyk(P.x, P.y, t);
            } else sz.rekaRuch(P.x, P.y, t);
          } else if (dotyk) {
            dotyk = false;
            sz.rekaPusc(t);
          }
          /* prędkość palca (px/ms, wygładzona): ożywia strzałkę w kierunku ruchu i lekko przechyla dłoń */
          const dt = pt ? clamp(t - pt, 1, 50) : 16,
            k = 1 - Math.exp(-dt / 60);
          if (pt) {
            vx += ((P.x - px) / dt - vx) * k;
            vy += ((P.y - py) / dt - vy) * k;
          }
          px = P.x;
          py = P.y;
          pt = t;
          const vmax = pl.A * 0.0021,
            ka = 1 - Math.exp(-dt / 70);
          for (let i = 0; i < 4; i++) akt[i] += (clamp((vx * OSIE[i][0] + vy * OSIE[i][1]) / vmax) - akt[i]) * ka;
          lean += (clamp(vx * 16, -4, 4) - lean) * k;
        },
        pisz: () => {
          if (!pl) return;
          /* nad siatką coś się otworzyło samo (resztę otwiera dotyk albo klik, a te już gaszą) */
          if (document.documentElement.classList.contains("stop")) return zgas?.();
          const K = pl.k,
            { x, y } = P,
            at = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
          if (t0 && !el.style.getPropertyValue("--k")) el.style.setProperty("--k", String(K));
          tarcza.style.opacity = P.tarcza.toFixed(3);
          tarcza.style.transform = `${at} scale(${P.tarczaS.toFixed(3)})`;
          if (P.fala >= 0) {
            const f = P.fala;
            fala.style.opacity = (0.55 * (1 - f) ** 1.6).toFixed(3);
            fala.style.transform = `translate3d(${fx.toFixed(1)}px,${fy.toFixed(1)}px,0) scale(${mix(0.3, 1.35, expoOut(f)).toFixed(3)})`;
          } else fala.style.opacity = "0";
          const r = 27 * K;
          for (let i = 0; i < 4; i++) {
            const e = P.wyj[i],
              a = mniej ? 0 : akt[i],
              rad = r * mix(0.3, 1, e) + 6 * K * a,
              obr = `${at} rotate(${KIERUNKI[i]}deg)`;
            strz[i].style.opacity = (clamp(e * 1.5) * (0.62 + 0.38 * a) * (mniej ? P.tarcza : 1)).toFixed(3);
            strz[i].style.transform = `${obr} translateX(${rad.toFixed(1)}px) scale(${(mix(0.5, 1, e) * (1 + 0.2 * a)).toFixed(3)})`;
            /* trzonek pojawia się dopiero, gdy ma już kilka px: krótki i blady zostawiał szarą kropkę przy szewronie */
            trz[i].style.opacity = (ss(0.12, 0.42, a) * clamp(e * 1.5)).toFixed(3);
            trz[i].style.transform = `${obr} translateX(${(rad - 2.5 * K).toFixed(1)}px) scaleX(${a.toFixed(3)})`;
          }
          const n = P.nacisk,
            obrot = `rotate(${(KAT + 3 * n + (mniej ? 0 : lean)).toFixed(2)}deg) scale(${(1.05 - 0.07 * n).toFixed(3)})`,
            /* cień: dłoń nad ekranem rzuca go dalej i słabiej, dociśnięta bliżej i mocniej */
            od = mix(12, 3.5, n) * K;
          dlon.style.opacity = P.dlon.toFixed(3);
          dlon.style.transform = `${at} ${obrot}`;
          cien.style.opacity = (P.dlon * mix(0.2, 0.34, n)).toFixed(3);
          cien.style.transform = `translate3d(${(x + od * 0.45).toFixed(1)}px,${(y + od).toFixed(1)}px,0) ${obrot}`;
          if (P.koniec) {
            sz.rekaWez(false);
            koniec();
          } else wKlatce(zad);
        },
      };
      zgas = () => {
        if (gasnie) return;
        gasnie = true;
        bezKlatki(zad);
        /* siatka staje tam, gdzie jest; palec człowieka, który właśnie dotknął, bierze ją od pierwszego piksela */
        sz.rekaWez(false);
        el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: EXPO, fill: "forwards" })
          .finished.catch(() => undefined)
          .then(koniec);
      };
      /* mniej ruchu: siatka nie jedzie, więc jej nie bierzemy */
      if (!mniej) sz.rekaWez(true);
      wKlatce(zad);
    };

    function sprzataj() {
      window.clearTimeout(zegar);
      io.disconnect();
      for (const n of ZDARZENIA) removeEventListener(n, ruch, { capture: true });
      removeEventListener("pointermove", mysz, { capture: true });
      document.removeEventListener("visibilitychange", ukryta);
    }
    return () => {
      zyje = false;
      sprzataj();
      uruchom.current = null;
      if (trwa) {
        zgas?.();
        setPokaz(0);
      }
    };
  }, [wlaczona, siatka]);

  useLayoutEffect(() => {
    if (pokaz && root.current) uruchom.current?.(root.current);
  }, [pokaz]);

  if (!pokaz) return null;
  return (
    <div ref={root} key={pokaz} className="op-reka" aria-hidden="true">
      <span className="op-reka-fala" />
      <span className="op-reka-tarcza" />
      {KIERUNKI.map((k) => (
        <span key={`t${k}`} className="op-reka-t" />
      ))}
      {KIERUNKI.map((k) => (
        <span key={`s${k}`} className="op-reka-s">
          <svg viewBox="0 0 12 12">
            <path d="M4.2 2.4 8 6 4.2 9.6" />
          </svg>
        </span>
      ))}
      {/* cień dłoni: rozmyty raz, przy rysowaniu warstwy; w ruchu zmienia się tylko jego przesunięcie i siła */}
      <span className="op-reka-cien">
        <svg viewBox="0 0 100 130">
          <defs>
            <filter id="op-reka-b" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="3.2" />
            </filter>
            <linearGradient id="op-reka-cm" gradientUnits="userSpaceOnUse" x1="0" y1="86" x2="0" y2="112">
              <stop offset="0" stopColor="#fff" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <mask id="op-reka-cn" maskUnits="userSpaceOnUse" x="-20" y="-20" width="140" height="170">
              <rect x="-20" y="-20" width="140" height="170" fill="url(#op-reka-cm)" />
            </mask>
          </defs>
          <g mask="url(#op-reka-cn)">
            <path d={OBRYS} filter="url(#op-reka-b)" />
          </g>
        </svg>
      </span>
      <span className="op-reka-dlon">
        <svg viewBox="0 0 100 130">
          <defs>
            <linearGradient id="op-reka-g" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fff" />
              <stop offset=".55" stopColor="#f7f4ef" />
              <stop offset="1" stopColor="#e9e3da" />
            </linearGradient>
            <linearGradient id="op-reka-m" gradientUnits="userSpaceOnUse" x1="0" y1="94" x2="0" y2="124">
              <stop offset="0" stopColor="#fff" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            {/* nadgarstek rozpływa się, zamiast kończyć się cięciem */}
            <mask id="op-reka-n" maskUnits="userSpaceOnUse" x="-10" y="-10" width="120" height="150">
              <rect x="-10" y="-10" width="120" height="150" fill="url(#op-reka-m)" />
            </mask>
          </defs>
          <g mask="url(#op-reka-n)">
            <path className="op-reka-obrys" d={OBRYS} fill="url(#op-reka-g)" />
            <path className="op-reka-linie" d={LINIE} />
          </g>
        </svg>
      </span>
    </div>
  );
}

/* prawa dłoń od grzbietu: palec wskazujący w górę, kciuk przy nim, trzy podwinięte palce na kłykciach */
const OBRYS =
  "M25.8 15.6C25.8 9.6 30.6 4.8 36.6 4.8C42.6 4.8 47.4 9.6 47.4 15.6L47.9 45.4C49 41.8 52.2 40 55.8 40.2C59.6 40.4 62.6 43.2 63 47.2C64.2 44.6 67 43.3 70.1 43.6C73.7 44 76.4 46.8 76.4 50.8C77.6 49 80 48.3 82.2 49.1C85.4 50.2 87 53.2 86.7 57C87.4 66.8 86.6 78 83.8 87.8C81.4 96 78.8 103 78.4 112L78.2 132L41.8 132L41.6 118.4C41.2 109.2 38.2 101.2 33.2 95.4C26.8 89.6 20.8 81.4 17.8 72C16 66 16.2 59.4 18.6 55.2C20.6 51.8 24 52 25.4 55C25.9 56.2 26 57.6 26 59Z";
/* paznokieć, zgięcie palca, przerwy między podwiniętymi palcami, fałd kciuka */
const LINIE =
  "M31 17C30.6 11.6 33.2 8.6 36.6 8.6C40 8.6 42.6 11.6 42.2 17M30.4 32.8C34 34.2 39.2 34.2 42.8 32.8M47.9 45.4C48.2 50 47.7 54.4 46.3 58.4M63 47.2C63.3 50.8 62.8 53.8 61.4 56.8M76.4 50.8C76.7 54 76.2 56.6 75 59M26 59C27 66.8 29.4 73.8 33.4 79.8M19.8 58.4C20.8 56 23 55.4 24.4 57";
