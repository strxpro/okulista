import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { klasyFontow } from "./fonty";

/*
 * 404 dla adresów, które nie trafiły do żadnego layoutu (np. /panel/cos-nieznanego, /api/...).
 * Strona dla klientów ma własną, przetłumaczoną stronę 404 (app/[lang]/not-found.tsx).
 */
export const metadata: Metadata = { title: "Tu nic nie ma | Optyka Dobner" };

export default function GlobalNotFound() {
  return (
    <html lang="pl" className={klasyFontow}>
      <body>
        <main className="grid min-h-svh place-items-center">
          <div className="wrap">
            <p className="tab text-[min(30vw,260px)] leading-[0.8]">404</p>
            <h1 className="naglowek mt-8">Tu nic nie ma</h1>
            <p className="lead cicho mt-6">Ta strona nie istnieje albo zmieniła adres.</p>
            <Link href="/" className="btn glass dark solid mt-10">
              Wróć na stronę główną
            </Link>
          </div>
        </main>
      </body>
    </html>
  );
}
