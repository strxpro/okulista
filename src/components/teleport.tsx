"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { skocz, ustawWarstweTeleportu } from "@/lib/skocz";

/**
 * Warstwa teleportu + obsługa linków do sekcji na całej stronie (jak w rozpisce):
 * klik w <a href="#sekcja"> (albo "/#sekcja" na stronie głównej, albo [data-do="#sekcja"]) przewija do sekcji;
 * z atrybutem data-tele="Nazwa" przez teleport z nazwą sekcji. Wejście z adresem /#sekcja ląduje od razu.
 * Wstawiony raz w app/[lang]/layout.tsx.
 */
export function Teleport() {
  const el = useRef<HTMLDivElement>(null);
  const nazwa = useRef<HTMLElement>(null);
  const ring = useRef<HTMLElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    if (!el.current || !nazwa.current || !ring.current) return;
    ustawWarstweTeleportu({ el: el.current, nazwa: nazwa.current, ring: ring.current });
    return () => ustawWarstweTeleportu(null);
  }, []);

  useEffect(() => {
    const klik = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest<HTMLElement>("a[href*='#'],[data-do]");
      if (!a) return;
      let cel = a.dataset.do ?? "";
      if (!cel && a instanceof HTMLAnchorElement) {
        const u = new URL(a.href, location.href);
        if (u.origin !== location.origin || u.pathname !== location.pathname) return;
        cel = u.hash;
      }
      if (cel.length < 2) return;
      const t = document.getElementById(decodeURIComponent(cel.slice(1)));
      if (!t) return;
      e.preventDefault();
      skocz(t, { etykieta: a.dataset.tele, zrodlo: a });
    };
    document.addEventListener("click", klik);
    return () => document.removeEventListener("click", klik);
  }, []);

  /* wejście z linku /#wizyta albo /en#oprawki: od razu na miejscu, bez animacji */
  useEffect(() => {
    if (!location.hash) return;
    const id = decodeURIComponent(location.hash.slice(1));
    const raf = requestAnimationFrame(() => {
      const t = document.getElementById(id);
      if (t) skocz(t, { natychmiast: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [pathname]);

  return (
    <div ref={el} className="tele" aria-hidden="true">
      <b ref={nazwa} />
      <i ref={ring} />
    </div>
  );
}
