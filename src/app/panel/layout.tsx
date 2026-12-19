import type { Metadata, Viewport } from "next";
import "../globals.css";
import { klasyFontow } from "../fonty";
import { OdswiezPoZmianie } from "@/components/odswiez-po-zmianie";
import { CzatPanelu } from "@/features/czat";

/*
 * Layout panelu (osobny root layout, tylko po polsku, bez Lenisa i bez warstw strony). Właściciel: architekt;
 * wszystko wewnątrz /panel buduje funkcja panel. Motyw ciemny: klasa "ciemny" na <html> (ustawienia.motywPanelu).
 */
export const metadata: Metadata = {
  title: { default: "Panel | Optyka Dobner", template: "%s | Panel Optyka Dobner" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#e5e4e1",
};

export default function LayoutPanelu({ children }: LayoutProps<"/panel">) {
  return (
    <html lang="pl" className={klasyFontow}>
      <body className="panel min-h-svh">
        <CzatPanelu />
        {children}
        <OdswiezPoZmianie />
      </body>
    </html>
  );
}
