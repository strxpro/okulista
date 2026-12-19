import type { MetadataRoute } from "next";

/* /manifest.webmanifest (właściciel: powloka): nazwa, kolory tynku i ikony z monogramu OD. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Optyka Dobner",
    short_name: "Dobner",
    description: "Badanie wzroku, oprawki i soczewki w Skoczowie i w Bielsku-Białej.",
    start_url: "/",
    display: "browser",
    background_color: "#e5e4e1",
    theme_color: "#e5e4e1",
    lang: "pl",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/api/ikona?r=192", sizes: "192x192", type: "image/png" },
      { src: "/api/ikona?r=512", sizes: "512x512", type: "image/png" },
    ],
  };
}
