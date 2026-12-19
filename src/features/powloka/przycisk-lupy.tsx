"use client";

import type { ReactNode } from "react";
import { Ikona } from "@/components/ui/ikony";
import { Przycisk } from "@/components/ui/przycisk";

/** Przycisk, który otwiera lupę (dowolny element z data-otworz-lupe robi to samo). */
export function PrzyciskLupy({ children }: { children: ReactNode }) {
  return (
    <Przycisk data-otworz-lupe ikonaPrzed={<Ikona nazwa="szukaj" />}>
      {children}
    </Przycisk>
  );
}
