"use client";

import { useLayoutEffect, useSyncExternalStore, type MouseEvent } from "react";
import { useSlowa } from "@/i18n/klient";
import { slowaPowloki } from "@/i18n/powloka";
import { celTekstu, czyDuzyTekst, przywrocTekst, sluchajTekstu, ustawTekst } from "./tekst-zmiana";
import "./tekst.css";

/*
 * Przełącznik aA: jeden przycisk z dwoma stanami (aria-pressed, "Większy tekst"). Znacznik pod literą i kolor liter
 * zależą od html[data-tekst] w CSS, a nie od stanu Reacta, więc przy zapamiętanym dużym tekście nic nie przeskakuje
 * po hydratacji. Myszą i palcem: klik w małe "a" wybiera zwykły tekst, w duże "A" większy, obok liter przełącza;
 * z klawiatury (Enter, spacja) zawsze przełącza.
 */
export function PrzelacznikTekstu() {
  const s = useSlowa(slowaPowloki);
  const duzy = useSyncExternalStore(sluchajTekstu, czyDuzyTekst, () => false);
  useLayoutEffect(przywrocTekst, []);
  const klik = (e: MouseEvent<HTMLButtonElement>) => {
    const litera = e.detail > 0 ? (e.target as Element).closest<HTMLElement>("[data-v]")?.dataset.v : undefined;
    /* od wyboru, który może jeszcze czekać na klatkę (telefon), a nie od stanu z ostatniego renderu */
    const teraz = celTekstu();
    const cel = litera ? litera === "A" : !teraz;
    if (cel !== teraz) ustawTekst(cel);
  };
  return (
    <button type="button" className="pw-aa" aria-pressed={duzy} aria-label={s.wiekszyTekst} onClick={klik}>
      <i className="pw-aa-z" aria-hidden="true" />
      <span data-v="a" aria-hidden="true">
        aa
      </span>
      <span data-v="A" aria-hidden="true">
        AA
      </span>
    </button>
  );
}
