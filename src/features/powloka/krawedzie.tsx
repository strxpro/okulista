"use client";

import { useEffect, useRef } from "react";
import { bezKlatki, okno, przewiniecie, wKlatce, type Zadanie } from "@/lib/klatka";
import { clamp, czyDotyk } from "@/lib/ruch";

/*
 * Krawędzie ekranu (krawedzie() z ruch.js): środek zawsze ostry, treść mięknie i gaśnie dopiero pod menu i za dolnym
 * paskiem. Trzy warstwy szkła na krawędź (na wąskim ekranie dwie, na dotyku jedna), każda mocniej rozmyta i węższa
 * (promienie i maski w powloka.css). Kolor wygaszenia to tło sekcji pod krawędzią, próbkowane co 140 ms (na dotyku co 400,
 * i jeszcze raz, gdy strona stanie). Na samej górze strony krawędzi nie ma.
 */
function kolorPod(y: number): string {
  let n: Element | null = document.elementFromPoint(3, y);
  for (; n && n !== document.documentElement; n = n.parentElement) {
    if (n.closest(".pw-kraw,.pw-menu,.pw-dol,.pw-lupa,.pw-kursor,.pw-pasek")) continue;
    const m = getComputedStyle(n).backgroundColor.match(/[\d.]+/g);
    if (m && (m.length < 4 || +m[3] > 0.5)) return `rgb(${m[0]} ${m[1]} ${m[2]})`;
  }
  return "#e5e4e1";
}

export function Krawedzie() {
  const g = useRef<HTMLDivElement>(null);
  const d = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const G = g.current,
      D = d.current;
    if (!G || !D) return;
    const co = czyDotyk() ? 400 : 140;
    let tk = 0,
      zeg = 0,
      og = -1,
      od = -1,
      kg = "",
      kd = "",
      s = 0,
      x = "",
      y = "";
    /* wspólna klatka: próbki koloru i scrollY w fazie pomiarów, zmienne CSS po wszystkich pomiarach */
    const zadanie: Zadanie = {
      czytaj: () => {
        const t = performance.now(),
          probka = t - tk > co;
        s = przewiniecie();
        x = probka ? kolorPod(4) : kg;
        y = probka ? kolorPod(okno().h - 4) : kd;
        if (probka) tk = t;
      },
      pisz: () => {
        const a = clamp((s - 30) / 220),
          b = clamp((s - 20) / 160);
        if (Math.abs(a - og) > 0.004) G.style.setProperty("--o", (og = a).toFixed(3));
        if (Math.abs(b - od) > 0.004) D.style.setProperty("--o", (od = b).toFixed(3));
        if (x !== kg) G.style.setProperty("--pw-kr", (kg = x));
        if (y !== kd) D.style.setProperty("--pw-kr", (kd = y));
      },
    };
    const plan = () => {
      wKlatce(zadanie);
      clearTimeout(zeg);
      zeg = window.setTimeout(() => {
        tk = 0;
        wKlatce(zadanie);
      }, 180);
    };
    addEventListener("scroll", plan, { passive: true });
    addEventListener("resize", plan);
    zadanie.czytaj?.(0);
    zadanie.pisz?.(0);
    return () => {
      removeEventListener("scroll", plan);
      removeEventListener("resize", plan);
      bezKlatki(zadanie);
      clearTimeout(zeg);
    };
  }, []);
  return (
    <>
      <div ref={g} className="pw-kraw g" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <div ref={d} className="pw-kraw d" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
    </>
  );
}
