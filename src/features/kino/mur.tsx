"use client";
/* eslint-disable @next/next/no-img-element -- kafle muru: zdjęcie z paralaksą wewnątrz przyciętej ramki */

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { WarstwySzkla } from "@/components/ui/szklo";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { useJezyk, useSlowa } from "@/i18n/klient";
import { slowaKina } from "@/i18n/kino";
import { tekst, zl } from "@/i18n/slownik";
import { NAZWY_KATOW } from "@/lib/galeria";
import { bezKlatki, okno, wKlatce, type Zadanie } from "@/lib/klatka";
import { clamp, czyDotyk } from "@/lib/ruch";
import { skocz } from "@/lib/skocz";
import { squircle } from "@/lib/squircle";
import { rejestr, stanStrony, szyna } from "@/lib/szyna";
import { KOLUMNY, kolumnyDla, ulozMur, type Ujecie } from "./mur-uklad";

/*
 * NOWOŚCI: mur zdjęć, który płynie (rozpiska: galeria.js, galeria.css). Kafle to ujęcia nowych oprawek w ich kolorach.
 * Kolumny przy przewijaniu płyną z różną prędkością i opóźnieniem, w spoczynku oddychają o dwa piksele, zdjęcie w kaflu
 * jedzie lekko w przeciwną stronę. Kolumny spięte dużym kaflem płyną razem, więc nic na siebie nie najeżdża.
 * Kafel otwiera podgląd tej oprawki w tym kolorze i od tego ujęcia (szyna "galeria:otworz"), a po zamknięciu zdjęcie
 * i fokus wracają na kafel. Układ jest w procentach (mur-uklad.ts), więc JS zmienia tylko transform.
 * Na dotyku mur nie płynie: osiem kafli i osiem zdjęć w osobnych warstwach zacinało palec. Zostaje wejście kafli falą.
 */
export type KafelNowosci = {
  id: string;
  nazwa: string;
  cena: number;
  ujecie: Ujecie;
  kolor: { slug: string; nazwa: { pl: string; en: string; it: string }; hex: string };
  src: string;
};

const PREDKOSC = [0.95, -0.6, 0.45, -0.9, 0.7],
  SPREZYNA = [7.5, 4.6, 9.5, 5.6, 8.4],
  ODSUNIECIE = 6;
const pr = (v: number) => `${(v * 100).toFixed(4)}%`;

