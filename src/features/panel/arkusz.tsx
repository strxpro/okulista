"use client";

import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { IN, mniej, OUT, SPRm } from "./ruch";
import { useP, useSterownik, type Ark } from "./sterownik";
import { ArkKlient } from "./widoki/klienci";
import { ArkImport } from "./widoki/import";
import { ArkPrac } from "./widoki/pracownicy";
import { ArkNowaWizyta, ArkWizyta } from "./widoki/wizyty";
import { ArkRezerwacja, ArkZapytanie } from "./widoki/zamowienia";
import { ArkHistoria } from "./widoki/ustawienia";

/*
 * Szuflada z formularzami: na komputerze wjeżdża z prawej, na telefonie od dołu (ściąga się palcem w dół).
 * Fokus zostaje w środku (Tab krąży), Escape zamyka, po zamknięciu fokus wraca na przycisk, który ją otworzył.
 */
const telefon = () => matchMedia("(max-width: 700px)").matches;
const POZA = () => (telefon() ? "translateY(105%)" : "translateX(calc(100% + 28px))");

export function Arkusz() {
  const ark = useP((x) => x.ark);
  if (!ark) return null;
  return <Okno ark={ark} />;
}

const klucz = (a: Ark) => `${a.typ}:${"id" in a ? (a.id ?? "nowy") : ""}`;

function Okno({ ark }: { ark: Ark }) {
  const s = useSterownik();
  const zamyka = useP((x) => x.arkZamyka);
  const k = useRef<HTMLDivElement>(null);
  const tlo = useRef<HTMLDivElement>(null);
  const kl = klucz(ark);
  const byl = useRef(kl);

  /* wejście */
  useLayoutEffect(() => {
    const K = k.current!;
    if (!mniej()) {
      K.animate([{ transform: POZA() }, { transform: "none" }], { duration: SPRm.ms + 60, easing: SPRm.e });
      tlo.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: OUT });
    }
    const f = K.querySelector<HTMLElement>("[data-fokus]");
    requestAnimationFrame(() => (f && !telefon() ? f : K).focus({ preventScroll: true }));
  }, []);

  /* inna treść w otwartej szufladzie (np. po dodaniu pracownika jego karta) */
  useLayoutEffect(() => {
    if (byl.current === kl) return;
    byl.current = kl;
    if (!mniej())
      k.current?.querySelector(".pn-ark-t")?.animate(
        [
          { opacity: 0, transform: "translateY(12px)", filter: "blur(4px)" },
          { opacity: 1, transform: "none", filter: "blur(0px)" },
        ],
        { duration: 420, easing: OUT },
      );
  }, [kl]);

  /* wyjście */
  useEffect(() => {
    if (!zamyka) return;
    let zywy = true;
    (async () => {
      s.wrocFokus();
      const K = k.current;
      if (K && !mniej()) {
        const t = getComputedStyle(K).transform;
        tlo.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: IN, fill: "forwards" });
        await K.animate([{ transform: t === "none" ? "none" : t }, { transform: POZA() }], { duration: 300, easing: IN, fill: "forwards" }).finished.catch(() => {});
      }
      if (zywy && s.get().arkZamyka) s.m.ustaw({ ark: null, arkZamyka: false });
    })();
    return () => {
      zywy = false;
    };
  }, [zamyka, s]);

  const klawisze = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      s.zamknij();
      return;
    }
    if (e.key !== "Tab") return;
    const K = k.current!;
    const f = Array.from(K.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex="0"]')).filter(
      (x) => x.offsetParent || x === document.activeElement,
    );
    if (!f.length) return;
    const a = f[0],
      z = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === a || document.activeElement === K)) {
      e.preventDefault();
      z.focus();
    } else if (!e.shiftKey && document.activeElement === z) {
      e.preventDefault();
      a.focus();
    }
  };

  /* telefon: ściągnij szufladę palcem w dół, w górę gumowy opór */
  const ciagnij = (e: PointerEvent<HTMLDivElement>) => {
    const K = k.current;
    if (!K || !telefon() || !(e.target as HTMLElement).closest(".pn-ark-g") || (e.target as HTMLElement).closest("button")) return;
    const y0 = e.clientY,
      t0 = performance.now();
    let dy = 0;
    const m = (ev: globalThis.PointerEvent) => {
      const d = ev.clientY - y0;
      dy = d > 0 ? d : -40 * (1 - 1 / (-d / 120 + 1));
      K.style.transform = `translateY(${dy}px)`;
    };
    const koniec = () => {
      removeEventListener("pointermove", m);
      removeEventListener("pointerup", koniec);
      removeEventListener("pointercancel", koniec);
      const v = dy / Math.max(1, performance.now() - t0);
      if (dy > 110 || v > 0.6) {
        s.zamknij();
        return;
      }
      const z = dy;
      K.style.transform = "";
      if (!mniej()) K.animate([{ transform: `translateY(${z}px)` }, { transform: "none" }], { duration: SPRm.ms, easing: SPRm.e });
    };
    addEventListener("pointermove", m);
    addEventListener("pointerup", koniec);
    addEventListener("pointercancel", koniec);
  };

  return (
    <div className="pn-ark" data-lenis-prevent>
      <div className="pn-ark-tlo" ref={tlo} onClick={() => s.zamknij()} />
      <div className="pn-ark-k" ref={k} role="dialog" aria-modal="true" aria-labelledby="pn-ark-t" tabIndex={-1} onKeyDown={klawisze} onPointerDown={ciagnij}>
        <Tresc ark={ark} />
      </div>
    </div>
  );
}

function Tresc({ ark }: { ark: Ark }) {
  switch (ark.typ) {
    case "klient":
      return <ArkKlient key={ark.id ?? "nowy"} id={ark.id} />;
    case "prac":
      return <ArkPrac key={ark.id ?? "nowy"} id={ark.id} />;
    case "import":
      return <ArkImport />;
    case "wizyta":
      return <ArkWizyta key={ark.id} id={ark.id} />;
    case "nowa-wizyta":
      return <ArkNowaWizyta salon={ark.salon} data={ark.data} godzina={ark.godzina} />;
    case "rezerwacja":
      return <ArkRezerwacja key={ark.id} id={ark.id} />;
    case "zapytanie":
      return <ArkZapytanie key={ark.id} id={ark.id} />;
    case "historia":
      return <ArkHistoria />;
  }
}
