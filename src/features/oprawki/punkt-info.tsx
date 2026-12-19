"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { WarstwySzkla } from "@/components/ui/szklo";
import { clamp, czyMniejRuchu, mix } from "@/lib/ruch";

/*
 * Punkt informacyjny nad siatką: szklane kółko wielkości lupy ze znakiem "i". Gdy sekcja wchodzi na ekran, kółko
 * rozlewa się w kartę (najpierw wszerz, zaraz potem w górę, jak okno czatu z kropli), stoi 3 sekundy i wraca do kółka.
 * Raz na wizytę w sekcji: następny raz dopiero, gdy sekcja całkiem zniknie z ekranu i wróci. Kursor, fokus i dotyk
 * otwierają je znowu, Escape, odejście i dotyk obok zamykają (palec na siatce zwija też kartę, która otworzyła się sama).
 * Nagłówek sekcji jest w karcie cały czas (dla czytników).
 */
const KOLKO = 62;
const POSTOJ = 3000;
const ez = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export function PunktInfo({ tytul, opis, etykieta, tytulId }: { tytul: string; opis: string; etykieta: string; tytulId?: string }) {
  const id = useId();
  const [otwarty, setOtwarty] = useState(false);
  const el = useRef<HTMLDivElement>(null);
  const tr = useRef<HTMLDivElement>(null);
  const cur = useRef({ w: KOLKO, h: KOLKO });
  const trzyma = useRef(false);
  const zegar = useRef(0);
  const mysz = useRef(false);

  const zamknijZa = useCallback((ms: number) => {
    window.clearTimeout(zegar.current);
    zegar.current = window.setTimeout(() => {
      if (!trzyma.current) setOtwarty(false);
    }, ms);
  }, []);
  const otworz = useCallback(() => {
    window.clearTimeout(zegar.current);
    setOtwarty(true);
  }, []);

  /* morf: szerokość i wysokość mają własne tempo, więc szkło płynie, a nie skaluje się jak obrazek */
  useLayoutEffect(() => {
    const e = el.current,
      t = tr.current;
    if (!e || !t) return;
    const put = (w: number, h: number) => {
      cur.current = { w, h };
      e.style.width = `${w.toFixed(1)}px`;
      e.style.height = `${h.toFixed(1)}px`;
    };
    const cel = () => (otwarty ? { w: t.offsetWidth, h: t.offsetHeight } : { w: KOLKO, h: KOLKO });
    const a = { ...cur.current },
      b = cel();
    let raf = 0;
    const gotowe = () => {
      const c = cel();
      put(c.w, c.h);
      e.style.scale = "";
      e.removeAttribute("data-ruch");
    };
    if (Math.abs(a.w - b.w) + Math.abs(a.h - b.h) > 1) {
      if (czyMniejRuchu()) {
        gotowe();
        e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
      } else {
        e.setAttribute("data-ruch", "");
        const t0 = performance.now(),
          ms = otwarty ? 820 : 640;
        const krok = (n: number) => {
          const u = clamp((n - t0) / ms),
            szybko = ez(clamp(u / 0.84)),
            wolno = ez(clamp((u - 0.16) / 0.84)),
            s = Math.sin(Math.PI * clamp(otwarty ? u / 0.4 : (u - 0.6) / 0.4));
          put(mix(a.w, b.w, otwarty ? szybko : wolno), mix(a.h, b.h, otwarty ? wolno : szybko));
          e.style.scale = (1 + (otwarty ? 0.05 : -0.045) * s).toFixed(4);
          if (u < 1) raf = requestAnimationFrame(krok);
          else gotowe();
        };
        raf = requestAnimationFrame(krok);
      }
    }
    /* inny język albo szerokość okna: otwarta karta od razu ma nowy rozmiar */
    const ro = new ResizeObserver(() => {
      if (otwarty && !e.hasAttribute("data-ruch")) gotowe();
    });
    ro.observe(t);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [otwarty]);

  /* sekcja na ekranie: otwiera się sam, raz na wizytę */
  useEffect(() => {
    const sc = el.current?.parentElement;
    if (!sc) return;
    let bylo = false,
      czeka = 0;
    const io = new IntersectionObserver(
      (es) => {
        const x = es[es.length - 1];
        if (!x.isIntersecting) {
          bylo = false;
          trzyma.current = false;
          window.clearTimeout(czeka);
          setOtwarty(false);
        } else if (x.intersectionRatio >= 0.55) {
          /* dopiero gdy całe miejsce na kartę jest na ekranie, nad dolnym paskiem (na telefonie karta otwierała się pod ekranem) */
          if (bylo || (el.current?.getBoundingClientRect().bottom ?? 0) > innerHeight - 84) return;
          bylo = true;
          /* chwila postoju: przelot przez sekcję niczego nie otwiera */
          czeka = window.setTimeout(() => {
            if (sc.getBoundingClientRect().bottom < innerHeight * 0.4 || sc.getBoundingClientRect().top > innerHeight * 0.6) {
              bylo = false;
              return;
            }
            otworz();
            zamknijZa(820 + POSTOJ);
          }, 320);
        } else if (bylo && x.intersectionRatio < 0.42) {
          /* sekcja odjeżdża: karta zwija się sama, żeby nie wjechać pod menu i filtry */
          trzyma.current = false;
          setOtwarty(false);
        }
      },
      { threshold: [0, 0.42, 0.55, 0.65, 0.75, 0.8, 0.85, 0.88, 0.91, 0.94, 0.97, 1] },
    );
    io.observe(sc);
    return () => {
      io.disconnect();
      window.clearTimeout(czeka);
      window.clearTimeout(zegar.current);
    };
  }, [otworz, zamknijZa]);

  useEffect(() => {
    if (!otwarty) return;
    const zamknij = () => {
      trzyma.current = false;
      setOtwarty(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && zamknij();
    const obok = (e: PointerEvent) => {
      const e0 = el.current,
        cel = e.target as Node;
      if (!e0 || e0.contains(cel)) return;
      if (trzyma.current || (e.pointerType !== "mouse" && e0.parentElement?.contains(cel))) zamknij();
    };
    addEventListener("keydown", esc);
    document.addEventListener("pointerdown", obok);
    return () => {
      removeEventListener("keydown", esc);
      document.removeEventListener("pointerdown", obok);
    };
  }, [otwarty]);

  return (
    <div
      ref={el}
      className="op-punkt glass"
      data-otwarty={otwarty || undefined}
      data-kursor-samo
      onPointerEnter={(e) => {
        if (e.pointerType !== "mouse") return;
        trzyma.current = true;
        otworz();
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== "mouse") return;
        trzyma.current = false;
        zamknijZa(280);
      }}
    >
      <WarstwySzkla bezRefrakcji />
      <div className="op-punkt-klip">
        <div ref={tr} id={id} className="op-punkt-tresc">
          {tytulId && (
            <h2 id={tytulId} className="podnaglowek">
              {tytul}
            </h2>
          )}
          <p>{opis}</p>
        </div>
      </div>
      <button
        type="button"
        aria-label={etykieta}
        aria-expanded={otwarty}
        aria-controls={id}
        onPointerDown={(e) => {
          mysz.current = e.pointerType === "mouse";
        }}
        onKeyDown={() => {
          mysz.current = false;
        }}
        onFocus={(e) => {
          if (!e.currentTarget.matches(":focus-visible")) return;
          trzyma.current = true;
          otworz();
        }}
        onBlur={() => {
          trzyma.current = false;
          zamknijZa(0);
        }}
        onClick={() => {
          /* mysz otwiera samym najechaniem; palec i klawiatura przełączają */
          if (mysz.current) return;
          trzyma.current = !otwarty;
          if (otwarty) setOtwarty(false);
          else otworz();
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 10.8v6.4" />
          <path d="M12 6.8v.01" />
        </svg>
      </button>
    </div>
  );
}
