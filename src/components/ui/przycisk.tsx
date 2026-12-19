"use client";

import Link from "next/link";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentPropsWithoutRef, ComponentPropsWithRef, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { WarstwySzkla } from "./szklo";

/*
 * Przycisk ze szkła, jak .btn w rozpisce.
 *   wariant: "szklo" (jasne, przezroczyste), "ciemny" (czarne pełne szkło, główna akcja), "jasny" (jasne pełne)
 *   rozmiar: "duzy" (62px) albo "maly" (48px)
 * <Przycisk wariant="ciemny" onClick={...}>Umów wizytę</Przycisk>
 * <PrzyciskLink href="#wizyta" tele="Wizyta" wariant="ciemny">Umów wizytę</PrzyciskLink>  (teleport do sekcji)
 * <PrzyciskLink href="/oprawki/kocie">...</PrzyciskLink>  (zwykła nawigacja Next)
 */
export const przyciskKlasy = cva("btn glass", {
  variants: {
    wariant: { szklo: "", ciemny: "dark solid", jasny: "solid" },
    rozmiar: { duzy: "", maly: "s" },
  },
  defaultVariants: { wariant: "szklo", rozmiar: "duzy" },
});

type Warianty = VariantProps<typeof przyciskKlasy> & { ikona?: ReactNode; ikonaPrzed?: ReactNode };

export function Przycisk({
  wariant,
  rozmiar,
  ikona,
  ikonaPrzed,
  className,
  children,
  type = "button",
  ...reszta
}: Warianty & ComponentPropsWithRef<"button">) {
  return (
    <button type={type} className={cn(przyciskKlasy({ wariant, rozmiar }), className)} {...reszta}>
      <WarstwySzkla />
      {ikonaPrzed}
      {children}
      {ikona}
    </button>
  );
}

type LinkProps = Warianty &
  Omit<ComponentPropsWithoutRef<"a">, "href"> & {
    href: string;
    /** nazwa sekcji na ekranie teleportu; działa dla linków "#sekcja" na tej samej stronie */
    tele?: string;
  };

export function PrzyciskLink({ wariant, rozmiar, ikona, ikonaPrzed, className, children, href, tele, ...reszta }: LinkProps) {
  const klasy = cn(przyciskKlasy({ wariant, rozmiar }), className);
  const tresc = (
    <>
      <WarstwySzkla />
      {ikonaPrzed}
      {children}
      {ikona}
    </>
  );
  if (href.startsWith("#") || /^(https?:|mailto:|tel:)/.test(href)) {
    return (
      <a href={href} className={klasy} data-tele={tele} {...reszta}>
        {tresc}
      </a>
    );
  }
  return (
    <Link href={href} className={klasy} data-tele={tele} {...reszta}>
      {tresc}
    </Link>
  );
}
