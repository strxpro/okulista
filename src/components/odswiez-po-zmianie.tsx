"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { szyna } from "@/lib/szyna";

/**
 * Gdy dane się zmienią (zdarzenie "dane:zmiana" z tej albo innej karty, np. zmiana stanu w panelu),
 * odśwież Server Components bieżącej strony. Stan klienta (otwarte warstwy, formularze) zostaje.
 */
export function OdswiezPoZmianie() {
  const router = useRouter();
  useEffect(() => {
    let t = 0;
    const odpisz = szyna.on("dane:zmiana", () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => router.refresh(), 250);
    });
    return () => {
      window.clearTimeout(t);
      odpisz();
    };
  }, [router]);
  return null;
}
