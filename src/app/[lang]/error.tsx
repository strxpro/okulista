"use client";

import { useSlowa } from "@/i18n/klient";
import { slowaWspolne } from "@/i18n/wspolne";
import { Przycisk } from "@/components/ui/przycisk";

export default function Blad({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const s = useSlowa(slowaWspolne);
  return (
    <main id="tresc" className="grid min-h-[80svh] place-items-center">
      <div className="wrap">
        <h1 className="naglowek">{s.blad.tytul}</h1>
        <p className="lead cicho mt-6">{s.blad.opis}</p>
        <Przycisk wariant="ciemny" className="mt-10" onClick={reset}>
          {s.sprobujPonownie}
        </Przycisk>
      </div>
    </main>
  );
}
