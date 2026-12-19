import type { ReactNode, SVGProps } from "react";
import { cn } from "@/lib/utils";

/*
 * Ikony liniowe z rozpiski (24x24, kreska 2, zaokrąglone końce). Kolor = currentColor, rozmiar = klasa .ikona (22px).
 * <Ikona nazwa="strzalka" />  albo  <Ikona nazwa="szukaj" className="size-5" />
 * Nowe ikony dopisuj tu (ten sam styl: proste linie, bez wypełnień), a nie w funkcjach.
 */
const SCIEZKI = {
  strzalka: <path d="M5 12h14M13 6l6 6-6 6" />,
  wstecz: <path d="M19 12H5M11 6l-6 6 6 6" />,
  powtorz: <path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5" />,
  x: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  ok: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  szukaj: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  oko: (
    <>
      <path d="M2.8 12c2.4-4 5.5-6 9.2-6s6.8 2 9.2 6c-2.4 4-5.5 6-9.2 6s-6.8-2-9.2-6z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  telefon: <path d="M6.5 3.5h3l1.5 4-2 1.3a10 10 0 0 0 6.2 6.2l1.3-2 4 1.5v3a2 2 0 0 1-2 2A15 15 0 0 1 4.5 5.5a2 2 0 0 1 2-2z" />,
  kalendarz: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  pinezka: (
    <>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.4" />
    </>
  ),
  zegar: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  dymek: <path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H11l-4.5 3.5v-3.5h0a2 2 0 0 1-2-2z" />,
  wyslij: <path d="M5 12h12M12 6l6 6-6 6" />,
  /* asystent AI (czat): dwa szkła, które na siebie zachodzą, i mała iskra; nie oko i nie dymek */
  asystent: (
    <>
      <circle cx="8.7" cy="13.2" r="5" />
      <circle cx="15.3" cy="13.2" r="5" />
      <path d="M19.4 1.9c.3 1.6 1 2.3 2.6 2.6-1.6.3-2.3 1-2.6 2.6-.3-1.6-1-2.3-2.6-2.6 1.6-.3 2.3-1 2.6-2.6z" style={{ fill: "currentColor", stroke: "none" }} />
    </>
  ),
  kopiuj: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2.5" />
      <path d="M15.5 8.5V6A1.5 1.5 0 0 0 14 4.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
    </>
  ),
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  uwaga: (
    <>
      <path d="M12 4 2.8 19.5h18.4z" />
      <path d="M12 10v4.5M12 17.2v.3" />
    </>
  ),
  klodka: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </>
  ),
  menu: <path d="M4 8h16M4 16h16" />,
  pulpit: (
    <>
      <rect x="3.5" y="3.5" width="7" height="8" rx="2.2" />
      <rect x="13.5" y="3.5" width="7" height="5" rx="2.2" />
      <rect x="3.5" y="14.5" width="7" height="6" rx="2.2" />
      <rect x="13.5" y="11.5" width="7" height="9" rx="2.2" />
    </>
  ),
  magazyn: (
    <>
      <path d="M3.5 8.2 12 4l8.5 4.2v8.6L12 21l-8.5-4.2z" />
      <path d="M3.5 8.2 12 12.4l8.5-4.2M12 12.4V21" />
    </>
  ),
  zamowienia: (
    <>
      <path d="M6 3.5h12a1.5 1.5 0 0 1 1.5 1.5v15.5l-3-2-2.5 2-2.5-2-2.5 2-2.5-2-2 1.5V5A1.5 1.5 0 0 1 6 3.5z" />
      <path d="M8.5 9h7M8.5 13h5" />
    </>
  ),
  klienci: (
    <>
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M2.8 20c.7-3.5 3.2-5.5 6.2-5.5s5.5 2 6.2 5.5" />
      <path d="M15.5 5.2a3.3 3.3 0 0 1 0 6.6M17.5 14.8c2 .7 3.3 2.4 3.7 5.2" />
    </>
  ),
  pracownicy: (
    <>
      <rect x="4" y="3.5" width="16" height="17" rx="3" />
      <circle cx="12" cy="10" r="3" />
      <path d="M7.5 17.5c.8-2 2.4-3 4.5-3s3.7 1 4.5 3" />
    </>
  ),
  statystyki: (
    <>
      <path d="M3.5 20.5h17" />
      <path d="M6.5 16.5v-5M11 16.5V7M15.5 16.5v-7M19.5 16.5v-12" />
    </>
  ),
  ustawienia: (
    <>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2.2" />
      <circle cx="9" cy="17" r="2.2" />
    </>
  ),
  telegram: (
    <>
      <path d="M20.5 4.5 3.5 11.2l5.6 2 2 5.8 3.3-3.6 4.4 3.1z" />
      <path d="M9.1 13.2 20.5 4.5" />
    </>
  ),
  automat: (
    <>
      <path d="M19.5 12a7.5 7.5 0 0 1-13.2 4.9M4.5 12a7.5 7.5 0 0 1 13.2-4.9" />
      <path d="M17.7 3.5v3.6h-3.6M6.3 20.5v-3.6h3.6" />
    </>
  ),
  swiat: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.4 2.6 3.5 5.4 3.5 8.5s-1.1 5.9-3.5 8.5c-2.4-2.6-3.5-5.4-3.5-8.5s1.1-5.9 3.5-8.5z" />
    </>
  ),
  tarcza: (
    <>
      <path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.6 7 9 4.1-1.4 7-4.7 7-9V6z" />
      <path d="M9 12l2.2 2.2L15.5 10" />
    </>
  ),
  ciezarowka: (
    <>
      <path d="M3.5 6.5h10v9h-10zM13.5 9.5h4l3 3.2v2.8h-7" />
      <circle cx="7" cy="17.5" r="1.8" />
      <circle cx="17" cy="17.5" r="1.8" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type NazwaIkony = keyof typeof SCIEZKI;

export function Ikona({ nazwa, className, ...reszta }: { nazwa: NazwaIkony } & SVGProps<SVGSVGElement>) {
  return (
    <svg className={cn("ikona", className)} viewBox="0 0 24 24" aria-hidden="true" focusable="false" {...reszta}>
      {SCIEZKI[nazwa]}
    </svg>
  );
}
