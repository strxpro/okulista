"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { clamp } from "@/lib/ruch";
import { dataPl } from "@/lib/czas";
import { niceMax, sciezka, type DzienStat } from "../dane-zdalne";
import { mniej, OUT, RAMPA } from "../ruch";
import { dlugi, fmt, krotkiDzien, odm, p2, wielka } from "../wspolne";

/*
 * Wykres liniowy odwiedzin (czysty SVG): gładka krzywa bez przestrzeleń, delikatne pole pod nią, siatka z ładnymi
 * liczbami, kursor z dymkiem po najechaniu (mysz i palec). Kolory z tokenów panelu, bez zieleni i czerwieni.
 */
const P = { l: 44, r: 14, t: 16, b: 30 };

export function WykresLinia({ dni, wys = 220, druga = false, etykieta }: { dni: DzienStat[]; wys?: number; druga?: boolean; etykieta: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const dymek = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(0);
  const [i, setI] = useState<number | null>(null);
  const id = useId().replace(/:/g, "");
  const rysowano = useRef<string>("");

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let t = 0,
      pierwszy = true;
    const ro = new ResizeObserver(() => {
      if (pierwszy) {
        pierwszy = false;
        setW(el.clientWidth);
        return;
      }
      clearTimeout(t);
      t = window.setTimeout(() => setW((w) => (Math.abs(w - el.clientWidth) > 4 ? el.clientWidth : w)), 120);
    });
    ro.observe(el);
    return () => {
      clearTimeout(t);
      ro.disconnect();
    };
  }, []);

  const Wd = Math.max(240, W),
    H = wys,
    n = dni.length;
  const X = (k: number) => P.l + (Wd - P.l - P.r) * (n > 1 ? k / (n - 1) : 0.5);
  const max = niceMax(Math.max(1, ...dni.map((d) => d.odwiedziny)) * 1.08);
  const Y = (v: number) => P.t + (H - P.t - P.b) * (1 - v / max);
  const p1 = dni.map((d, k): [number, number] => [X(k), Y(d.odwiedziny)]),
    p2_ = dni.map((d, k): [number, number] => [X(k), Y(d.unikalni)]);
  const l1 = sciezka(p1),
    l2 = sciezka(p2_),
    dol = H - P.b;
  const krok = Math.max(1, Math.ceil(n / Math.max(1, Math.floor((Wd - P.l - P.r) / 64))));
  const dataTxt = (k: string) => {
    const d = dataPl(k);
    return n <= 7 ? krotkiDzien(k) : `${d.getDate()}.${p2(d.getMonth() + 1)}`;
  };

  /* linie rysują się na rampie przy nowych danych (nie przy zmianie szerokości) */
  const podpis = dni.map((d) => d.odwiedziny).join(",");
  useEffect(() => {
    if (!W || rysowano.current === podpis) return;
    rysowano.current = podpis;
    const s = svg.current;
    if (!s || mniej()) return;
    s.querySelectorAll(".pn-l1,.pn-l2").forEach((p, k) => p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 1100, delay: k * 90, easing: RAMPA, fill: "backwards" }));
    s.querySelector(".pn-pole-w")?.animate(
      [
        { opacity: 0, transform: "translateY(14px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 900, delay: 260, easing: OUT, fill: "backwards" },
    );
  }, [W, podpis]);

  /* dymek nad punktem, nigdy poza wykresem */
  useLayoutEffect(() => {
    const d = dymek.current;
    if (!d || i === null || !dni[i]) return;
    const x = X(i),
      w = d.offsetWidth;
    d.style.transform = `translate(${clamp(x - w / 2, 0, Wd - w)}px,${Math.max(0, Y(dni[i].odwiedziny) - d.offsetHeight - 16)}px)`;
  });

  const ruch = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(),
      x = e.clientX - r.left;
    setI(clamp(Math.round((x - P.l) / ((Wd - P.l - P.r) / Math.max(1, n - 1))), 0, n - 1));
  };
  const d = i !== null ? dni[i] : null;

  return (
    <div ref={ref} className="pn-wyk" role="img" aria-label={etykieta}>
      {W > 0 && n > 0 && (
        <svg ref={svg} width={Wd} height={H} viewBox={`0 0 ${Wd} ${H}`} aria-hidden="true" onPointerMove={ruch} onPointerLeave={() => setI(null)}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: "var(--pn-w1)", stopOpacity: 0.28 }} />
              <stop offset="1" style={{ stopColor: "var(--pn-w1)", stopOpacity: 0 }} />
            </linearGradient>
          </defs>
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <g className="pn-siatka" key={f}>
              <line x1={P.l} x2={Wd - P.r} y1={Y(max * f).toFixed(1)} y2={Y(max * f).toFixed(1)} />
              <text x={P.l - 10} y={(Y(max * f) + 4).toFixed(1)} textAnchor="end">
                {fmt(max * f)}
              </text>
            </g>
          ))}
          {dni.map((x, k) =>
            k % krok === 0 || k === n - 1 ? (
              <text key={x.data} className="pn-os-x" x={X(k).toFixed(1)} y={H - 8} textAnchor={k === 0 ? "start" : k === n - 1 ? "end" : "middle"}>
                {dataTxt(x.data)}
              </text>
            ) : null,
          )}
          <path className="pn-pole-w" d={`${l1}L${X(n - 1).toFixed(1)},${dol}L${X(0).toFixed(1)},${dol}Z`} fill={`url(#${id})`} />
          {druga && <path className="pn-l2" d={l2} pathLength={1} />}
          <path className="pn-l1" d={l1} pathLength={1} />
          <g className="pn-kursor" opacity={d ? 1 : 0}>
            {d && (
              <>
                <line x1={X(i!)} x2={X(i!)} y1={P.t} y2={dol} />
                <circle className="c1" r={5} cx={X(i!)} cy={Y(d.odwiedziny)} />
                {druga && <circle className="c2" r={4} cx={X(i!)} cy={Y(d.unikalni)} />}
              </>
            )}
          </g>
        </svg>
      )}
      {d && (
        <div className="pn-dymek" ref={dymek}>
          <b>{wielka(dlugi(d.data))}</b>
          <span>
            <i className="l1" />
            {fmt(d.odwiedziny)} odwiedzin
          </span>
          {d.unikalni > 0 && (
            <span>
              <i className="l2" />
              {fmt(d.unikalni)} unikalnych
            </span>
          )}
          {d.zapytania > 0 && (
            <span>
              {fmt(d.zapytania)} {odm(d.zapytania, "zapytanie", "zapytania", "zapytań")}, {fmt(d.rezerwacje)} {odm(d.rezerwacje, "rezerwacja", "rezerwacje", "rezerwacji")}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
