"use client";

import { useEffect, useRef, useState } from "react";
import { Przycisk, PrzyciskLink } from "@/components/ui/przycisk";
import { sciezka } from "@/i18n/jezyki";
import { useJezyk, useSlowa } from "@/i18n/klient";
import { slowaNewslettera } from "@/i18n/newsletter";
import { api, BladZapytania } from "@/lib/api";
import { czyMniejRuchu, EXPO } from "@/lib/ruch";

export function PotwierdzWypis({ token, adres }: { token: string; adres: string }) {
  const { wypis: s, blad: b } = useSlowa(slowaNewslettera);
  const jezyk = useJezyk();
  const [stan, setStan] = useState<"pyta" | "trwa" | "gotowe">("pyta");
  const [blad, setBlad] = useState("");
  const tytul = useRef<HTMLHeadingElement>(null);
  const gotowe = stan === "gotowe";

  useEffect(() => {
    if (!gotowe) return;
    tytul.current?.focus({ preventScroll: true });
    if (!czyMniejRuchu())
      Array.from(tytul.current?.parentElement?.children ?? []).forEach((el, i) =>
        el.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: 640, delay: i * 60, easing: EXPO, fill: "backwards" }),
      );
  }, [gotowe]);

  async function usun() {
    if (stan === "trwa") return;
    setStan("trwa");
    setBlad("");
    try {
      await api("/api/newsletter/wypisz", { dane: { t: token } });
      setStan("gotowe");
    } catch (e) {
      const k = e instanceof BladZapytania ? e.status : -1;
      setBlad(k === 0 ? b.siec : k === 429 ? b.czesto : k === 400 ? s.zly : b.inny);
      setStan("pyta");
    }
  }

  return (
    <div>
      <h1 ref={tytul} tabIndex={-1}>
        {gotowe ? s.gotoweTytul : s.tytul}
      </h1>
      <p className="cicho">{gotowe ? s.gotowe : s.opis(adres)}</p>
      {gotowe ? (
        <PrzyciskLink href={sciezka(jezyk, "/")}>{s.wroc}</PrzyciskLink>
      ) : (
        <Przycisk wariant="ciemny" aria-disabled={stan === "trwa" || undefined} onClick={() => void usun()}>
          {stan === "trwa" ? s.trwa : s.przycisk}
        </Przycisk>
      )}
      <p className="nl-blad nl-blad-o" role="alert">
        {blad}
      </p>
    </div>
  );
}