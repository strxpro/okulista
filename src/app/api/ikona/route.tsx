import { ImageResponse } from "next/og";
import { svgMonogramu } from "@/features/powloka/logo";

/*
 * GET /api/ikona?r=180|192|512 -> ikona PNG z monogramu OD (ekran telefonu, manifest). Właściciel: powloka.
 * Pod /api, bo proxy przepisuje adresy bez rozszerzenia (np. /apple-icon) na /pl/...
 */
const ROZMIARY = [180, 192, 512];

export async function GET(req: Request) {
  const r = Number(new URL(req.url).searchParams.get("r"));
  const n = ROZMIARY.includes(r) ? r : 180;
  const logo = `data:image/svg+xml;base64,${Buffer.from(svgMonogramu({ tlo: "none", kreska: "#f5f4f1", grubosc: 4.2 })).toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#161514" }}>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={logo} width={Math.round(n * 0.92)} height={Math.round(n * 0.92)} />
      </div>
    ),
    { width: n, height: n, headers: { "Cache-Control": "public, max-age=604800, immutable" } },
  );
}
