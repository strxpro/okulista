import localFont from "next/font/local";

/*
 * Trzy kroje strony. Zmienne CSS ustawiamy na <html> (klasa `klasyFontow`), a globals.css składa z nich stosy
 * --font-szeryf, --font-tekst i --font-tablica (klasy Tailwind: font-szeryf, font-tekst, font-tablica).
 * Moglan z rozpiski (assets/lokalne) ma licencję tylko osobistą i NIE trafia do strony.
 *
 * Fraunces i Hanken Grotesk leżą w src/fonts (licencja SIL OFL 1.1: OFL-Fraunces.txt, OFL-HankenGrotesk.txt). To bajt w bajt
 * pliki, które next/font/google dawał wersji b32728a (na żywo 19.12.2026: Fraunces 1.000 z osiami opsz 9-144 i wght 100-900,
 * Hanken Grotesk 3.013 z osią wght 100-900), z tymi samymi zakresami unicode, wagami, font-display i preloadem co reguły Google.
 * Budowa nie pyta już Google (Google zmieniał, który plik Hankena daje: raz oś 100-900, raz 400-600), a skróty SHA-256 plików
 * pilnuje `npm run sprawdz` (scripts/czcionki-pl.mjs). Jeden zakres unicode = jedno wywołanie localFont (next/font daje unicode-range
 * na całe wywołanie), więc każdy podzbiór ma swoją rodzinę; stosy w globals.css ustawiają je w kolejności, w jakiej
 * przeglądarka sprawdzała reguły jednej rodziny Google (latin, latin-ext, vietnamese, cyrillic-ext), a na końcu rodziny
 * zapasowe "Fraunces Fallback" i "Hanken Grotesk Fallback" z metrykami Google (też globals.css). Wartości muszą być literałami.
 */
/* nagłówki: oś opsz daje cienki, kontrastowy krój w dużym stopniu i grubszy w małym.
   Pierwszy widok (hero, menu, guziki) nie używa Fraunces, więc bez preloadu: wczyta się z pierwszym nagłówkiem */
