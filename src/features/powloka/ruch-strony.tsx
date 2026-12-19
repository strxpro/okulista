"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { bezKlatki, okno, wKlatce, type Zadanie } from "@/lib/klatka";
import { clamp, czyDotyk, czyMniejRuchu } from "@/lib/ruch";
import { zarejestruj } from "@/lib/szyna";
import { uruchomKursor } from "./kursor";
import { skanujOdslony, wlaczOdslony } from "./odslony";

/*
 * Ruch na całej stronie (ruch.js z rozpiski), bez hero i preloadera:
 *  - odsłony tekstu: nagłówki sekcji na zmianę Ostrość i Soczewka, leady Kurtyna (trochę szybciej), krótkie tytuły
 *    Tablica, plus wszystko z data-odslona; skan przy wejściu na stronę i gdy w treści pojawi się coś nowego,
 *  - płynna zmiana sekcji: nowa część wjeżdża 24 px, poprzednia lekko przygasa (tylko transform i opacity); nie na dotyku,
 *    bo tam każda sekcja byłaby warstwą wysoką na kilka ekranów, a palec i tak prowadzi stronę wprost,
 *  - spokojny ruch w tle tylko w sekcjach na ekranie (pw-sek / pw-widac pauzują animacje poza ekranem),
 *  - kursor z płynnego szkła (mysz) + rejestr.kursor.
 */
const POZA = "#start,[data-pelny]";
/* bloki z warstwą position: fixed w środku (podgląd, loty zdjęć): transform zepsułby im pozycję */
const STALE = "[role=dialog],dialog,[data-bez-przejscia],.op-v,.op-lot,.op-lupa-dymek,.wz-kt-lot";

export function RuchStrony() {
  const pathname = usePathname();

  /* kursor i duch: raz na całą stronę */
  useEffect(() => {
    const k = uruchomKursor();
    const odpisz = zarejestruj("kursor", k.api);
    return () => {
      odpisz();
      k.zniszcz();
    };
  }, []);

  /* odsłony tekstu */
  useEffect(() => wlaczOdslony(), []);
  useEffect(() => {
    let t = 0;
    const skan = () => {
      t = 0;
      skanujOdslony();
    };
    const raf = requestAnimationFrame(() => {
      void (document.fonts?.ready ?? Promise.resolve()).then(skan);
    });
    const main = document.getElementById("tresc") ?? document.body;
    const mo = new MutationObserver(() => {
      if (!t) t = window.setTimeout(skan, 220);
    });
    mo.observe(main, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(raf);
      mo.disconnect();
      clearTimeout(t);
    };
  }, [pathname]);

  /* płynna zmiana sekcji */
  useEffect(() => {
    if (czyMniejRuchu() || czyDotyk()) return;
    type Blok = HTMLElement & { _ty?: number; _op?: number };
    let bloki: Blok[] = [];
    const zbierz = () => {
      bloki = Array.from(document.querySelectorAll<Blok>("main .sek > .wrap")).filter((w) => !w.closest(POZA));
    };
    /* wspólna klatka: najpierw prostokąty wszystkich bloków, potem zapisy; na zmianę liczyłoby układ przy każdym bloku */
    let pomiar: (DOMRect | null)[] = [];
    const zadanie: Zadanie = {
      czytaj: () => {
        const vh = okno().h;
        pomiar = bloki.map((w) => {
          if (!w.isConnected) return null;
          const r = w.getBoundingClientRect(),
            ty0 = w._ty || 0;
          /* blok poza ekranem i tak stoi bez przesunięcia, więc szukanie warstw stałych w całym jego drzewie (co klatkę,
             w każdym bloku) robimy tylko dla bloków na ekranie */
          return r.top - ty0 < vh + 40 && r.bottom - ty0 > -40 && w.querySelector(STALE) ? null : r;
        });
      },
      pisz: () => {
        const vh = okno().h;
        bloki.forEach((w, i) => {
          const r = pomiar[i];
          if (!w.isConnected) return;
          if (!r) {
            if (w._ty || (w._op ?? 1) !== 1) {
              w._ty = 0;
              w._op = 1;
              w.style.transform = w.style.opacity = "";
            }
            return;
          }
          const ty0 = w._ty || 0,
            top = r.top - ty0,
            bot = r.bottom - ty0;
          let ty = 0,
            op = 1;
          if (top < vh + 40 && bot > -40) {
            const p = clamp((vh - top) / (vh * 0.55)),
              s = clamp((vh * 0.3 - bot) / (vh * 0.3));
            ty = 24 * (1 - p) ** 3 - 14 * s * s;
            op = 1 - 0.4 * s;
          }
          if (Math.abs(ty - ty0) < 0.04 && Math.abs(op - (w._op ?? 1)) < 0.002) return;
          w._ty = ty;
          w._op = op;
          w.style.transform = Math.abs(ty) > 0.04 ? `translate3d(0,${ty.toFixed(2)}px,0)` : "";
          w.style.opacity = op < 0.997 ? op.toFixed(3) : "";
        });
      },
    };
    const plan = () => wKlatce(zadanie);
    zbierz();
    const t = window.setTimeout(() => {
      zbierz();
      plan();
    }, 800);
    addEventListener("scroll", plan, { passive: true });
    addEventListener("resize", plan);
    zadanie.czytaj?.(0);
    zadanie.pisz?.(0);
    return () => {
      removeEventListener("scroll", plan);
      removeEventListener("resize", plan);
      bezKlatki(zadanie);
      clearTimeout(t);
      bloki.forEach((w) => {
        w.style.transform = w.style.opacity = "";
      });
    };
  }, [pathname]);

  /* spokojny ruch w tle: animacje szkła i światła grają tylko w sekcjach na ekranie */
  useEffect(() => {
    const ob = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("pw-widac", e.isIntersecting)), { rootMargin: "8% 0px" });
    const sekcje = Array.from(document.querySelectorAll<HTMLElement>("main > section")).filter((s) => !s.matches(POZA.split(",")[0]));
    sekcje.forEach((s) => {
      s.classList.add("pw-sek");
      ob.observe(s);
    });
    return () => ob.disconnect();
  }, [pathname]);

  return null;
}
