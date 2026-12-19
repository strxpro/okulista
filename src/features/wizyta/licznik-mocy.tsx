"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { EXPO } from "@/lib/ruch";
import type { Jezyk } from "@/i18n/jezyki";
import { moc } from "./formaty";
import { ruchOk } from "./ruch";

/*
 * Licznik mocy jak drogomierz (licznik() z wizyta.js): znak, dziesiątki, jedności, przecinek, dwie cyfry po przecinku.
 * Każde miejsce ma stałą szerokość z prawdziwego kroju, więc nic nie skacze; znak stoi w swoim okienku.
 * Kręci się tylko cyfra, która się zmieniła: do przodu, gdy moc rośnie, do tyłu, gdy maleje, od prawej do lewej.
 * Czytniki ekranu dostają zwykły tekst (".vh", aria-live na <output>).
 */
const CYFRY = Array.from({ length: 20 }, (_, i) => i % 10);
/** pozycje bębenków: znak (0 plus, 1 nic, 2 minus), dziesiątki, jedności, dziesiąte, setne */
const pozycje = (v: number) => [v > 0 ? 0 : v < 0 ? 2 : 1, ...String(Math.round(Math.abs(v) * 100)).padStart(4, "0").slice(-4).split("").map(Number)];

/** stała szerokość cyfry i znaku z kroju, w em (mierz() z rozpiski) */
const miary = new Map<string, [cw: string, sw: string]>();
function mierz(out: HTMLElement) {
  /* szerokości w em zależą tylko od kroju: pierwszy licznik mierzy, reszta bierze gotowe (kilkanaście pomiarów na licznik
     blokowało start strony na sekundę) */
  const klucz = `${out.className} ${document.fonts?.check('80px "Dobner Tablica"') ?? true}`,
    znane = miary.get(klucz);
  if (znane) {
    out.style.setProperty("--cw", znane[0]);
    out.style.setProperty("--sw", znane[1]);
    return;
  }
  /* wszystkie znaki naraz: przeglądarka liczy układ tylko raz */
  const s = document.createElement("span");
  s.style.cssText = "position:absolute;visibility:hidden;white-space:pre;left:0;top:0";
  const znaki = [..."0123456789+−"].map((z) => {
    const e = document.createElement("span");
    e.style.cssText = "position:absolute;left:0;top:0";
    e.textContent = z;
    return e;
  });
  s.append(...znaki);
  out.append(s);
  const fs = parseFloat(getComputedStyle(out).fontSize) || 1,
    w = znaki.map((e) => e.getBoundingClientRect().width / fs),
    cw = Math.max(...w.slice(0, 10)).toFixed(3) + "em",
    sw = Math.max(...w.slice(10)).toFixed(3) + "em";
  s.remove();
  miary.set(klucz, [cw, sw]);
  out.style.setProperty("--cw", cw);
  out.style.setProperty("--sw", sw);
}

