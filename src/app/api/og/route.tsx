import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { svgMonogramu } from "@/features/powloka/logo";
import { czyJezyk, type Jezyk } from "@/i18n/jezyki";
import { slowaPowloki } from "@/i18n/powloka";
import { slowaPrawne } from "@/i18n/prawne";
import { t } from "@/i18n/slownik";

/*
 * GET /api/og?jezyk=pl|en|it&strona=start|polityka|regulamin -> obrazek Open Graph 1200 x 630 (PNG).
 * Właściciel: powloka. Tynk, monogram OD, "Dobner" literami z tablicy, pasek zieleni i czerwieni jak na tablicy,
 * podpis strony w języku. Pod /api, bo proxy przepisuje adresy bez rozszerzenia na /pl/... (metadane w seo.ts).
 */
let font: Buffer | null = null;

export async function GET(req: Request) {
  const u = new URL(req.url);
  const j: Jezyk = czyJezyk(u.searchParams.get("jezyk")) ? (u.searchParams.get("jezyk") as Jezyk) : "pl";
  const strona = u.searchParams.get("strona");
  const s = t(slowaPowloki, j),
    p = t(slowaPrawne, j);
  const podpis = strona === "polityka" ? p.polityka.tytul : strona === "regulamin" ? p.regulamin.tytul : s.seo.haslo;
  font ??= await readFile(path.join(process.cwd(), "src/fonts/dobner-tablica.ttf"));
  const logo = `data:image/svg+xml;base64,${Buffer.from(svgMonogramu({ tlo: "none", kreska: "#161514", grubosc: 3.2 })).toString("base64")}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "radial-gradient(ellipse at 50% 40%, #f5f4f1 0%, #e5e4e1 55%, #d3d1cc 100%)",
          color: "#161514",
          position: "relative",
        }}
      >
        <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 220, display: "flex", background: "linear-gradient(90deg, #bdbab4, rgba(229,228,225,0))" }} />
        <div style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 220, display: "flex", background: "linear-gradient(270deg, #bdbab4, rgba(229,228,225,0))" }} />
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={logo} width={150} height={150} style={{ marginBottom: 6 }} />
        <div style={{ display: "flex", fontFamily: "Tablica", fontSize: 196, lineHeight: 0.82, letterSpacing: 4, paddingTop: 22 }}>Dobner</div>
        <div style={{ display: "flex", gap: 14, marginTop: 34 }}>
          <div style={{ width: 120, height: 9, borderRadius: 9, background: "#0e9f55", display: "flex" }} />
          <div style={{ width: 120, height: 9, borderRadius: 9, background: "#d5281e", display: "flex" }} />
        </div>
        <div style={{ display: "flex", marginTop: 34, fontSize: 40, color: "#343434", letterSpacing: -0.5 }}>{podpis}</div>
        <div style={{ display: "flex", marginTop: 14, fontSize: 28, color: "#6c6a65" }}>Skoczów, Bielsko-Biała</div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts: [{ name: "Tablica", data: font, style: "normal", weight: 400 }],
      headers: { "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800" },
    },
  );
}
