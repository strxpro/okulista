"use client";
/* eslint-disable @next/next/no-img-element -- plansza tablicy: warstwy przenikające się w ramce filmu, bez optymalizacji Next */

import { useEffect, useRef } from "react";
import { useSlowa } from "@/i18n/klient";
import { slowaKina } from "@/i18n/kino";
import { useWidoczny } from "@/lib/hooki";
import { gladko } from "./sq";
import { Tablica } from "./tablica";

/*
 * SEKCJA LITERY: tablica okulistyczna z klatek Blendera i hasło w szklanej bańce pod nią, krótko przypięte.
 * Wejście na sekcję włącza film (gra sam, ok. 3 s), wyjście go cofa; szybkość przewijania tylko trochę zmienia tempo.
 * Pięć haseł zmienia się samo co 4 s; kursor albo fokus na bańce zatrzymuje zmianę.
 * Przy ograniczonym ruchu: bez przypięcia, ostra tablica i hasła jako spokojna lista.
 */
const cele = ["wizyta", "oprawki", "soczewki", "salony", "kontakt"];
const ZAPYTANIE_MNIEJ = "(prefers-reduced-motion: reduce)";

export function ScenaLiter() {
  const l = useSlowa(slowaKina).litery;
  const blok = useRef<HTMLDivElement>(null);
  const scena = useRef<Tablica | null>(null);
  const hasla = [l.haslo1, l.haslo2, l.haslo3, l.haslo4, l.haslo5];

  useEffect(() => {
    const b = blok.current;
    if (!b) return;
    const q = <T extends Element>(sel: string) => b.querySelector<T>(sel);
    const ramka = q<HTMLElement>(".kn-sc2-ramka"),
      pl = q<HTMLElement>(".kn-sc2-pl"),
      cv = q<HTMLCanvasElement>(".kn-sc2-ramka canvas"),
      pole = q<HTMLElement>(".kn-sc2-banka"),
      szklo = q<HTMLElement>(".kn-sc2-szklo"),
      h = q<HTMLElement>(".kn-sc2-hasla"),
      prog = q<SVGFEColorMatrixElement>("#kn-sc2-morf feColorMatrix");
    const [tlo, mgla, ostre] = Array.from(b.querySelectorAll<HTMLImageElement>(".kn-sc2-pl img"));
    const warstwy = Array.from(b.querySelectorAll<HTMLElement>(".kn-sc2-h"));
    if (!ramka || !pl || !cv || !h || !pole || !szklo || !prog || !tlo || !mgla || !ostre) return;
    const banka = {
      szklo,
      ciecia: Array.from(szklo.querySelectorAll<HTMLElement>("i")),
      sciezki: Array.from(szklo.querySelectorAll<SVGPathElement>("path")),
      svg: Array.from(szklo.querySelectorAll<SVGSVGElement>("svg")),
    };
    const t = new Tablica({ blok: b, ramka, pl, tlo, mgla, ostre, cv, hasla: h, warstwy, prog, pole, banka }, () => matchMedia(ZAPYTANIE_MNIEJ).matches);
    scena.current = t;
    if (process.env.NODE_ENV !== "production") Object.assign(window, { __tablica: t });
    const odcinaj = gladko(ramka);
    return () => {
      odcinaj();
      t.zniszcz();
      scena.current = null;
    };
  }, []);

  /* -2px: skok "Zobacz oprawki" (i "Oprawki" z menu) kładzie koniec bloku na górze ekranu z ułamkiem piksela pustego
     dołu w widoku (telefon: 0,375 px); przy "0px" niewidoczna tablica rysowała wtedy dalej co klatkę i zabierała czas siatce */
  useWidoczny(blok, { czytaj: () => scena.current?.czytaj(), pisz: (n) => scena.current?.klatka(n) }, "-2px 0px");

  return (
    <div className="kn-sc2" ref={blok}>
      <div className="kn-sc2-przyp">
        <div className="kn-sc2-ramka sq" role="img" aria-label={l.ramka}>
          <div className="kn-sc2-pl">
            <img data-src="/kino/tablica2_tlo.webp" alt="" decoding="async" draggable={false} />
            <img className="kn-sc2-mgla" data-src="/kino/tablica2_litery-mgla.webp" alt="" decoding="async" draggable={false} />
            <img className="kn-sc2-ostre" data-src="/kino/tablica2_litery.webp" alt="" decoding="async" draggable={false} />
          </div>
          <canvas />
        </div>
        {/* bańka: pole ma stały rozmiar najdłuższego hasła, szkło w środku rysuje banka.ts */}
        <div className="kn-sc2-banka" role="group" aria-label={l.hasla}>
          <div className="kn-sc2-szklo" aria-hidden="true">
            <svg className="kn-sc2-cien">
              <path />
            </svg>
            <i className="kn-sc2-tafla" />
            <i className="kn-sc2-blask" />
            <svg className="kn-sc2-krawedz">
              <defs>
                <clipPath id="kn-sc2-srodek">
                  <path />
                </clipPath>
                <linearGradient id="kn-sc2-tecza" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#fff" />
                  <stop offset=".10" stopColor="#fff" />
                  <stop offset=".135" stopColor="#ff9a3d" />
                  <stop offset=".155" stopColor="#3f8cff" />
                  <stop offset=".19" stopColor="#fff" stopOpacity=".5" />
                  <stop offset=".81" stopColor="#fff" stopOpacity=".5" />
                  <stop offset=".845" stopColor="#3f8cff" />
                  <stop offset=".865" stopColor="#ff9a3d" />
                  <stop offset=".90" stopColor="#fff" />
                  <stop offset="1" stopColor="#fff" />
                </linearGradient>
              </defs>
              <g clipPath="url(#kn-sc2-srodek)">
                <path className="kn-sc2-rant" />
              </g>
              <path className="kn-sc2-kr" />
            </svg>
          </div>
          <button type="button" className="kn-sc2-dalej" aria-label={l.dalej} onClick={() => scena.current?.nastepne()} />
          <div className="kn-sc2-hasla">
            {hasla.map((h, i) => (
              <a key={i} className="kn-sc2-h" href={`#${cele[i]}`} data-tele={h.a + " " + h.b}>
                <span>{h.a}</span> <span>{h.b}</span>
              </a>
            ))}
          </div>
          <ul className="kn-sc2-lista">
            {hasla.map((h, i) => (
              <li key={i}>
                <a href={`#${cele[i]}`} data-tele={h.a + " " + h.b}>{h.a} <em>{h.b}</em></a>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {/* próg alfa: rozmyte warstwy zlewają się w jeden kształt o ostrym brzegu */}
      <svg className="kn-sc2-filtry" width="0" height="0" aria-hidden="true" focusable="false">
        <filter id="kn-sc2-morf" x="-5%" y="-40%" width="110%" height="180%" colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1 0" />
        </filter>
      </svg>
    </div>
  );
}
