import type { SVGProps } from "react";

/*
 * Monogram OD: cienkie O i D połączone mostkiem, razem wyglądają jak okulary (to samo co icon.svg, cieńsza kreska).
 * Kolor = currentColor. Działa na serwerze i w przeglądarce.
 */
export function LogoOD({ grubosc = 2.6, ...reszta }: SVGProps<SVGSVGElement> & { grubosc?: number }) {
  return (
    <svg viewBox="8.5 18.5 49 27" fill="none" stroke="currentColor" strokeWidth={grubosc} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...reszta}>
      <circle cx="22" cy="32" r="11" />
      <path d="M38 21h5.5a11 11 0 0 1 0 22H38z" />
      <path d="M33 29.6c1.4-1.7 3.6-1.7 5 0" />
    </svg>
  );
}

/** SVG monogramu jako tekst (ikony i obrazki z next/og). jasny = jasne kreski na ciemnym tle. */
export function svgMonogramu(o: { tlo?: string; kreska?: string; grubosc?: number; zaokraglenie?: number } = {}): string {
  const tlo = o.tlo ?? "#161514",
    kreska = o.kreska ?? "#f5f4f1",
    g = o.grubosc ?? 4.2,
    r = o.zaokraglenie ?? 0;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
    (tlo === "none" ? "" : `<rect width="64" height="64" rx="${r}" fill="${tlo}"/>`) +
    `<g fill="none" stroke="${kreska}" stroke-width="${g}" stroke-linecap="round" stroke-linejoin="round">` +
    `<circle cx="22" cy="32" r="11"/><path d="M38 21h5.5a11 11 0 0 1 0 22H38z"/><path d="M33 29.6c1.4-1.7 3.6-1.7 5 0"/></g></svg>`
  );
}