export function LicznikMocy({ wartosc, jezyk }: { wartosc: number; jezyk?: Jezyk }) {
  const out = useRef<HTMLOutputElement>(null);
  const od = useRef<HTMLSpanElement>(null);
  /* pierwszy stan rysuje już serwer (bez skoku przy hydratacji); dalej bębenki kręci efekt */
  const [start] = useState(() => pozycje(wartosc));
  const v0 = useRef<number | null>(wartosc);
  const poz = useRef([...start]);

  const kolumny = () => [...(out.current?.querySelectorAll<HTMLElement>(".wz-od-p") ?? [])];
  const zmiesc = () => {
    const o = out.current,
      d = od.current;
    if (!o || !d) return;
    const cs = getComputedStyle(o),
      fs = parseFloat(cs.fontSize) || 1,
      cw = parseFloat(cs.getPropertyValue("--cw")) || 0.62,
      sw = parseFloat(cs.getPropertyValue("--sw")) || 0.5;
    const dz = o.querySelector(".wz-od-dz")?.classList.contains("on");
    const pr = o.querySelector<HTMLElement>(".wz-od-pr")?.offsetWidth ?? 0;
    const potrzeba = (sw + (dz ? 4 : 3) * cw) * fs + pr,
      jest = o.clientWidth,
      sk = jest && potrzeba > jest ? jest / potrzeba : 1;
    d.style.transform = sk < 1 ? `scale(${sk.toFixed(3)})` : "";
  };

  useEffect(() => {
    const o = out.current;
    if (!o) return;
    mierz(o);
    let zywy = true;
    document.fonts?.load('80px "Dobner Tablica"', "0123456789+−").then(
      () => {
        if (!zywy || !out.current) return;
        mierz(out.current);
        zmiesc();
      },
      () => {},
    );
    const ro = new ResizeObserver(() => zmiesc());
    ro.observe(o);
    return () => {
      zywy = false;
      ro.disconnect();
    };
  }, []);

  useLayoutEffect(() => {
    const P = kolumny();
    if (P.length !== 5) return;
    const v = wartosc;
    const z = pozycje(v);
    out.current?.querySelector(".wz-od-dz")?.classList.toggle("on", z[1] > 0);
    const p = poz.current;
    if (v0.current === null || !ruchOk(out.current)) {
      z.forEach((n, i) => {
        P[i].getAnimations().forEach((a) => a.cancel());
        P[i].style.transform = `translateY(${-n}em)`;
        p[i] = n;
      });
      v0.current = v;
      zmiesc();
      return;
    }
    const kier = Math.abs(v) >= Math.abs(v0.current) ? 1 : -1;
    let k = 0;
    const teraz = (el: HTMLElement) => {
      const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
      return -m.m42 / (parseFloat(getComputedStyle(el).fontSize) || 1);
    };
    for (let i = 4; i >= 0; i--) {
      if (z[i] === p[i]) continue;
      const biegnie = P[i].getAnimations().length > 0;
      let a = biegnie ? teraz(P[i]) : p[i],
        b: number;
      if (i === 0) b = z[0];
      else if (kier > 0) {
        if (a >= 10) a -= 10;
        b = z[i] >= a - 0.001 ? z[i] : z[i] + 10;
      } else {
        if (a < 10) a += 10;
        b = z[i] + 10 <= a + 0.001 ? z[i] + 10 : z[i];
      }
      P[i].getAnimations().forEach((q) => q.cancel());
      const n = Math.abs(b - a);
      P[i].animate(
        [
          { transform: `translateY(${-a}em)`, filter: "blur(0)" },
          { filter: `blur(${Math.min(2.6, 0.6 + n * 0.4).toFixed(1)}px)`, offset: 0.3 },
          { transform: `translateY(${-b}em)`, filter: "blur(0)" },
        ],
        { duration: 340 + Math.min(n, 6) * 34, delay: k++ * 40, easing: EXPO, fill: "backwards" },
      );
      P[i].style.transform = `translateY(${-z[i]}em)`;
      p[i] = z[i];
    }
    v0.current = v;
    zmiesc();
  }, [wartosc]);

  const kolumna = (i: number, klasa = "") => (
    <span className={`wz-od-k${klasa}`}>
      <span className="wz-od-p" style={{ transform: `translateY(${-start[i]}em)` }}>
        {CYFRY.map((c, i) => (
          <span key={i}>{c}</span>
        ))}
      </span>
    </span>
  );

  return (
    <output ref={out} aria-live="polite">
      <span className="vh">{moc(wartosc, jezyk)}</span>
      <span ref={od} className="wz-od" aria-hidden="true">
        <span className="wz-od-k wz-od-zn">
          <span className="wz-od-p" style={{ transform: `translateY(${-start[0]}em)` }}>
            <span>+</span>
            <span />
            <span>−</span>
          </span>
        </span>
        {kolumna(1, start[1] > 0 ? " wz-od-dz on" : " wz-od-dz")}
        {kolumna(2)}
        <span className="wz-od-pr">{jezyk === "en" ? "." : ","}</span>
        {kolumna(3)}
        {kolumna(4)}
      </span>
    </output>
  );
}
