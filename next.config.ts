import { existsSync } from "node:fs";
import path from "node:path";
import { loadEnvConfig, updateInitialEnv } from "@next/env";
import type { NextConfig } from "next";

/*
 * Sekrety (GROQ_API_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_NAME, SESJA_SEKRET, ...) leżą w F:\OKULISTA\.env,
 * czyli folder wyżej niż strona. Wczytujemy je tylko do process.env serwera. Do przeglądarki trafiłyby wyłącznie
 * zmienne z przedrostkiem NEXT_PUBLIC_, a takich dla sekretów nigdy nie zakładamy.
 * Polecenia (npm run dev, build) uruchamiamy z folderu strony, więc ".." to F:\OKULISTA.
 * forceReload = true, bo Next wczytał już env folderu strony i trzyma wynik w pamięci; updateInitialEnv sprawia,
 * że późniejsze przeładowanie env przez Next (zmiana plików .env) nie zgubi tych wartości.
 * Zmienne ustawione w systemie mają pierwszeństwo przed plikiem.
 */
/* Na Vercelu (process.env.VERCEL) pliku F:\OKULISTA\.env nie ma: zmienne przychodzą z ustawień projektu Vercel. */
/*
 * Folder z .env: DOBNER_ENV_DIR (jeśli ustawiony), potem folder wyżej niż strona, a na końcu F:\OKULISTA.
 * Projekt bywa uruchamiany z C:\OKULISTA\strona (F:\OKULISTA\strona to wtedy dowiązanie), a .env został na F:.
 * Bierzemy pierwszy folder, w którym plik .env istnieje. Wartości nigdy nie są wypisywane.
 */
function folderEnv(): string | null {
  const kandydaci = [process.env.DOBNER_ENV_DIR, path.resolve(process.cwd(), ".."), "F:\\OKULISTA"].filter(
    (x): x is string => typeof x === "string" && x.length > 0,
  );
  for (const k of kandydaci) {
    if (existsSync(path.join(k, ".env"))) return k;
  }
  return null;
}

if (!process.env.VERCEL) {
  const folder = folderEnv();
  if (folder) {
    const { parsedEnv } = loadEnvConfig(
      folder,
      process.env.NODE_ENV !== "production",
      { info: () => {}, error: (...a: unknown[]) => console.error("[env]", ...a.map((x) => (x instanceof Error ? x.message : x))) },
      true,
    );
    if (parsedEnv) updateInitialEnv(parsedEnv);
  } else {
    console.error("[env] Nie ma pliku .env (szukano: DOBNER_ENV_DIR, folder wyżej, F:\\OKULISTA). Czat, Telegram i sesja panelu nie zadziałają.");
  }
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  /*
   * Cache Components celowo wyłączone: dane siedzą w lokalnym magazynie JSON i mają być świeże przy każdym
   * wejściu (panel, Telegram i strona zmieniają je na żywo). Strony, które czytają dane, wołają connection()
   * przez helpery z src/server/publiczne.ts. Szczegóły w ARCH.md, rozdział "Renderowanie".
   */
  cacheComponents: false,
  experimental: {
    globalNotFound: true,
  },
  /*
   * Pliki czytane z dysku w czasie działania (readFile + process.cwd()), które muszą trafić do funkcji na Vercelu:
   * lista galerii (src/server/publiczne.ts) i czcionka obrazka OG (src/app/api/og/route.tsx). Seed danych jest w kodzie.
   */
  outputFileTracingIncludes: {
    "/*": ["./public/galeria/galeria.json"],
    "/api/og": ["./src/fonts/dobner-tablica.ttf"],
  },
  /*
   * Pliki z public/ Vercel wysyła z "max-age=0, must-revalidate", więc przy każdej wizycie przeglądarka pytała o setki
   * klatek i zdjęć od nowa. Dajemy im dobę w pamięci przeglądarki i tydzień odświeżania w tle. Reguły łapią tylko pliki
   * z rozszerzeniem obrazka albo czcionki: strony (np. /oprawki/[id]), listy JSON i /_next/static mają swoje nagłówki.
   */
  async headers() {
    const pamiec = [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }];
    return [
      { source: "/:folder(kino|galeria|sciany|oprawki|stopka|modele|newsletter|soczewki)/:plik(.*\\.(?:webp|avif|png|jpg|jpeg|gif|svg|obd))", headers: pamiec },
      { source: "/:plik((?!_next/).*\\.(?:woff2|woff|ttf|otf))", headers: pamiec },
    ];
  },
  images: {
    localPatterns: [
      { pathname: "/oprawki/**" },
      { pathname: "/galeria/**" },
      { pathname: "/sciany/**" },
      { pathname: "/kino/**" },
      /* zdjęcia oprawek dodanych przez bota Telegram (src/app/api/zdjecia/[plik]/route.ts) */
      { pathname: "/api/zdjecia/**" },
    ],
    remotePatterns: [],
    qualities: [75, 90],
    formats: ["image/avif", "image/webp"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
