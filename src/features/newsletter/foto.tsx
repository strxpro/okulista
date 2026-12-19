"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Ikona } from "@/components/ui/ikony";
import { useSlowa } from "@/i18n/klient";
import { slowaNewslettera } from "@/i18n/newsletter";
import { useZamontowany } from "@/lib/hooki";
import { useKsztalt } from "./ksztalt";
import { sterujFoto } from "./tkanina-ruch";

/*
 * Zdjęcie sekcji: squircle jak w reszcie strony, lekka paralaksa z samego CSS (oś widoku). W ruchu staje się tkaniną
 * (tkanina-ruch.ts: przewijanie, kursor, palec), kliknięcie przenosi ją na środek ekranu. <img> zostaje w DOM (SEO, alt,
 * zapas bez WebGL). Duży widok to okno (role="dialog") w portalu, z krzyżykiem i powrotem fokusu na zdjęcie.
 */
export function Foto({ alt }: { alt: string }) {
  const s = useSlowa(slowaNewslettera);
  const zamontowany = useZamontowany();
  const miejsce = useRef<HTMLDivElement>(null);
  const przycisk = useRef<HTMLButtonElement>(null);
  const ramka = useRef<HTMLSpanElement>(null);
  const obraz = useRef<HTMLImageElement>(null);
  const nakladka = useRef<HTMLDivElement>(null);
  const tlo = useRef<HTMLDivElement>(null);
  const duzy = useRef<HTMLImageElement>(null);
  const x = useRef<HTMLButtonElement>(null);
  const api = useRef<{ zamknij(): void } | null>(null);
  useKsztalt(miejsce);

  useEffect(() => {
    if (!zamontowany) return;
    const m = miejsce.current,
      p = przycisk.current,
      r = ramka.current,
      o = obraz.current,
      n = nakladka.current,
      t = tlo.current,
      d = duzy.current,
      k = x.current;
    if (!m || !p || !r || !o || !n || !t || !d || !k) return;
    const st = sterujFoto({ miejsce: m, przycisk: p, ramka: r, obraz: o, nakladka: n, tlo: t, duzy: d, x: k });
    api.current = st;
    return () => {
      api.current = null;
      st.zniszcz();
    };
  }, [zamontowany]);

  return (
    <div ref={miejsce} className="nl-foto-m" data-tk="img">
      <button
        ref={przycisk}
        type="button"
        className="nl-foto-b"
        aria-label={s.powieksz(alt)}
        aria-haspopup="dialog"
        data-pudlo=""
        data-bez-magnesu=""
        data-kursor-ciagnij="kula"
      >
        <span ref={ramka} className="nl-foto nl-sq">
          {/* eslint-disable-next-line @next/next/no-img-element -- gotowe rozmiary webp, bez ponownej kompresji */}
          <img
            ref={obraz}
            src="/newsletter/zdjecie-1280.webp"
            srcSet="/newsletter/zdjecie-640.webp 640w, /newsletter/zdjecie-1280.webp 1280w, /newsletter/zdjecie-1920.webp 1920w"
            sizes="(max-width: 1000px) 92vw, 850px"
            width={1280}
            height={1280}
            alt={alt}
            loading="lazy"
            decoding="async"
            draggable={false}
          />
        </span>
      </button>
      {zamontowany &&
        createPortal(
          <div ref={nakladka} className="nl-duzy" role="dialog" aria-modal="true" aria-label={alt} data-lenis-prevent="" tabIndex={-1}>
            <div ref={tlo} className="nl-duzy-tlo" />
            {/* eslint-disable-next-line @next/next/no-img-element -- duże zdjęcie bez WebGL, wczytywane dopiero przy otwarciu */}
            <img ref={duzy} className="nl-duzy-img" alt="" draggable={false} decoding="async" />
            <button ref={x} type="button" className="nl-x" aria-label={s.zamknijZdjecie} onClick={() => api.current?.zamknij()}>
              <Ikona nazwa="x" className="ikona" />
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
}
