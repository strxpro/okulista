"use client";

import { useEffect, useRef, type RefObject } from "react";
import { clamp, czyMniejRuchu } from "@/lib/ruch";
import { cn } from "@/lib/utils";
import { chwytPalcem } from "./chwyt-paska";
import "./pasek-tresci.css";

/*
 * Pasek przewijania dla okna w karcie (opis oprawki). Ten sam pomysł co pasek strony (powloka/pasek.tsx): cienka pigułka
 * bez toru, pojawia się przy przewijaniu i pod kursorem, da się ją złapać myszą, a palcem po krótkim przytrzymaniu
 * (chwyt-paska.ts). Złapana rośnie. Przewija przeglądarka (kółko, klawiatura, palec), pasek tylko pokazuje miejsce.
 * Gdy nie ma czego przewijać, znika.
 *
 *   <div className="karta">            position: relative albo absolute
 *     <div ref={okno} className="pt-okno">długa treść</div>
 *     <PasekTresci okno={okno} />      --pt-gora i --pt-dol: gdzie kończy się krzywizna rogów karty
 *   </div>
 */
const MIN = 36;

export function PasekTresci({ okno, className }: { okno: RefObject<HTMLElement | null>; className?: string }) {
  const P = useRef<HTMLDivElement>(null);
  const U = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = okno.current,
      p = P.current,
      u = U.current;
    if (!el || !p || !u) return;
    let zeg = 0,
      kol = 0,
      tor = 0,
      dl = 0,
      y = 0,
      jest = false,
      nad = false,
      palec = false,
      drag: { y: number; s: number; m: number } | null = null;
    const maks = () => Math.max(1, el.scrollHeight - el.clientHeight);

    const rysuj = () => {
      kol = 0;
      const ma = el.clientHeight > 0 && el.scrollHeight > el.clientHeight + 1;
      if (p.hidden === ma) p.hidden = !ma;
      if (!ma) {
        jest = false;
        return;
      }
      tor = p.clientHeight;
      dl = Math.min(tor, Math.max(MIN, (tor * el.clientHeight) / el.scrollHeight));
      y = clamp(el.scrollTop / maks()) * (tor - dl);
      u.style.height = `${dl.toFixed(1)}px`;
      u.style.transform = `translate3d(0,${y.toFixed(1)}px,0)`;
      /* treść właśnie przestała się mieścić (nowa oprawka, inna zakładka): pasek pokazuje się na chwilę sam */
      if (!jest) {
        jest = true;
        pokaz(1900);
      }
    };
    const plan = () => {
      if (!kol) kol = requestAnimationFrame(rysuj);
    };
    const schowaj = () => {
      if (drag || nad || palec) zeg = window.setTimeout(schowaj, 600);
      else p.classList.remove("on");
    };
    const pokaz = (ms = 1100) => {
      p.classList.add("on");
      clearTimeout(zeg);
      zeg = window.setTimeout(schowaj, ms);
    };
    const przewin = () => {
      pokaz();
      plan();
    };
    const mysz = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && !drag) pokaz();
    };
    const wejdz = () => {
      nad = true;
      pokaz();
    };
    const wyjdz = () => {
      nad = false;
      pokaz();
    };
    const lap = (e: PointerEvent) => {
      if (e.button || e.pointerType === "touch") return;
      e.preventDefault();
      const t = e.clientY - p.getBoundingClientRect().top;
      let s = el.scrollTop;
      /* klik obok pigułki: treść przejeżdża w to miejsce, ciągnięcie idzie dalej stamtąd */
      if (t < y || t > y + dl) {
        s = clamp((t - dl / 2) / Math.max(1, tor - dl)) * maks();
        el.scrollTo({ top: s, behavior: czyMniejRuchu() ? "instant" : "smooth" });
      }
      drag = { y: e.clientY, s, m: maks() };
      p.setPointerCapture(e.pointerId);
      p.classList.add("ciagnie");
      pokaz();
    };
    const ciagnij = (e: PointerEvent) => {
      if (!drag || e.clientY === drag.y) return;
      /* treść zmieniła wysokość w trakcie: dalej od miejsca, w którym stoi */
      if (drag.m !== maks()) drag = { y: e.clientY, s: el.scrollTop, m: maks() };
      el.scrollTo({ top: clamp(drag.s + ((e.clientY - drag.y) / Math.max(1, tor - dl)) * maks(), 0, maks()), behavior: "instant" });
    };
    const pusc = () => {
      if (!drag) return;
      drag = null;
      p.classList.remove("ciagnie");
      pokaz();
    };
    /* kółko nad samym paskiem też przewija treść: pasek leży obok okna, a nie w nim */
    const kolko = (e: WheelEvent) => {
      const s = el.scrollTop;
      el.scrollTo({ top: s + e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? el.clientHeight : 1), behavior: "instant" });
      if (Math.abs(el.scrollTop - s) > 0.5) e.preventDefault();
    };

    const ro = new ResizeObserver(plan);
    const obserwuj = () => {
      ro.disconnect();
      ro.observe(el);
      for (const d of el.children) ro.observe(d);
      plan();
    };
    const mo = new MutationObserver(obserwuj);
    mo.observe(el, { childList: true });
    obserwuj();
    const stop = new AbortController(),
      o = { signal: stop.signal };
    el.addEventListener("scroll", przewin, { passive: true, ...o });
    el.addEventListener("pointermove", mysz, { passive: true, ...o });
    p.addEventListener("pointerenter", wejdz, o);
    p.addEventListener("pointerleave", wyjdz, o);
    p.addEventListener("pointerdown", lap, o);
    p.addEventListener("pointermove", ciagnij, o);
    p.addEventListener("pointerup", pusc, o);
    p.addEventListener("pointercancel", pusc, o);
    p.addEventListener("lostpointercapture", pusc, o);
    p.addEventListener("wheel", kolko, { passive: false, ...o });
    const bezPalca = chwytPalcem(el, {
      uchwyt: u,
      droga: () => tor - dl,
      onChwyt: (trzyma) => {
        palec = trzyma;
        p.classList.toggle("palec", trzyma);
        pokaz();
      },
    });
    return () => {
      stop.abort();
      bezPalca();
      ro.disconnect();
      mo.disconnect();
      cancelAnimationFrame(kol);
      clearTimeout(zeg);
    };
  }, [okno]);

  return (
    <div ref={P} className={cn("pt-pasek", className)} data-lenis-prevent aria-hidden="true" hidden>
      <span ref={U} className="pt-uchwyt" data-wlasny-kursor>
        <i />
      </span>
    </div>
  );
}
