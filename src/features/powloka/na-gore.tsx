"use client";

import { useEffect, useState } from "react";
import { WarstwySzkla } from "@/components/ui/szklo";
import { useSlowa } from "@/i18n/klient";
import { slowaPowloki } from "@/i18n/powloka";
import { naPrzewijanie, przewinDo } from "@/lib/przewijanie";
import { stanStrony, useMagazyn } from "@/lib/szyna";
import { cn } from "@/lib/utils";

/*
 * Powrót na górę: na samym dole strony z lewej strony przycisku kontaktu wyrasta szklane kółko tej samej wysokości,
 * ze strzałką, która spokojnie płynie w górę. Znika, gdy dół strony odjeżdża. Na bardzo wąskim telefonie stoi nad
 * paskiem, naprzeciwko kropli czatu (powloka.css, .pw-gora).
 */
const WCHODZI = 110,
  SCHODZI = 240;

export function NaGore() {
  const s = useSlowa(slowaPowloki);
  const [dol, setDol] = useState(false);
  const warstwa = useMagazyn(stanStrony, (x) => x.wejscie || x.lupa || x.podglad || x.menu);

  useEffect(() => {
    let raf = 0,
      maks = 0,
      jest = false;
    /* przy przewijaniu tylko porównanie liczb: wysokość strony czytana w każdej klatce zmuszała do liczenia układu */
    const ocen = (y: number) => {
      const zostalo = maks - y,
        /* krótka strona (404) nie potrzebuje powrotu na górę */
        teraz = maks > innerHeight * 0.6 && zostalo < (jest ? SCHODZI : WCHODZI);
      if (teraz !== jest) setDol((jest = teraz));
    };
    const licz = () => {
      raf = 0;
      maks = document.documentElement.scrollHeight - innerHeight;
      ocen(scrollY);
    };
    const plan = () => {
      if (!raf) raf = requestAnimationFrame(licz);
    };
    const odpisz = naPrzewijanie(ocen);
    /* wysokość strony zmienia się też bez przewijania: inna strona, rozwinięte pytania */
    const ro = new ResizeObserver(plan);
    ro.observe(document.body);
    addEventListener("resize", plan);
    plan();
    return () => {
      cancelAnimationFrame(raf);
      odpisz();
      ro.disconnect();
      removeEventListener("resize", plan);
    };
  }, []);

  const widac = dol && !warstwa;
  return (
    <button
      type="button"
      className={cn("pw-gora glass", widac && "on")}
      aria-label={s.stopka.wGore}
      inert={!widac || undefined}
      data-bez-magnesu
      onClick={() => {
        przewinDo(0);
        document.getElementById("tresc")?.focus({ preventScroll: true });
      }}
    >
      <WarstwySzkla />
      <span aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path d="M12 19V5.5" />
          <path d="M6 11.2l6-6 6 6" />
        </svg>
      </span>
    </button>
  );
}