export function MurNowosci({ kafle }: { kafle: KafelNowosci[] }) {
  const s = useSlowa(slowaKina),
    jezyk = useJezyk();
  const mur = useRef<HTMLDivElement>(null);
  const podpis = kafle.map((t) => t.ujecie).join(",");
  const uklady = useMemo(() => KOLUMNY.map((k) => ({ k, ...ulozMur(podpis.split(",") as Ujecie[], k) })), [podpis]);
  const [zdjecia, setZdjecia] = useState(false);

  /*
   * Zdjęcia muru dopiero po pierwszym ekranie (load i chwila spokoju). Mur stoi 1,3 do 1,6 ekranu niżej, a leniwe <img>
   * przeglądarka i tak pobierała od razu: na wolnym łączu kilkanaście zdjęć zabierało pasmo zdjęciom hero (LCP).
   * Kto od razu przewija, dostaje je wcześniej: obserwator z zapasem odpala, zanim mur wejdzie na ekran.
   */
  useEffect(() => {
    const m = mur.current;
    if (zdjecia || !m) return;
    let bez = 0,
      czas = 0;
    const daj = () => setZdjecia(true);
    const blisko = new IntersectionObserver((es) => void (es.some((e) => e.isIntersecting) && daj()), { rootMargin: "20% 0px" });
    blisko.observe(m);
    const spokoj = () => {
      /* Safari do niedawna nie miał requestIdleCallback */
      if (typeof requestIdleCallback === "function") bez = requestIdleCallback(daj, { timeout: 1500 });
      else czas = window.setTimeout(daj, 200);
    };
    if (document.readyState === "complete") spokoj();
    else addEventListener("load", spokoj, { once: true });
    return () => {
      blisko.disconnect();
      removeEventListener("load", spokoj);
      if (bez) cancelIdleCallback(bez);
      clearTimeout(czas);
    };
  }, [zdjecia]);

  useEffect(() => {
    const m = mur.current;
    if (!m) return;
    const mniej = matchMedia("(prefers-reduced-motion: reduce)");
    const el = Array.from(m.querySelectorAll<HTMLElement>(".nm-k")).map((k) => ({
      k,
      foto: k.querySelector<HTMLElement>(".nm-foto")!,
      img: k.querySelector("img")!,
      fokus: k.querySelector<SVGSVGElement>(".nm-fokus")!,
      py: NaN,
      pi: NaN,
    }));
    const czasy = new Set<number>();

    /* gładkie narożniki zdjęcia i obrysu fokusu: ten sam kształt, odsunięty na zewnątrz o stałe 6 px */
    const tnij = new ResizeObserver((es) => {
      for (const e of es) {
        const t = el.find((x) => x.foto === e.target),
          w = t?.foto.offsetWidth ?? 0,
          h = t?.foto.offsetHeight ?? 0;
        if (!t || !w || !h) continue;
        const r = parseFloat(getComputedStyle(t.foto).getPropertyValue("--r")) || 24,
          d = 2 * ODSUNIECIE;
        t.foto.style.clipPath = `path("${squircle(w, h, r)}")`;
        t.fokus.setAttribute("width", String(w + d));
        t.fokus.setAttribute("height", String(h + d));
        t.fokus.firstElementChild?.setAttribute("d", squircle(w + d, h + d, r + ODSUNIECIE));
      }
    });
    el.forEach((t) => tnij.observe(t.foto));

    /* fala: kafle, które razem wchodzą na ekran, odsłaniają się po kolei, od góry i od lewej */
    const fala = mniej.matches
      ? null
      : new IntersectionObserver(
          (es) => {
            es.filter((e) => e.isIntersecting)
              .map((e) => e.target as HTMLElement)
              .sort((a, b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft)
              .forEach((k, i) => {
                fala?.unobserve(k);
                k.style.setProperty("--d", `${Math.min(i, 7) * 80}ms`);
                k.setAttribute("data-jest", "");
                k.setAttribute("data-wchodzi", "");
                const id = window.setTimeout(() => {
                  czasy.delete(id);
                  k.removeAttribute("data-wchodzi");
                }, 2100 + i * 80);
                czasy.add(id);
              });
          },
          { rootMargin: "0px 0px -6% 0px", threshold: 0.04 },
        );
    if (fala) {
      m.setAttribute("data-fala", "");
      el.forEach((t) => fala.observe(t.k));
    }

    const dotyk = czyDotyk();
    let widoczny = false,
      stoj = stanStrony.pobierz().podglad,
      raf = false,
      last = 0,
      r = m.getBoundingClientRect();
    const G = PREDKOSC.map((p, j) => ({ p, k: SPREZYNA[j], y: 0, faza: j * 1.9, okres: 2400 + j * 410 }));
    /* wspólna klatka: pomiar muru razem z innymi pomiarami, zapisy po nich (bez liczenia układu w środku klatki) */
    const krok = (n: number) => {
      raf = false;
      const dt = Math.min(0.05, last ? (n - last) / 1000 : 0.016);
      last = n;
      const { w: vw, h: vh } = okno(),
        U = uklady.find((u) => u.k === kolumnyDla(vw)) ?? uklady[0],
        p = clamp((r.top + r.height / 2 - vh / 2) / ((vh + r.height) / 2), -1, 1),
        A = clamp(vh * 0.055, 22, 52) * (U.grup < 3 ? 0.7 : 1);
      for (const g of G) g.y += (g.p * A * p + Math.sin(n / g.okres + g.faza) * 2.2 - g.y) * (1 - Math.exp(-dt * g.k));
      U.miejsca.forEach((q, i) => {
        const t = el[i];
        if (!t) return;
        const y = G[q.grupa].y,
          H = q.h * r.height;
        if (!(Math.abs(y - t.py) <= 0.04)) {
          /* płasko (nie 3d): z dala od ekranu kafel wraca do warstwy strony, warstwę daje tylko will-change przy data-plynie */
          t.k.style.transform = `translate(0,${y.toFixed(2)}px)`;
          t.py = y;
        }
        const iy = -clamp((r.top + q.y * r.height + H / 2 + y - vh / 2) / (vh / 2 + H / 2), -1, 1) * H * 0.034;
        if (!(Math.abs(iy - t.pi) <= 0.04)) {
          t.img.style.translate = `0 ${iy.toFixed(2)}px`;
          t.pi = iy;
        }
      });
      if (widoczny && !stoj && !mniej.matches) {
        raf = true;
        wKlatce(zadanie);
      }
    };
    const zadanie: Zadanie = {
      czytaj: () => {
        r = m.getBoundingClientRect();
      },
      pisz: krok,
    };
    const ruszaj = () => {
      if (raf || dotyk || !widoczny || stoj || mniej.matches) return;
      last = 0;
      raf = true;
      wKlatce(zadanie);
    };
    const zmiana = () => {
      if (mniej.matches) {
        bezKlatki(zadanie);
        raf = false;
        fala?.disconnect();
        m.removeAttribute("data-fala");
        el.forEach((t) => {
          t.k.style.transform = t.img.style.translate = "";
          t.py = t.pi = NaN;
        });
      } else ruszaj();
    };
    mniej.addEventListener("change", zmiana);
    const io = new IntersectionObserver(
      (es) => {
        widoczny = es[es.length - 1].isIntersecting;
        /* własne warstwy kafli (kino.css) tylko przy ekranie: daleko od muru każda klatka przewijania składa ich 70 mniej */
        m.toggleAttribute("data-plynie", widoczny && !dotyk && !mniej.matches);
        ruszaj();
      },
      { rootMargin: "120px 0px" },
    );
    io.observe(m);
    const odpisz = stanStrony.subskrybuj(() => {
      const p = stanStrony.pobierz().podglad;
      if (p === stoj) return;
      stoj = p;
      ruszaj();
    });

    return () => {
      bezKlatki(zadanie);
      tnij.disconnect();
      fala?.disconnect();
      io.disconnect();
      odpisz();
      czasy.forEach((id) => clearTimeout(id));
      mniej.removeEventListener("change", zmiana);
    };
  }, [uklady]);

  const styl = (i: number) => {
    const v: Record<string, string> = {};
    for (const { k, miejsca } of uklady) {
      const q = miejsca[i];
      if (!q) {
        v[`--p${k}`] = "none";
        continue;
      }
      v[`--x${k}`] = pr(q.x);
      v[`--y${k}`] = pr(q.y);
      v[`--w${k}`] = pr(q.w);
      v[`--h${k}`] = pr(q.h);
      v[`--r${k}`] = q.duzy ? "30px" : k === 2 ? "18px" : "24px";
    }
    return v as CSSProperties;
  };

  return (
    <div
      ref={mur}
      className="wrap nm"
      role="group"
      aria-label={s.nowosci.tor}
      style={Object.fromEntries(uklady.map((u) => [`--ar${u.k}`, u.proporcje.toFixed(5)])) as CSSProperties}
    >
      {kafle.map((t, i) => {
        const kolor = tekst(t.kolor.nazwa, jezyk),
          cena = zl(t.cena);
        return (
          <div key={`${t.id}-${t.ujecie}-${t.kolor.slug}`} className="nm-k" style={styl(i)}>
            <div className="nm-rama glass solid" data-chowaj>
              <WarstwySzkla />
              <button
                type="button"
                className="nm-b"
                data-pudlo
                aria-label={s.nowosci.karta(t.nazwa, cena, `${NAZWY_KATOW[t.ujecie][jezyk]}, ${kolor.toLowerCase()}`)}
                onClick={(e) => {
                  szyna.emit("galeria:otworz", { id: t.id, kolor: t.kolor.slug, ujecie: t.ujecie, zrodlo: e.currentTarget });
                  if (!rejestr.galeria) skocz("oprawki", { etykieta: s.nowosci.tor, zrodlo: e.currentTarget });
                }}
              >
                <span className="nm-foto" data-kursor-obraz data-foto>
                  <img src={zdjecia ? t.src : undefined} alt="" draggable={false} decoding="async" loading="lazy" />
                  <span className="nm-info" aria-hidden="true">
                    <b>{t.nazwa}</b>
                    <span className="nm-pod">
                      <i style={{ background: t.kolor.hex }} />
                      <span className="nm-kol">{kolor}</span>
                      <ZmienTekst className="nm-cena" tekst={cena} />
                    </span>
                  </span>
                </span>
              </button>
              <svg className="nm-fokus" aria-hidden="true">
                <path pathLength="1" />
              </svg>
            </div>
          </div>
        );
      })}
    </div>
  );
}