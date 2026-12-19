"use client";

import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { WarstwySzkla } from "./szklo";

/**
 * Przełącznik z czarnego szkła (role="switch"), jak .sw w rozpisce. Kulka jedzie z rampą.
 * <Przelacznik wlaczony={v} onZmiana={setV}>Sobota w Skoczowie</Przelacznik>
 * Bez etykiety obok podaj etykieta="..." (aria-label).
 */
export function Przelacznik({
  wlaczony,
  onZmiana,
  children,
  etykieta,
  wylaczony,
  className,
}: {
  wlaczony: boolean;
  onZmiana: (v: boolean) => void;
  children?: ReactNode;
  etykieta?: string;
  wylaczony?: boolean;
  className?: string;
}) {
  const id = useId();
  const przycisk = (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={wlaczony}
      aria-label={children ? undefined : etykieta}
      disabled={wylaczony}
      className="sw glass dark solid"
      onClick={() => onZmiana(!wlaczony)}
    >
      <WarstwySzkla gladkosc={0} />
      <i className="kulka" aria-hidden="true" />
    </button>
  );
  if (!children) return <span className={className}>{przycisk}</span>;
  return (
    <label className={cn("swl", className)} htmlFor={id}>
      {przycisk}
      <span>{children}</span>
    </label>
  );
}
