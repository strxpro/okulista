"use client";
/* eslint-disable @next/next/no-img-element -- ściany (z optymalizatora, tynk()) i pary to tło w zwykłym img */

import { Fragment, useEffect, useRef, type CSSProperties, type MouseEvent } from "react";
import { PrzyciskLink } from "@/components/ui/przycisk";
import { WarstwySzkla } from "@/components/ui/szklo";
import { useSlowa } from "@/i18n/klient";
import { slowaKina } from "@/i18n/kino";
import { zl } from "@/i18n/slownik";
import { useWidoczny } from "@/lib/hooki";
import { przewinDo } from "@/lib/przewijanie";
import { clamp } from "@/lib/ruch";
import { skocz } from "@/lib/skocz";
import { rejestr, stanStrony, szyna } from "@/lib/szyna";
import { tynk } from "@/lib/tynk";
import { stworzKaruzele, type Karuzela, type Oprawka } from "./karuzela";
import { SKRYPT_DECYZJI, WARSTWA_WEJSCIA, podepnijWejscie } from "./wejscie";

/*
 * HERO: preloader "Wejście" (wejscie.ts) i karuzela sześciu oprawek (karuzela.ts). Rozpiska: kino.js, karuzela.js.
 *
 * Preloader gra przy każdym pełnym wczytaniu i odświeżeniu strony (od 18.12; wcześniej tylko przy pierwszej wizycie), nie gra
 * przy prefers-reduced-motion, przy wejściu z linku do sekcji (/#wizyta) ani przy nawigacji wewnątrz strony.
 * Decyzję podejmuje mały skrypt w HTML, zanim przeglądarka cokolwiek namaluje: ustawia data-wejscie="gra" na sekcji,
 * a CSS od razu pokazuje kartkę z rozmytym logo (bez mignięcia hero i bez przesunięć układu).
 * Stany sekcji: brak atrybutu (zwykłe wejście: wiersze wchodzą z rozmycia), "gra" (kartka, strona schowana),
 * "pokaz" (logo ląduje, strona się pokazuje), "koniec". data-logo="czeka": h1 czeka pod lecącym logo.
 * ?wejscie w adresie wymusza wejście (pokaz dla klienta).
 */
/* Kiedy wejście gra, reszta strony poza treścią czeka (menu, dolny pasek, lupa, czat), także zanim ożyje JS. Ta reguła ma
   :has na body, więc po wejściu jest wyłączana: inaczej każda zmiana tekstu liczyłaby style całej strony (ok. 35 ms). */
const CISZA =
  'body:has(.kn-start[data-wejscie="gra"]) > :not(main, script, style, link, template, next-route-announcer, nextjs-portal) { visibility: hidden }';
const ZAPYTANIE_MNIEJ = "(prefers-reduced-motion: reduce)";

/** Drugie światło na tynku idzie za kursorem i powoli samo. */
class Swiatlo {
  private swiatla: HTMLElement[];
  private x = 0.5;
  private c = 0.5;
  private ost = -1;
  constructor(sekcja: HTMLElement) {
    this.swiatla = Array.from(sekcja.querySelectorAll<HTMLElement>(".kn-swiatlo2"));
    addEventListener("pointermove", this.naKursor, { passive: true });
  }
  private naKursor = (e: PointerEvent) => {
    this.x = e.clientX / innerWidth;
  };
  klatka(n: number, mniej: boolean) {
    const cel = mniej ? 0.5 : clamp(this.x * 0.8 + 0.1 + Math.sin(n / 5200) * 0.18);
    this.c += (cel - this.c) * 0.03;
    if (Math.abs(this.c - this.ost) <= 0.004) return;
    this.ost = this.c;
    for (const s of this.swiatla) s.style.opacity = this.c.toFixed(3);
  }
  zniszcz() {
    removeEventListener("pointermove", this.naKursor);
  }
}

/* tynk hero to największy element pierwszego ekranu (LCP): z optymalizatora obrazów (lib/tynk.ts, pełne 888 px, jakość 90,
   ok. 97 KB zamiast 141 KB WebP). Bez mniejszych wariantów: telefon (66svh x DPR 3) i tak bierze największy, a komputer
   z 640/828 px dostawał wyraźnie miększe ziarno tynku (ok. połowa ostrości oryginału na ekranie 1440 i 1920) */

