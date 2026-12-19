/*
 * Adresy ścian z tynkiem. Ściany z hero (sciana-a-*) idą z optymalizatora obrazów (AVIF albo WebP) w pełnych 888 px
 * (w=1080, optymalizator nie powiększa), jakość 90: ok. 97 KB zamiast 141 KB WebP i ok. 90% ostrości oryginału
 * (jakość 75 już wyraźnie miękła, warianty 640/828 px dawały na komputerze ok. połowę ostrości; sprawdzone 18.12).
 * Te same pliki niżej na stronie (wizyta, soczewki, stopka, strony prawne) biorą ten sam adres: jedno pobranie
 * z pamięci przeglądarki i ten sam wygląd co w hero. Pozostałe ściany zostają w oryginale.
 */
const Z_HERO = new Set(["sciana-a-l", "sciana-a-l-2", "sciana-a-p", "sciana-a-p-2"]);

/** adres ściany z optymalizatora (tak jak w hero) */
export const tynk = (plik: string) => `/_next/image?url=${encodeURIComponent(`/sciany/${plik}.webp`)}&w=1080&q=90`;

/** adres ściany: z optymalizatora, gdy ten sam plik leży w hero, inaczej oryginał z /sciany */
export const scianaSrc = (plik: string) => (Z_HERO.has(plik) ? tynk(plik) : `/sciany/${plik}.webp`);
