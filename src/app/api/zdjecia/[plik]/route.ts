import { obsluz } from "@/server/api";
import { magazynZdjec, nazwaZAdresu } from "@/server/zdjecia";

/*
 * GET /api/zdjecia/<plik>.webp: zdjęcie oprawki dodanej przez bota Telegram (src/server/zdjecia.ts).
 * Tylko nasze nazwy (<slug>-<hasz>[-540|-1600].webp), więc żadnych ścieżek z zewnątrz. Nazwa zawiera hasz treści,
 * dlatego plik nigdy się nie zmienia: rok w pamięci przeglądarki i CDN ("immutable"). Ta sama domena co strona,
 * więc zdjęcie czyta też WebGL (atlas siatki, scena podglądu) i optymalizator next/image (images.localPatterns).
 */
const BRAK = { "Cache-Control": "public, max-age=60", "X-Content-Type-Options": "nosniff" };

export const GET = obsluz(async (_req, ctx: RouteContext<"/api/zdjecia/[plik]">) => {
  const { plik } = await ctx.params;
  const nazwa = nazwaZAdresu(plik);
  if (!nazwa) return new Response(null, { status: 404, headers: BRAK });
  const dane = await magazynZdjec().czytaj(nazwa);
  if (!dane) return new Response(null, { status: 404, headers: BRAK });
  return new Response(dane as Uint8Array<ArrayBuffer>, {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(dane.byteLength),
      "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
});
