"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { bezKlatki, okno, przewiniecie, wKlatce, type Zadanie } from "@/lib/klatka";
import { czyDotyk, czyMniejRuchu } from "@/lib/ruch";
import { scianaSrc } from "@/lib/tynk";

/*
 * Tynk przy brzegach w sekcjach (MURY z ruch.js i ściany z index.html rozpiski): w każdej sekcji inna ściana, inna
 * wysokość, czasem odwrócona; maska .mur wygasza górę i dół, a obraz sam rozpływa się do środka. Do tego miękkie
 * światło na tynku w kilku sekcjach. Ściany leżą w osobnej warstwie pod treścią (bez wstawiania obcych węzłów
 * do sekcji innych funkcji), ustawione na wysokości swojej sekcji, z wolniejszym przesuwem przy przewijaniu
 * (translateY((środek - ekran/2) * -.07)). Sekcja, która ma własną ścianę po danej stronie (.mur.l / .mur.p), albo
 * ma data-pelny / data-bez-scian, zostaje bez ściany z warstwy. Na dotyku tynk jedzie razem ze stroną: każda ruchoma
 * ściana robiła z całej treści nad nią osobną warstwę (na telefonie ponad 400 MB).
 * Montowane w app/[lang]/layout.tsx przed treścią.
 */
type Mur = { sekcja: string; sciana: "a" | "b" | "c" | "d"; strona: "l" | "p"; gora: number; klasy: string };
const MURY: Mur[] = [
  { sekcja: "nowosci", sciana: "b", strona: "p", gora: 4, klasy: "" },
  { sekcja: "wizyta", sciana: "a", strona: "p", gora: 0, klasy: "" },
  { sekcja: "wizyta", sciana: "b", strona: "l", gora: 2, klasy: "pw-odwr pw-niski" },
  { sekcja: "soczewki", sciana: "c", strona: "l", gora: -6, klasy: "" },
  { sekcja: "soczewki", sciana: "a", strona: "p", gora: 4, klasy: "pw-odwr" },
  { sekcja: "salony", sciana: "b", strona: "p", gora: 4, klasy: "" },
  { sekcja: "kontakt", sciana: "c", strona: "l", gora: 0, klasy: "pw-niski dalej" },
];
const SWIATLA: { sekcja: string; strona: "" | "p" }[] = [
  { sekcja: "nowosci", strona: "" },
  { sekcja: "salony", strona: "p" },
  { sekcja: "kontakt", strona: "" },
];

type Polozenie = { klucz: string; top: number; widac: boolean };

export function Sciany() {
  const pathname = usePathname();
  const warstwa = useRef<HTMLDivElement>(null);
  const [poz, setPoz] = useState<Record<string, Polozenie>>({});

  useEffect(() => {
    let raf = 0;
    const sekcja = (id: string) => document.getElementById(id);
    const mierz = () => {
      raf = 0;
      const sy = scrollY,
        nowe: Record<string, Polozenie> = {};
      MURY.forEach((m, i) => {
        const s = sekcja(m.sekcja);
        const klucz = `${m.sekcja}-${m.sciana}${m.strona}-${i}`;
        if (!s || s.matches("[data-pelny],[data-bez-scian]") || s.querySelector(`:scope .mur.${m.strona}:not(.pw-mur)`)) return;
        const r = s.getBoundingClientRect();
        if (!r.height) return;
        nowe[klucz] = { klucz, top: r.top + sy + (r.height * m.gora) / 100, widac: true };
      });
      SWIATLA.forEach((t) => {
        const s = sekcja(t.sekcja);
        if (!s || s.matches("[data-pelny],[data-bez-scian]")) return;
        const r = s.getBoundingClientRect();
        if (!r.height) return;
        const klucz = `t-${t.sekcja}`;
        nowe[klucz] = { klucz, top: r.top + sy + r.height * (t.strona ? 0.3 : 0.04), widac: true };
      });
      setPoz((stare) => {
        const a = Object.keys(stare),
          b = Object.keys(nowe);
        if (a.length === b.length && b.every((k) => stare[k] && Math.abs(stare[k].top - nowe[k].top) < 1)) return stare;
        return nowe;
      });
    };
    const plan = () => {
      if (!raf) raf = requestAnimationFrame(mierz);
    };
    const ro = new ResizeObserver(plan);
    ro.observe(document.body);
    const main = document.getElementById("tresc");
    if (main) ro.observe(main);
    const mo = new MutationObserver(plan);
    if (main) mo.observe(main, { childList: true });
    addEventListener("resize", plan);
    void document.fonts?.ready.then(plan);
    mierz();
    const t = window.setTimeout(plan, 900);
    return () => {
      ro.disconnect();
      mo.disconnect();
      removeEventListener("resize", plan);
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, [pathname]);

  /* wolniejszy przesuw ściany przy przewijaniu (jak reszta tynku w rozpisce) */
  useEffect(() => {
    if (czyMniejRuchu() || czyDotyk()) return;
    const el = warstwa.current;
    if (!el) return;
    /* wspólna klatka (lib/klatka.ts): wysokości murów w fazie pomiarów, przesuw po wszystkich pomiarach */
    let mury: { m: HTMLElement; top: number; h: number }[] = [];
    const zadanie: Zadanie = {
      czytaj: () => {
        const sy = przewiniecie();
        mury = Array.from(el.querySelectorAll<HTMLElement>(".pw-mur"), (m) => ({ m, top: parseFloat(m.style.top) - sy, h: m.offsetHeight }));
      },
      pisz: () => {
        const vh = okno().h;
        for (const { m, top, h } of mury)
          if (top + h > -300 && top < vh + 300) m.style.transform = `translateY(${((top + h / 2 - vh / 2) * -0.07).toFixed(1)}px)`;
      },
    };
    const plan = () => wKlatce(zadanie);
    addEventListener("scroll", plan, { passive: true });
    addEventListener("resize", plan);
    zadanie.czytaj?.(0);
    zadanie.pisz?.(0);
    return () => {
      removeEventListener("scroll", plan);
      removeEventListener("resize", plan);
      bezKlatki(zadanie);
    };
  }, [poz]);

  return (
    <div ref={warstwa} className="pw-sciany" aria-hidden="true">
      {MURY.map((m, i) => {
        const p = poz[`${m.sekcja}-${m.sciana}${m.strona}-${i}`];
        if (!p) return null;
        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={p.klucz}
            className={`mur ${m.strona} pw-mur ${m.klasy}`}
            src={scianaSrc(`sciana-${m.sciana}-${m.strona}`)}
            alt=""
            width={888}
            height={1350}
            loading="lazy"
            decoding="async"
            draggable={false}
            style={{ top: p.top }}
          />
        );
      })}
      {SWIATLA.map((t) => {
        const p = poz[`t-${t.sekcja}`];
        if (!p) return null;
        return (
          <i
            key={p.klucz}
            className={`pw-tlo ${t.strona}`}
            style={{ top: p.top, ...(t.strona ? { right: "-14%" } : { left: "-14%" }), ["--pw-d" as string]: `-${(t.sekcja.length * 3.7) % 26}s` }}
          />
        );
      })}
    </div>
  );
}
