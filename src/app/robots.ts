import type { MetadataRoute } from "next";
import { ADRES_STRONY } from "@/features/powloka/seo";

/* /robots.txt (właściciel: powloka): panel i API poza wyszukiwarkami, obrazki Open Graph i ikony dostępne. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/", "/api/og", "/api/ikona"], disallow: ["/panel", "/api/"] }],
    sitemap: `${ADRES_STRONY}/sitemap.xml`,
    host: ADRES_STRONY,
  };
}
