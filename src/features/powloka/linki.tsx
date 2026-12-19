"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentPropsWithoutRef, MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { JEZYKI, NAZWY_JEZYKOW, sciezka, sciezkaBezJezyka, type Jezyk } from "@/i18n/jezyki";
import { useJezyk } from "@/i18n/klient";
import { przejdzNaJezyk } from "./skok-jezyka";
import { zdarzenie } from "@/lib/api";
import type { SalonId } from "@/lib/typy-wspolne";

/*
 * Małe linki klienta dla stopki, stron prawnych i 404 (komponenty serwera nie znają bieżącej ścieżki).
 */

/** Link do sekcji strony głównej: na stronie głównej zwykłe <a href="#id"> (teleport z nazwą), gdzie indziej Link do "/#id". */
export function LinkSekcji({ id, tele, children, ...reszta }: { id: string; tele?: string; children: ReactNode } & Omit<ComponentPropsWithoutRef<"a">, "href">) {
  const jezyk = useJezyk();
  const glowna = sciezkaBezJezyka(usePathname()) === "/";
  return glowna ? (
    <a href={`#${id}`} data-tele={tele} {...reszta}>
      {children}
    </a>
  ) : (
    <Link href={sciezka(jezyk, `/#${id}`)} {...reszta}>
      {children}
    </Link>
  );
}

/** Języki w stopce: ten sam adres w innym języku, zostaje w tej samej sekcji. */
export function JezykiStopki() {
  const jezyk = useJezyk();
  const bez = sciezkaBezJezyka(usePathname());
  const klik = (e: ReactMouseEvent<HTMLAnchorElement>, j: Jezyk) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (j === jezyk) return;
    zdarzenie("jezyk", { jezyk: j, wartosc: `${jezyk}>${j}` });
    przejdzNaJezyk(j, bez);
  };
  return (
    <ul className="pw-stopka-jezyki">
      {JEZYKI.map((j) => (
        <li key={j}>
          <a href={sciezka(j, bez)} hrefLang={j} lang={j} aria-current={j === jezyk ? "true" : undefined} onClick={(e) => klik(e, j)}>
            {NAZWY_JEZYKOW[j]}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Telefon albo mapa ze statystyką kliknięć (bez ciasteczek). */
export function LinkSalonu({ typ, salon, children, ...reszta }: { typ: "telefon" | "mapa"; salon: SalonId; children: ReactNode } & ComponentPropsWithoutRef<"a">) {
  const jezyk = useJezyk();
  return (
    <a {...reszta} onClick={() => zdarzenie(typ, { salon, sekcja: "stopka", jezyk })}>
      {children}
    </a>
  );
}