/** tyle oprawek leży w hero (karuzela.json) */
const PARY = [0, 1, 2, 3, 4, 5];
export function Hero({ oprawki }: { oprawki: Oprawka[] }) {
  const s = useSlowa(slowaKina);
  const sekcja = useRef<HTMLElement>(null);
  const scena = useRef<{ karuzela: Karuzela; swiatlo: Swiatlo } | null>(null);
  /* karuzela żyje poza Reactem: najświeższe teksty i ceny czyta stąd */
  const dane = useRef({ s, oprawki });
  useEffect(() => {
    dane.current = { s, oprawki };
    scena.current?.karuzela.tlumacz();
  }, [s, oprawki]);

  useEffect(() => {
    const sek = sekcja.current;
    if (!sek) return;
    const q = <T extends Element>(sel: string) => sek.querySelector<T>(sel);
    const h1 = q<HTMLElement>(".kn-h1");
    const uch = q<HTMLElement>(".kz-uchwyt"),
      cien = q<HTMLElement>(".kz-cien"),
      podpis = q<HTMLElement>(".kz-podpis"),
      nazwa = q<HTMLElement>(".kz-nazwa"),
      cena = q<HTMLElement>(".kz-cena"),
      zobacz = q<HTMLButtonElement>(".kz-zobacz"),
      [wstecz, dalej] = Array.from(sek.querySelectorAll<HTMLButtonElement>(".kz-strz")),
      live = q<HTMLElement>(".kz-live"),
      plotno = q<HTMLElement>(".kz-scena");
    if (!h1) return;
    if (!uch || !cien || !podpis || !nazwa || !cena || !zobacz || !wstecz || !dalej || !live || !plotno) return;

    const karuzela = stworzKaruzele(
      {
        sekcja: sek,
        pary: Array.from(sek.querySelectorAll<HTMLElement>(".kz-para")),
        chwyty: [uch, ...sek.querySelectorAll<HTMLElement>(".kz-chwyt")],
        cien,
        podpis,
        nazwa,
        cena,
        zobacz,
        wstecz,
        dalej,
        live,
        scena: plotno,
      },
      {
        oprawka: (id) => dane.current.oprawki.find((o) => o.id === id) ?? null,
        zl,
        opis: (n, c, obraca) => dane.current.s.hero.obrot(n, c, obraca),
        opisZobacz: (n, c) => dane.current.s.hero.pokaz(n, c),
        otworz: (id, zrodlo) => {
          szyna.emit("galeria:otworz", { id });
          if (!rejestr.galeria) skocz("oprawki", { etykieta: dane.current.s.hero.teleOprawki, zrodlo });
        },
      },
    );
    const swiatlo = new Swiatlo(sek);
    scena.current = { karuzela, swiatlo };
    if (process.env.NODE_ENV !== "production") Object.assign(window, { __karuzela: karuzela });
    /* klatki oprawek dopiero, gdy zdjęcia wejścia już są (pierwsza wizyta), inaczej od razu */
    let laduje = false;
    const zaladuj = () => {
      if (laduje) return;
      laduje = true;
      karuzela.wczytaj().catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        console.warn("Bez karuzeli:", e instanceof Error ? e.message : e);
        sek.classList.add("kn-bez-karuzeli");
      });
    };

    /*
     * Wejście gra samo (skrypt w HTML, wejscie.ts: rusza z pierwszym malowaniem, zatrzymuje przewijanie, obsługuje "Pomiń").
     * Tu tylko powłoka: menu, pasek i czat czekają do chwili, gdy strona się pokazuje. Przy kolejnej wizycie karuzela od razu.
     */
    const cisza = q<HTMLStyleElement>(".kn-cisza");
    const glos = () => {
      if (cisza) cisza.media = "not all";
    };
    const wejscie = podepnijWejscie(sek, {
      pokaz: () => {
        glos();
        /* "Pomiń" znika razem z kartką: fokus przechodzi na tytuł, nie ginie na body */
        if (document.activeElement?.classList.contains("kn-pomin")) h1.focus({ preventScroll: true });
        stanStrony.ustaw({ wejscie: false });
      },
      koniec: () => {
        zaladuj();
        karuzela.wejdz();
      },
      siec: zaladuj,
    });
    if (wejscie.trwa) {
      przewinDo(0, { natychmiast: true });
      stanStrony.ustaw({ wejscie: true });
    } else glos();

    return () => {
      wejscie.odepnij();
      if (wejscie.trwa) stanStrony.ustaw({ wejscie: false });
      karuzela.zniszcz();
      swiatlo.zniszcz();
      scena.current = null;
    };
  }, []);

  useWidoczny(sekcja, (n) => {
    const sc = scena.current;
    if (!sc) return;
    sc.karuzela.klatka(n);
    sc.swiatlo.klatka(n, matchMedia(ZAPYTANIE_MNIEJ).matches);
  });

  /* "Umów wizytę": sekcja Wizyta sama się pokazuje (szyna "wizyta:pokaz"); zanim się zarejestruje (albo bez JS) zwykły
     link do #wizyta z teleportem */
  const umow = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!rejestr.wizyta || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    /* teleport rośnie z klikniętego guzika (Safari nie daje linkowi fokusu po kliknięciu) */
    szyna.emit("wizyta:pokaz", { zrodlo: e.currentTarget });
  };

  const pierwsza = oprawki.find((o) => o.id === "dobner-panto") ?? oprawki[0],
    miasta = s.hero.miasta.split(" · ");

  return (
    <section id="start" ref={sekcja} data-sekcja data-pelny className="kn-start" aria-labelledby="kn-tytul" suppressHydrationWarning>
      {/* decyzja o wejściu zapada przed pierwszym malowaniem (skrypt w HTML; przy nawigacji w aplikacji się nie wykonuje) */}
      <style className="kn-cisza" dangerouslySetInnerHTML={{ __html: CISZA }} />
      <div hidden dangerouslySetInnerHTML={{ __html: SKRYPT_DECYZJI }} />
      <div className="kn-tlo" aria-hidden="true">
        <img className="kn-bok-l" src={tynk("sciana-a-l")} alt="" width={888} height={1350} fetchPriority="high" draggable={false} />
        <img className="kn-bok-l kn-swiatlo2" src={tynk("sciana-a-l-2")} alt="" width={888} height={1350} loading="lazy" draggable={false} />
        <img className="kn-bok-p" src={tynk("sciana-a-p")} alt="" width={888} height={1350} fetchPriority="high" draggable={false} />
        <img className="kn-bok-p kn-swiatlo2" src={tynk("sciana-a-p-2")} alt="" width={888} height={1350} loading="lazy" draggable={false} />
      </div>
      <div className="kn-uklad">
        <h1 id="kn-tytul" className="kn-h1" tabIndex={-1}>
          <span className="vh">Optyka Dobner</span>
          <span className="kn-w" aria-hidden="true">
            OPTYKA
          </span>
          <span className="kn-w" aria-hidden="true">
            DOBNER
          </span>
        </h1>
        <p className="kn-rzad kn-r1 kn-wejdz" style={{ "--i": 0 } as CSSProperties}>
          {s.hero.rzad1}
        </p>
        <p className="kn-rzad kn-r2 kn-wejdz" style={{ "--i": 1 } as CSSProperties}>
          {s.hero.rzad2}
        </p>
        <p className="kn-rzad kn-r3 kn-wejdz" style={{ "--i": 2 } as CSSProperties}>
          {miasta.map((m, i) => (
            <Fragment key={m}>
              {i > 0 && <span className="kn-kropka">·</span>}
              {m}
            </Fragment>
          ))}
        </p>
        <div className="kn-akcje kn-wejdz" style={{ "--i": 3 } as CSSProperties}>
          <PrzyciskLink href="#wizyta" tele={s.hero.teleWizyta} wariant="ciemny" onClick={umow}>
            {s.hero.umow}
          </PrzyciskLink>
          <PrzyciskLink href="#oprawki" tele={s.hero.teleOprawki}>
            {s.hero.zobacz}
          </PrzyciskLink>
        </div>
      </div>

      {/* karuzela oprawek: prowadzi ją karuzela.ts (style, teksty podpisu), React tylko buduje elementy */}
      <div className="karuzela">
        {PARY.map((i) => (
          <div key={i} className="kz-para" aria-hidden="true">
            <canvas />
          </div>
        ))}
        {/* telefon i tablet: wspólne płótno 3D wkłada tu karuzela.ts */}
        <div className="kz-scena" aria-hidden="true" />
        {PARY.slice(1).map((i) => (
          <div key={i} className="kz-chwyt" data-kursor-ciagnij="kula" aria-hidden="true" />
        ))}
        <i className="kz-cien" aria-hidden="true" />
        <div className="kz-uchwyt" data-kursor-ciagnij="kula" tabIndex={0} role="button" aria-label={s.hero.teleOprawki} />
        <div className="kz-podpis glass" role="group" aria-label={s.hero.oprawki}>
          <WarstwySzkla />
          <button className="kz-strz" type="button" aria-label={s.hero.poprzednia}>
            <svg className="ikona" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M14.5 6l-6 6 6 6" />
            </svg>
          </button>
          <button className="kz-zobacz" type="button">
            <span className="kz-nazwa" suppressHydrationWarning>
              {pierwsza?.nazwa}
            </span>
            <span className="kz-linia">
              <span className="kz-cena" suppressHydrationWarning>
                {pierwsza ? zl(pierwsza.cena) : ""}
              </span>
              <span className="kz-cta">
                {s.hero.cta}
                <svg className="ikona" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </span>
            </span>
            {/* stała szerokość podpisu = najdłuższa nazwa: szkło nie skacze przy zmianie oprawki */}
            <span className="kz-miara" aria-hidden="true">
              {oprawki.map((o) => (
                <span key={o.id}>{o.nazwa}</span>
              ))}
            </span>
          </button>
          <button className="kz-strz" type="button" aria-label={s.hero.nastepna}>
            <svg className="ikona" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9.5 6l6 6-6 6" />
            </svg>
          </button>
        </div>
        <p className="vh kz-live" aria-live="polite" />
      </div>

      {/* bez warstw szkła: ich kształt liczy się po hydratacji, w środku obrotu okularów, i zatrzymywał obraz przy pierwszej wizycie */}
      <button type="button" className="btn solid s kn-pomin">
        {s.pomin}
      </button>

      {/* cała warstwa z własnym skryptem: gra przed hydratacją, React w nią nie zagląda */}
      <div className="kn-kino" aria-hidden="true" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: WARSTWA_WEJSCIA }} />
    </section>
  );
}
