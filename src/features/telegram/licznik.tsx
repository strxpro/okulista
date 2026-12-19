"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/*
 * Licznik odsłon bez ciasteczek (funkcja telegram). Montowany raz w layoucie strony.
 * - nic nie zapisuje w przeglądarce (bez ciasteczek, localStorage, identyfikatorów),
 * - nie liczy, gdy przeglądarka prosi o brak śledzenia (Do Not Track albo Global Privacy Control),
 * - wysyła tylko: ścieżkę bez parametrów, rodzaj odsłony i przy pierwszym wejściu z zewnątrz sam adres strony,
 *   z której ktoś przyszedł (origin, bez ścieżki). Serwer zamienia go na kategorię (google, mapy, facebook...)
 *   i zapisuje razem z rodzajem urządzenia z User-Agent. IP nie jest zapisywane.
 * Rodzaj odsłony (wartosc): "wejscie" = przyjście z zewnątrz albo wpisany adres, "dalej" = przejście wewnątrz
 * strony, "powrot" = przeładowanie albo cofnięcie w historii (nie liczy się jako nowe wejście).
 */
let ostatnia = "";
let pierwsza = true;

function bezSledzenia(): boolean {
  const n = navigator as Navigator & { globalPrivacyControl?: boolean; msDoNotTrack?: string };
  const w = window as Window & { doNotTrack?: string };
  return n.doNotTrack === "1" || n.doNotTrack === "yes" || w.doNotTrack === "1" || n.msDoNotTrack === "1" || n.globalPrivacyControl === true;
}

function rodzajPierwszej(): { wartosc: "wejscie" | "dalej" | "powrot"; referer?: string } {
  const nav = performance.getEntriesByType?.("navigation")?.[0] as PerformanceNavigationTiming | undefined;
  if (nav && (nav.type === "reload" || nav.type === "back_forward")) return { wartosc: "powrot" };
  const r = document.referrer;
  if (!r) return { wartosc: "wejscie" };
  try {
    const u = new URL(r);
    if (u.host === location.host) return { wartosc: "dalej" };
    /* tylko origin; dopisek /maps pozwala serwerowi odróżnić Mapy Google od wyszukiwarki */
    return { wartosc: "wejscie", referer: u.origin + (u.pathname.startsWith("/maps") ? "/maps" : "") };
  } catch {
    return { wartosc: "wejscie" };
  }
}

function wyslij(dane: Record<string, string | undefined>) {
  const cialo = JSON.stringify({ typ: "odslona", ...dane });
  try {
    if (navigator.sendBeacon?.("/api/zdarzenia", new Blob([cialo], { type: "application/json" }))) return;
  } catch {
    /* zapasowo fetch */
  }
  void fetch("/api/zdarzenia", { method: "POST", body: cialo, headers: { "Content-Type": "application/json" }, keepalive: true, credentials: "omit" }).catch(() => {});
}

export function LicznikOdwiedzin({ jezyk }: { jezyk?: "pl" | "en" | "it" }) {
  const sciezka = usePathname();
  useEffect(() => {
    /* ścieżka zapamiętana w module: podwójny efekt (StrictMode) ani ponowny render nie liczą drugi raz */
    if (!sciezka || sciezka === ostatnia) return;
    if (bezSledzenia()) return;
    ostatnia = sciezka;
    const r = pierwsza ? rodzajPierwszej() : { wartosc: "dalej" as const };
    pierwsza = false;
    wyslij({ sciezka, jezyk, wartosc: r.wartosc, referer: "referer" in r ? r.referer : undefined });
  }, [sciezka, jezyk]);
  return null;
}
