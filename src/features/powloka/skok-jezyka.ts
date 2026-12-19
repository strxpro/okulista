import { sciezka, type Jezyk } from "@/i18n/jezyki";

/*
 * Zmiana języka z przełącznika (menu, stopka, 404). Inny język to inny parametr głównego layoutu, więc Next i tak
 * ładuje nowy dokument; router.replace najpierw renderował nowe drzewo, które zjadało zapis pozycji, i strona
 * lądowała na górze. Tu od razu pełne przejście, a zapis pozycji ma format JezykProvider (src/i18n/klient.tsx),
 * który po załadowaniu wraca do tej samej sekcji.
 */
const KLUCZ_POZYCJI = "dobner:jezyk-pozycja";

export function przejdzNaJezyk(j: Jezyk, bez: string) {
  let n: HTMLElement | null = null;
  for (const s of Array.from(document.querySelectorAll<HTMLElement>("[data-sekcja][id]"))) {
    if (s.getBoundingClientRect().top <= innerHeight * 0.4) n = s;
  }
  try {
    sessionStorage.setItem(KLUCZ_POZYCJI, JSON.stringify({ sciezka: bez, sekcja: n?.id ?? null, dy: n ? -n.getBoundingClientRect().top : 0, y: scrollY }));
  } catch {
    /* bez sessionStorage: język i tak się zmieni, tylko od góry strony */
  }
  location.assign(sciezka(j, bez) + location.search);
}
