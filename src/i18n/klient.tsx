"use client";

import { createContext, use, useCallback, useEffect, useMemo, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { przewinDo } from "@/lib/przewijanie";
import { DOMYSLNY, sciezka, sciezkaBezJezyka, type Jezyk } from "./jezyki";
import { t, type Ksztalt, type Slowa, type Slownik } from "./slownik";

type Kontekst = { jezyk: Jezyk };
const JezykKontekst = createContext<Kontekst>({ jezyk: DOMYSLNY });

const KLUCZ_POZYCJI = "dobner:jezyk-pozycja";
type Pozycja = { sciezka: string; sekcja: string | null; dy: number; y: number };

/** Ustawia język dla komponentów klienta. Wstawiony raz w app/[lang]/layout.tsx. */
export function JezykProvider({ jezyk, children }: { jezyk: Jezyk; children: ReactNode }) {
  const wartosc = useMemo(() => ({ jezyk }), [jezyk]);

  /* po zmianie języka wróć do tej samej sekcji (teksty mają inną długość, więc sam scrollY by nie wystarczył) */
  useEffect(() => {
    let zapis: Pozycja | null = null;
    try {
      const surowe = sessionStorage.getItem(KLUCZ_POZYCJI);
      if (surowe) zapis = JSON.parse(surowe) as Pozycja;
      sessionStorage.removeItem(KLUCZ_POZYCJI);
    } catch {
      return;
    }
    if (!zapis || zapis.sciezka !== sciezkaBezJezyka(location.pathname)) return;
    const el = zapis.sekcja ? document.getElementById(zapis.sekcja) : null;
    const cel = el ? el.getBoundingClientRect().top + scrollY + zapis.dy : zapis.y;
    przewinDo(cel, { natychmiast: true });
  }, [jezyk]);

  return <JezykKontekst value={wartosc}>{children}</JezykKontekst>;
}

/** Bieżący język w komponencie klienta. */
export function useJezyk(): Jezyk {
  return use(JezykKontekst).jezyk;
}

/** Słowa danego słownika w bieżącym języku: const s = useSlowa(slowaOprawek). */
export function useSlowa<T extends Slowa>(s: Slownik<T>): Ksztalt<T> {
  const jezyk = useJezyk();
  return t(s, jezyk);
}

/** Najwyższa sekcja (element z id i atrybutem data-sekcja), której górna krawędź jest nad środkiem ekranu. */
function biezacaSekcja(): { id: string | null; dy: number } {
  const sekcje = Array.from(document.querySelectorAll<HTMLElement>("[data-sekcja][id]"));
  let najlepsza: HTMLElement | null = null;
  for (const s of sekcje) {
    if (s.getBoundingClientRect().top <= innerHeight * 0.4) najlepsza = s;
  }
  if (!najlepsza) return { id: null, dy: 0 };
  return { id: najlepsza.id, dy: -najlepsza.getBoundingClientRect().top };
}

/**
 * Zmiana języka: zmienia adres (/ -> /en -> /it) i zostaje w tej samej sekcji.
 * const zmienJezyk = useZmienJezyk(); <button onClick={() => zmienJezyk("en")}>
 */
export function useZmienJezyk(): (nowy: Jezyk) => void {
  const router = useRouter();
  const pathname = usePathname();
  return useCallback(
    (nowy: Jezyk) => {
      const bez = sciezkaBezJezyka(pathname);
      const { id, dy } = biezacaSekcja();
      try {
        const poz: Pozycja = { sciezka: bez, sekcja: id, dy, y: scrollY };
        sessionStorage.setItem(KLUCZ_POZYCJI, JSON.stringify(poz));
      } catch {
        /* tryb prywatny bez sessionStorage: zmiana języka i tak działa, tylko bez powrotu do sekcji */
      }
      router.replace(sciezka(nowy, bez) + location.search, { scroll: false });
    },
    [router, pathname],
  );
}
