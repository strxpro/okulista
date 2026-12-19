"use client";

import { useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { slowaOprawek } from "@/i18n/oprawki";
import { slowaWspolne } from "@/i18n/wspolne";
import { useJezyk } from "@/i18n/klient";
import { t } from "@/i18n/slownik";
import { WarstwySzkla } from "@/components/ui/szklo";
import { Przycisk } from "@/components/ui/przycisk";
import { Przelacznik } from "@/components/ui/przelacznik";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { clamp, czyMniejRuchu, EXPO } from "@/lib/ruch";
import { stanStrony } from "@/lib/szyna";
import { naPrzewijanie, wznowPrzewijanie, zatrzymajPrzewijanie } from "@/lib/przewijanie";
import { bezKlatki, wKlatce, type Zadanie } from "@/lib/klatka";
import { cn } from "@/lib/utils";
import { ileAktywnych, pustyFiltr, type Filtr, type Granice } from "./dane";
import { PolaFiltrow } from "./filtry-pola";

/*
 * Telefon: nad siatką jest jedna linia. Z lewej krótka podpowiedź, że siatkę się przeciąga (gdy coś jest wybrane: ile
 * oprawek zostało), z prawej samo kółko filtrów z liczbą wybranych. Kółko otwiera arkusz od dołu, w zasięgu kciuka,
 * a siatka nad nim od razu pokazuje, co zostaje. Arkusz zamyka krzyżyk, dotknięcie obok, pociągnięcie w dół i Escape.
 * Szkło jest tu pełne (solid): mróz pod spodem liczyłby się od nowa w każdej klatce przeciągania siatki.
 */
type Props = {
  filtr: Filtr;
  granice: Granice;
  pop: number[];
  ile: number;
  lista: boolean;
  /** czy jest z czego wybierać (bez WebGL zostaje zwykła siatka) */
  mozeSzklo: boolean;
  /** ile oprawek w rzędzie: tylko w zwykłej siatce */
  gestosc: ReactNode;
  onZmien(f: Filtr): void;
  onSprowadz(): void;
  onTryb(lista: boolean): void;
};

export function FiltryTelefon({ filtr, granice: g, pop, ile, lista, mozeSzklo, gestosc, onZmien, onSprowadz, onTryb }: Props) {
  const jezyk = useJezyk();
  const s = t(slowaOprawek, jezyk);
  const sw = t(slowaWspolne, jezyk);
  const id = useId();
  const [otwarty, setOtwarty] = useState(false);
  const linia = useRef<HTMLDivElement>(null);
  const kolko = useRef<HTMLButtonElement>(null);
  const arkusz = useRef<ApiArkusza>(null);
  const n = ileAktywnych(filtr, g);

  /* zwykła siatka: linia jedzie z listą, a przy końcu sekcji ustępuje miejsca następnej */
  useEffect(() => {
    const el = linia.current,
      sk = el?.closest<HTMLElement>(".op-sklep");
    if (!el || !sk || !lista) return;
    /* pomiar w fazie czytaj wspólnej klatki, zapis w fazie pisz: przewijanie nie wymusza układu */
    let dol = 0;
    const zad: Zadanie = {
      czytaj: () => {
        dol = sk.getBoundingClientRect().bottom;
      },
      pisz: () => {
        el.toggleAttribute("data-znika", dol < 190);
      },
    };
    wKlatce(zad);
    const odpisz = naPrzewijanie(() => wKlatce(zad));
    return () => {
      odpisz();
      bezKlatki(zad);
      el.removeAttribute("data-znika");
    };
  }, [lista]);

  const zamknij = () => arkusz.current?.zamknij() ?? Promise.resolve();

  return (
    <div className="op-f-lep">
      <div ref={linia} className="op-linia">
        <p className="op-linia-p glass solid" aria-live="polite">
          <WarstwySzkla bezRefrakcji />
          {!lista && !n && (
            <svg className="ikona" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 3.5v17M3.5 12h17M9.4 6.1 12 3.5l2.6 2.6M9.4 17.9l2.6 2.6 2.6-2.6M6.1 9.4 3.5 12l2.6 2.6M17.9 9.4l2.6 2.6-2.6 2.6" />
            </svg>
          )}
          <ZmienTekst tekst={lista || n ? s.ile(ile) : s.przeciagaj} />
        </p>
        <button
          ref={kolko}
          type="button"
          className={cn("op-linia-f glass solid", n > 0 && "ma-filtry")}
          aria-haspopup="dialog"
          aria-expanded={otwarty}
          aria-label={n ? s.filtryWybrane(n) : s.filtry}
          onClick={() => setOtwarty(true)}
          onBlur={(e) => e.currentTarget.removeAttribute("data-palcem")}
        >
          <WarstwySzkla bezRefrakcji />
          <svg className="ikona" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 7h9M18 7h2M4 17h3M12 17h8" />
            <circle cx="15.5" cy="7" r="2.3" />
            <circle cx="9.5" cy="17" r="2.3" />
          </svg>
          <b className="op-f-licz" aria-hidden="true">
            {n || ""}
          </b>
        </button>
      </div>
      {otwarty && (
        <Arkusz ref={arkusz} tytulId={`${id}-tytul`} powrot={() => kolko.current} onKoniec={() => setOtwarty(false)}>
          <div className="op-af-glowa">
            <i className="op-af-uchwyt" aria-hidden="true" />
            <p id={`${id}-tytul`} className="op-f-tytul">
              {s.filtry}
            </p>
            <span className="op-af-ile" aria-live="polite">
              <ZmienTekst tekst={s.ile(ile)} />
            </span>
            <button type="button" className="op-af-x" aria-label={s.zamknijFiltry} onClick={() => void zamknij()}>
              <svg className="ikona" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <div className="op-af-tresc" data-wlasny-scroll>
            {filtr.q && (
              <button type="button" className="op-chip op-chip-q" aria-pressed="true" aria-label={s.usunSzukanie(filtr.q)} onClick={() => onZmien({ ...filtr, q: "" })}>
                &bdquo;{filtr.q}&rdquo;
                <svg className="ikona" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M7 7l10 10M17 7L7 17" />
                </svg>
              </button>
            )}
            <PolaFiltrow filtr={filtr} granice={g} pop={pop} otwarty={otwarty} onZmien={onZmien} />
            {mozeSzklo && (
              <div className="op-af-widok">
                <Przelacznik
                  wlaczony={lista}
                  onZmiana={(v) => {
                    /* kafle przelatują na nowe miejsca na całym ekranie, więc arkusz najpierw zjeżdża */
                    void zamknij().then(() => onTryb(v));
                  }}
                >
                  {s.zwyklaSiatka}
                </Przelacznik>
                {gestosc && (
                  <div className="op-af-rzad">
                    <span aria-hidden="true">{s.ileWRzedzie}</span>
                    {gestosc}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="op-af-stopa">
            {ile === 0 && (
              <div className="op-f-brak" role="status">
                <p>{sw.brakProduktu}</p>
                <button type="button" className="op-f-sprowadz" onClick={() => void zamknij().then(onSprowadz)}>
                  {s.zapytajOSprowadzenie}
                </button>
              </div>
            )}
            <button type="button" className="op-f-czysc" disabled={!n} onClick={() => onZmien(pustyFiltr(g))}>
              {s.wyczysc}
            </button>
            <Przycisk rozmiar="maly" wariant="ciemny" className="op-f-pokaz" onClick={() => void zamknij()}>
              <ZmienTekst tekst={s.pokazIle(ile)} />
            </Przycisk>
          </div>
        </Arkusz>
      )}
    </div>
  );
}

/* ---------- arkusz od dołu ---------- */
type ApiArkusza = { zamknij(predkosc?: number): Promise<void> };
/** od tej prędkości (px na ms) machnięcie w dół zamyka arkusz niezależnie od drogi */
const MACH = 0.5;

function Arkusz({ ref, tytulId, powrot, onKoniec, children }: { ref: Ref<ApiArkusza>; tytulId: string; powrot(): HTMLElement | null; onKoniec(): void; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const tlo = useRef<HTMLDivElement>(null);
  const zamyka = useRef<Promise<void> | null>(null);
  const klawiszem = useRef(false);
  const najnowsze = useRef({ powrot, onKoniec });
  useLayoutEffect(() => {
    najnowsze.current = { powrot, onKoniec };
  });

  const zamknij = useCallback((predkosc = 0) => {
    zamyka.current ??= (async () => {
      const e = el.current,
        tl = tlo.current;
      if (e && tl) {
        const y = przesuniecie(e),
          h = e.offsetHeight,
          czas = czyMniejRuchu() ? 160 : clamp((h - y) / Math.max(predkosc, 1.5), 180, 340),
          o: KeyframeAnimationOptions = { duration: czas, fill: "forwards", easing: predkosc ? "cubic-bezier(.2,.5,.5,1)" : "cubic-bezier(.4,0,.7,.3)" };
        e.getAnimations().forEach((a) => a.cancel());
        const a = czyMniejRuchu() ? e.animate([{ opacity: 1 }, { opacity: 0 }], o) : e.animate([{ transform: `translateY(${y}px)` }, { transform: `translateY(${h}px)` }], o);
        tl.animate([{ opacity: getComputedStyle(tl).opacity }, { opacity: 0 }], { ...o, easing: "linear" });
        await a.finished.catch(() => undefined);
      }
      najnowsze.current.onKoniec();
      /* fokus wraca na kółko zawsze, ale obręcz widzi tylko ten, kto używa klawiatury */
      const k = najnowsze.current.powrot();
      k?.toggleAttribute("data-palcem", !klawiszem.current);
      k?.focus({ preventScroll: true });
    })();
    return zamyka.current;
  }, []);
  useImperativeHandle(ref, () => ({ zamknij }), [zamknij]);

  useLayoutEffect(() => {
    const e = el.current,
      tl = tlo.current;
    if (!e || !tl) return;
    zatrzymajPrzewijanie();
    e.focus({ preventScroll: true });
    tl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "linear" });
    if (czyMniejRuchu()) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
    else e.animate([{ transform: `translateY(${e.offsetHeight}px)` }, { transform: "none" }], { duration: 620, easing: EXPO });
    return () => {
      /* okno, przed którym arkusz ustąpił, samo trzyma stronę */
      const q = stanStrony.pobierz();
      if (!q.podglad && !q.lupa && !q.czat) wznowPrzewijanie();
    };
  }, []);

  useEffect(() => {
    const e = el.current,
      tl = tlo.current;
    if (!e || !tl) return;
    /* Escape i Tab: fokus nie wychodzi z arkusza */
    const klawisz = (k: KeyboardEvent) => {
      klawiszem.current = true;
      if (k.key === "Escape") {
        k.stopPropagation();
        void zamknij();
      } else if (k.key === "Tab") {
        const l = Array.from(e.querySelectorAll<HTMLElement>("button:not([disabled]),[tabindex='0']")).filter((q) => q.offsetWidth),
          i = l.indexOf(document.activeElement as HTMLElement);
        if (!l.length || (k.shiftKey ? i > 0 : i >= 0 && i < l.length - 1)) return;
        k.preventDefault();
        l[k.shiftKey ? l.length - 1 : 0].focus();
      }
    };
    /* inna duża warstwa (podgląd, lupa, czat) zajmuje ekran: arkusz ustępuje */
    const odpisz = stanStrony.subskrybuj(() => {
      const q = stanStrony.pobierz();
      if (q.podglad || q.lupa || q.czat || q.menu) void zamknij();
    });

    /* pociągnięcie w dół: od nagłówka zawsze, od treści tylko, gdy stoi na samej górze. Arkusz idzie za palcem 1:1. */
    let c: { id: number; x0: number; y0: number; od: number; zal: number; y: number; t: number; v: number; kto: "czeka" | "arkusz" | "tresc" | "stoi" } | null = null;
    const dol = (q: TouchEvent) => {
      if (q.touches.length > 1 || zamyka.current) return;
      const d = q.changedTouches[0];
      c = { id: d.identifier, x0: d.clientX, y0: d.clientY, od: 0, zal: 0, y: 0, t: q.timeStamp, v: 0, kto: (q.target as Element).closest(".op-f-hist,.op-f-tor") ? "tresc" : "czeka" };
    };
    const ruch = (q: TouchEvent) => {
      const d = c && Array.from(q.changedTouches).find((z) => z.identifier === c?.id);
      if (!c || !d || c.kto === "tresc") return;
      const dx = d.clientX - c.x0,
        dy = d.clientY - c.y0;
      if (c.kto === "czeka") {
        if (Math.hypot(dx, dy) < 6) return;
        const tr = (q.target as Element).closest<HTMLElement>(".op-af-tresc"),
          zapas = tr ? tr.scrollHeight - tr.clientHeight : 0;
        if (dy > Math.abs(dx) && (!tr || tr.scrollTop <= 0)) {
          c.kto = "arkusz";
          /* droga liczy się od progu, więc szybkie machnięcie nic nie gubi, a do palca arkusz dochodzi w kilku krokach */
          c.od = c.y0 + 6 - przesuniecie(e);
          c.zal = dy - 6;
          e.getAnimations().forEach((a) => a.cancel());
        } else c.kto = tr && zapas > 1 && !(dy < 0 && tr.scrollTop >= zapas - 1) ? "tresc" : "stoi";
        if (c.kto === "tresc") return;
      }
      if (q.cancelable) q.preventDefault();
      if (c.kto !== "arkusz") return;
      c.zal = Math.abs(c.zal) < 0.5 ? 0 : c.zal * 0.6;
      const y = d.clientY - c.od - c.zal,
        /* w górę arkusz stawia opór */
        ust = y > 0 ? y : y * 0.12,
        dt = Math.max(4, q.timeStamp - c.t);
      c.v = c.v * 0.4 + ((ust - c.y) / dt) * 0.6;
      c.y = ust;
      c.t = q.timeStamp;
      e.style.transform = `translateY(${ust.toFixed(1)}px)`;
      tl.style.opacity = String(1 - clamp(ust / e.offsetHeight) * 0.8);
    };
    const gora = (q: TouchEvent) => {
      const z = c;
      if (!z || !Array.from(q.changedTouches).some((d) => d.identifier === z.id)) return;
      c = null;
      if (z.kto !== "arkusz") return;
      const v = q.timeStamp - z.t > 90 ? 0 : z.v;
      if (q.type === "touchend" && (v > MACH || (z.y > e.offsetHeight * 0.32 && v > -0.2))) {
        void zamknij(v);
        return;
      }
      e.style.transform = "";
      tl.style.opacity = "";
      if (!czyMniejRuchu()) e.animate([{ transform: `translateY(${z.y}px)` }, { transform: "none" }], { duration: 420, easing: EXPO });
    };
    const palcem = () => {
      klawiszem.current = false;
    };
    const stoj = (q: TouchEvent) => {
      if (q.cancelable) q.preventDefault();
    };
    addEventListener("keydown", klawisz, true);
    addEventListener("touchstart", palcem, { passive: true, capture: true });
    e.addEventListener("touchstart", dol, { passive: true });
    e.addEventListener("touchmove", ruch, { passive: false });
    e.addEventListener("touchend", gora);
    e.addEventListener("touchcancel", gora);
    tl.addEventListener("touchmove", stoj, { passive: false });
    return () => {
      odpisz();
      removeEventListener("keydown", klawisz, true);
      removeEventListener("touchstart", palcem, true);
      e.removeEventListener("touchstart", dol);
      e.removeEventListener("touchmove", ruch);
      e.removeEventListener("touchend", gora);
      e.removeEventListener("touchcancel", gora);
      tl.removeEventListener("touchmove", stoj);
    };
  }, [zamknij]);

  return createPortal(
    <div className="op-af" data-lenis-prevent>
      <div ref={tlo} className="op-af-tlo" onClick={() => void zamknij()} />
      <div ref={el} className="op-af-k glass solid" role="dialog" aria-modal="true" aria-labelledby={tytulId} tabIndex={-1}>
        <WarstwySzkla bezRefrakcji />
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** o ile px arkusz jest teraz zsunięty (także w połowie animacji) */
const przesuniecie = (e: HTMLElement) => new DOMMatrixReadOnly(getComputedStyle(e).transform).m42;