export const fraunces = localFont({
  src: [
    { path: "../fonts/fraunces-latin.woff2", weight: "100 900", style: "normal" },
    { path: "../fonts/fraunces-kursywa-latin.woff2", weight: "100 900", style: "italic" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" }],
  variable: "--font-fraunces",
});

export const frauncesExt = localFont({
  src: [
    { path: "../fonts/fraunces-latin-ext.woff2", weight: "100 900", style: "normal" },
    { path: "../fonts/fraunces-kursywa-latin-ext.woff2", weight: "100 900", style: "italic" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
  variable: "--font-fraunces-ext",
});

export const frauncesWiet = localFont({
  src: [
    { path: "../fonts/fraunces-vietnamese.woff2", weight: "100 900", style: "normal" },
    { path: "../fonts/fraunces-kursywa-vietnamese.woff2", weight: "100 900", style: "italic" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "unicode-range", value: "U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB" },
  ],
  variable: "--font-fraunces-wiet",
});

/* tekst i interfejs: wagi 400/500/600 z jednego pliku zmiennego (oś wght 100-900), trzy reguły jak w regułach Google.
   Wstępnie tylko latin; polskie litery przychodzą z małego pliku niżej (hankenPl) */
export const hanken = localFont({
  src: [
    { path: "../fonts/hanken-latin.woff2", weight: "400", style: "normal" },
    { path: "../fonts/hanken-latin.woff2", weight: "500", style: "normal" },
    { path: "../fonts/hanken-latin.woff2", weight: "600", style: "normal" },
  ],
  display: "swap",
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" }],
  variable: "--font-hanken",
});

export const hankenExt = localFont({
  src: [
    { path: "../fonts/hanken-latin-ext.woff2", weight: "400", style: "normal" },
    { path: "../fonts/hanken-latin-ext.woff2", weight: "500", style: "normal" },
    { path: "../fonts/hanken-latin-ext.woff2", weight: "600", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
  variable: "--font-hanken-ext",
});

export const hankenWiet = localFont({
  src: [
    { path: "../fonts/hanken-vietnamese.woff2", weight: "400", style: "normal" },
    { path: "../fonts/hanken-vietnamese.woff2", weight: "500", style: "normal" },
    { path: "../fonts/hanken-vietnamese.woff2", weight: "600", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "unicode-range", value: "U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB" },
  ],
  variable: "--font-hanken-wiet",
});

export const hankenCyr = localFont({
  src: [
    { path: "../fonts/hanken-cyrillic-ext.woff2", weight: "400", style: "normal" },
    { path: "../fonts/hanken-cyrillic-ext.woff2", weight: "500", style: "normal" },
    { path: "../fonts/hanken-cyrillic-ext.woff2", weight: "600", style: "normal" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F" }],
  variable: "--font-hanken-cyr",
});

/*
 * Polskie litery (ą ć ę ł ń ś ź ż, także wielkie) z małych plików zamiast całych latin-ext (Fraunces 59 + 71 KB,
 * Hanken 20 KB -> 14 + 16 + 7 KB). Glify, kerning i osie są te same co w plikach latin-ext (te same dane, puste tylko
 * inne glify), więc tekst wygląda identycznie. Rodzina stoi w stosie przed właściwą (globals.css), a unicode-range kieruje
 * do niej tylko te litery; inne znaki rozszerzone (np. č, ő) dalej biorą pełny plik latin-ext, gdyby kiedyś się pojawiły.
 * Pliki robi `node scripts/czcionki-pl.mjs` (Fraunces z plików w src/fonts, Hanken z tej samej wersji 3.013 w instancji
 * wght 400-600, jak na stronie od 18.12.2026; powód w skrypcie). Wagi jak w regułach wyżej.
 */
export const frauncesPl = localFont({
  src: [
    { path: "../fonts/fraunces-pl.woff2", weight: "100 900", style: "normal" },
    { path: "../fonts/fraunces-pl-kursywa.woff2", weight: "100 900", style: "italic" },
  ],
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0104-0107, U+0118-0119, U+0141-0144, U+015A-015B, U+0179-017C" }],
  variable: "--font-fraunces-pl",
});

export const hankenPl = localFont({
  src: [
    { path: "../fonts/hanken-pl.woff2", weight: "400", style: "normal" },
    { path: "../fonts/hanken-pl.woff2", weight: "500", style: "normal" },
    { path: "../fonts/hanken-pl.woff2", weight: "600", style: "normal" },
  ],
  display: "swap",
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0104-0107, U+0118-0119, U+0141-0144, U+015A-015B, U+0179-017C" }],
  variable: "--font-hanken-pl",
});

/*
 * Kursywa Fraunces służy tylko hasłom sceny z literami (kino.css, .kn-sc2-h). Zamiast całej kursywy latin (82 KB) mały plik
 * ze znakami haseł we wszystkich językach (spacja, kropka, a-z, è: 26 KB). Znak spoza listy weźmie pełny plik latin.
 */
export const frauncesKursywa = localFont({
  src: "../fonts/fraunces-kursywa-hasla.woff2",
  weight: "100 900",
  style: "italic",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0020, U+002E, U+0061-007A, U+00E8" }],
  variable: "--font-fraunces-kursywa",
});

/* litery z tablicy okulistycznej: logo, godziny, moce szkieł. display block, bo zastępczy krój wyglądałby źle */
export const dobner = localFont({
  src: "../fonts/dobner-tablica.ttf",
  display: "block",
  weight: "400",
  style: "normal",
  variable: "--font-dobner",
  adjustFontFallback: false,
  fallback: ["Arial Black", "sans-serif"],
});

export const klasyFontow = [fraunces, frauncesExt, frauncesWiet, frauncesPl, frauncesKursywa, hanken, hankenExt, hankenWiet, hankenCyr, hankenPl, dobner]
  .map((f) => f.variable)
  .join(" ");
