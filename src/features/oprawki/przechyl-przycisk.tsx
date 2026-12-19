"use client";

import { slowaOprawek } from "@/i18n/oprawki";
import { t } from "@/i18n/slownik";
import type { Jezyk } from "@/i18n/jezyki";
import { useMagazyn } from "@/lib/szyna";
import { poprosOZgode, zgodaPrzechylu } from "./przechyl";

/** iPhone: mały przycisk na zdjęciu, który prosi o czujnik ruchu. Po wyborze znika; na Androidzie nigdy się nie pokazuje. */
export function PrzyciskPrzechylu({ jezyk }: { jezyk: Jezyk }) {
  const s = t(slowaOprawek, jezyk);
  if (useMagazyn(zgodaPrzechylu, (x) => x.stan) !== "pytaj") return null;
  return (
    <button type="button" className="op-przechyl" aria-label={s.przechylOpis} onClick={() => void poprosOZgode()}>
      <svg className="ikona" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="8" y="4" width="8" height="16" rx="2.4" transform="rotate(14 12 12)" />
        <path d="M3.5 9.5a9.6 9.6 0 0 0 .6 6M20.5 14.5a9.6 9.6 0 0 0-.6-6" />
      </svg>
      {s.przechyl}
    </button>
  );
}
