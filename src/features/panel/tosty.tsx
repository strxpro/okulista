"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMagazyn } from "@/lib/szyna";
import { IN, mniej, SPRm } from "./ruch";
import { tosty, zdejmijTost, type Tost } from "./sterownik";

/* Tosty na dole panelu: wjeżdżają na sprężynie, "Cofnij" albo "Pokaż" obok, same znikają po kilku sekundach. */
export function Tosty() {
  const lista = useMagazyn(tosty, (s) => s.lista);
  return (
    <div className="pn-tosty" role="status" aria-live="polite">
      {lista.map((t) => (
        <TostEl key={t.id} t={t} />
      ))}
    </div>
  );
}

function TostEl({ t }: { t: Tost }) {
  const ref = useRef<HTMLDivElement>(null);
  const off = useRef(false);
  const zdejmij = useCallback(async () => {
    if (off.current) return;
    off.current = true;
    const el = ref.current;
    if (el && !mniej())
      await el
        .animate(
          [
            { opacity: 1, transform: "none" },
            { opacity: 0, transform: "translateY(10px) scale(.96)", filter: "blur(4px)" },
          ],
          { duration: 240, easing: IN, fill: "forwards" },
        )
        .finished.catch(() => {});
    zdejmijTost(t.id);
  }, [t.id]);
  useLayoutEffect(() => {
    if (!mniej())
      ref.current?.animate(
        [
          { opacity: 0, transform: "translateY(18px) scale(.92)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: SPRm.ms, easing: SPRm.e },
      );
  }, []);
  /* pod kursorem albo z fokusem tost czeka (czas na "Cofnij"); po odejściu jeszcze chwila */
  const [stoi, setStoi] = useState(false);
  const pierwszy = useRef(true);
  useEffect(() => {
    if (stoi) return;
    const x = setTimeout(() => void zdejmij(), pierwszy.current ? t.czas : 2600);
    pierwszy.current = false;
    return () => clearTimeout(x);
  }, [t.czas, zdejmij, stoi]);
  return (
    <div
      ref={ref}
      className={t.blad ? "pn-tost blad" : "pn-tost"}
      onPointerEnter={(e) => e.pointerType === "mouse" && setStoi(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setStoi(false)}
      onFocus={() => setStoi(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setStoi(false)}
    >
      <span>{t.tekst}</span>
      {t.na && (
        <button
          type="button"
          onClick={() => {
            t.na?.();
            void zdejmij();
          }}
        >
          {t.akcja}
        </button>
      )}
    </div>
  );
}
