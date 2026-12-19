"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useMagazyn } from "@/lib/szyna";
import { useReduced } from "@/lib/hooki";
import { cn } from "@/lib/utils";
import { Ikona } from "@/components/ui/ikony";
import { WarstwySzkla } from "@/components/ui/szklo";
import type { Jezyk } from "@/i18n/jezyki";
import { stworzRozmowe, type ApiRozmowy, type Narzedzie, type Teksty, type UchwytRozmowy, type Wpis } from "./silnik";
import { KontekstZal, PokazZalacznik, type KontekstZalacznikow, type SlowaCzatu, type Zalacznik } from "./zalaczniki";
import type { KatalogCzatu } from "./katalog";
import { Tresc } from "./tresc";
import { ZnakCzatu, ZnakWSzkle } from "./znak";
import { LIMITY, type TrybCzatu } from "./wspolne";

/*
 * Rozmowa: kropla (przycisk), skóra ze szkła, okno z wiadomościami. Ten sam komponent na stronie i w panelu.
 * Logika jest w silniku (silnik.ts), tu tylko widok i podpięcie elementów.
 */
type Props = {
  tryb: TrybCzatu;
  jezyk: Jezyk;
  teksty: Teksty;
  slowa: SlowaCzatu;
  katalog: KatalogCzatu | null;
  narzedzia: (a: ApiRozmowy) => Record<string, Narzedzie>;
  kontekst?: () => string;
  /** panel: kontener ekranu, w którego rogu mieszka asystent */
  kontener?: HTMLElement | null;
  /** kropla schowana (wejście, inna warstwa) */
  ukryta?: boolean;
  ciemny?: boolean;
  onOtwarte?: (v: boolean) => void;
  onPierwsza?: () => void;
  onUchwyt?: (u: UchwytRozmowy | null) => void;
  /** po turze bez załącznika (strona: karty modeli wymienionych w tekście) */
  poTurze?: (tekst: string) => Promise<Zalacznik | null>;
};

const KOLO = "M25 50a25 25 0 1 0 50 0a25 25 0 1 0-50 0Z";

function Wiadomosc({ w, teksty }: { w: Wpis; teksty: Teksty }) {
  switch (w.typ) {
    case "powitanie":
      return (
        <div className="cz-m cz-bot cz-powitanie">
          <Tresc tekst={teksty.powitanie} />
        </div>
      );
    case "bot":
      return (
        <div className="cz-m cz-bot">
          <Tresc tekst={w.tekst} />
        </div>
      );
    case "ja":
      return <div className="cz-m cz-ja">{w.tekst}</div>;
    case "akcja":
      return <div className="cz-m cz-akcja">{w.tekst}</div>;
    case "blad":
      return (
        <div className="cz-m cz-bot cz-blad" role="alert">
          <p>{w.tekst}</p>
        </div>
      );
    case "zal":
      return (
        <div className="cz-m cz-zal">
          <PokazZalacznik z={w.zal} />
        </div>
      );
  }
}

/* Gdy asystent szuka odpowiedzi: zdania zmieniają się co 2,4 s, po świetle idzie delikatny połysk. Czytnik słyszy tylko jedno zdanie. */
function Mysli({ teksty }: { teksty: Teksty }) {
  const [i, setI] = useState(0);
  const n = teksty.mysli.length;
  useEffect(() => {
    const t = window.setInterval(() => setI((x) => (x + 1) % n), 2400);
    return () => window.clearInterval(t);
  }, [n]);
  return (
    <div className="cz-mysli" role="status">
      <span className="vh">{teksty.pisze}</span>
      <i aria-hidden="true" />
      <span key={i} className="cz-mysli-t" aria-hidden="true">
        <b>{teksty.mysli[i]}</b>
      </span>
    </div>
  );
}

export function Rozmowa(p: Props) {
  const [silnik] = useState(stworzRozmowe);
  const stan = useMagazyn(silnik.magazyn, (s) => s);
  const red = useReduced();
  const surowyId = useId();
  const id = useMemo(() => `cz${surowyId.replace(/[^a-zA-Z0-9_-]/g, "")}`, [surowyId]);
  const [tekst, setTekst] = useState("");

  const root = useRef<HTMLDivElement>(null);
  const kb = useRef<HTMLButtonElement>(null);
  const skora = useRef<HTMLDivElement>(null);
  const okno = useRef<HTMLElement>(null);
  const mgla = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const pole = useRef<HTMLSpanElement>(null);
  const tafla = useRef<HTMLElement>(null);
  const blask = useRef<HTMLElement>(null);
  const gradient = useRef<SVGLinearGradientElement>(null);

  const { tryb, jezyk, teksty, narzedzia, kontekst, kontener, ukryta, onOtwarte, onPierwsza, onUchwyt, poTurze } = p;

  /* opcje silnika co render (teksty, język, narzędzia) */
  useLayoutEffect(() => {
    silnik.ustawOpcje({
      tryb,
      jezyk,
      teksty,
      narzedzia,
      kontekst,
      kontener: kontener ?? null,
      mniejRuchu: red,
      ukryta: !!ukryta,
      onOtwarte,
      onPierwsza,
      poTurze,
    });
  });

  /* elementy po zamontowaniu */
  useLayoutEffect(() => {
    if (!root.current || !kb.current || !skora.current || !okno.current || !mgla.current || !lista.current || !ta.current || !pole.current || !tafla.current || !blask.current) return;
    return silnik.podepnij({
      root: root.current,
      kb: kb.current,
      skora: skora.current,
      okno: okno.current,
      mgla: mgla.current,
      lista: lista.current,
      ta: ta.current,
      kropla: {
        pole: pole.current,
        tafla: tafla.current,
        blask: blask.current,
        sciezki: Array.from(pole.current.querySelectorAll<SVGPathElement>("path")),
        gradient: gradient.current,
      },
    });
  }, [silnik]);

  useEffect(() => {
    onUchwyt?.(silnik.uchwyt);
    return () => onUchwyt?.(null);
  }, [silnik, onUchwyt]);

  /* Escape zamyka okno; na telefonie (arkusz) Tab nie wychodzi poza okno */
  useEffect(() => {
    if (!stan.otwarte) return;
    const f = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        if (silnik.escape()) e.preventDefault();
        return;
      }
      if (e.key !== "Tab" || !stan.arkusz || !okno.current) return;
      const el = Array.from(okno.current.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],textarea,input:not(:disabled),[tabindex="0"]')).filter(
        (x) => x.offsetParent !== null,
      );
      if (!el.length) return;
      const a = el[0],
        z = el[el.length - 1];
      if (e.shiftKey && document.activeElement === a) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault();
        a.focus();
      }
    };
    document.addEventListener("keydown", f);
    return () => document.removeEventListener("keydown", f);
  }, [stan.otwarte, stan.arkusz, silnik]);

  const dopasuj = () => {
    const t = ta.current;
    if (!t) return;
    t.style.height = "44px";
    t.style.height = `${Math.min(124, t.scrollHeight)}px`;
  };
  const wyslij = (e?: FormEvent) => {
    e?.preventDefault();
    const q = tekst.trim();
    if (!q || stan.mysli) return;
    setTekst("");
    requestAnimationFrame(dopasuj);
    silnik.uchwyt.wyslij(q);
  };
  const klawisz = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      wyslij();
    }
  };

  /* przyciski kart działają jak narzędzia, tylko bez pytania modelu */
  const apiZal: ApiRozmowy = {
    dodajZal: () => {},
    akcja: (t) => silnik.akcja(t),
    bot: () => {},
    notatka: (n) => silnik.notatka(n),
    zamknijArkusz: async () => {
      if (stan.otwarte && stan.arkusz) await silnik.uchwyt.zamknij(true);
    },
    arkusz: () => stan.arkusz,
    wyslij: (q) => silnik.uchwyt.wyslij(q),
  };
  const kz: KontekstZalacznikow = {
    katalog: p.katalog,
    jezyk,
    s: p.slowa,
    wyslij: (q) => silnik.uchwyt.wyslij(q),
    wybierzTermin: (q, z) => silnik.wybierzTermin(q, z),
    zobacz: (oprawka, kolor) => {
      const n = narzedzia(apiZal).otworz_oprawke;
      if (n) void n.wykonaj({ id: oprawka, ...(kolor ? { kolor } : {}) }, apiZal);
    },
    zapytaj: (oprawka, kolor) => {
      const n = narzedzia(apiZal).dodaj_do_zapytania;
      if (n) void n.wykonaj({ id: oprawka, ...(kolor ? { kolor } : {}) }, apiZal);
    },
    notatka: (n) => silnik.notatka(n),
    akcja: (t) => silnik.akcja(t),
  };

  const chipy = stan.chipy?.rodzaj === "start" ? [teksty.podpowiedzi[0], teksty.podpowiedzi[1], teksty.podpowiedzi[2]].filter(Boolean) : (stan.chipy?.lista ?? []);
  const wPanelu = !!kontener;

  return (
    <div
      ref={root}
      className={cn("cz", wPanelu ? "cz-w-panelu" : "cz-strona", stan.otwarte && "otwarte", stan.arkusz && "cz-arkusz", ukryta && "schowane", p.ciemny && "cz-ciemny")}
      data-tryb={tryb}
    >
      <div ref={mgla} className="cz-mgla" aria-hidden="true" onClick={() => void silnik.uchwyt.zamknij()} />
      <div ref={skora} className="cz-skora glass" aria-hidden="true">
        <WarstwySzkla gladkosc={0.6} />
      </div>
      <section
        ref={okno}
        id={`${id}-okno`}
        className="cz-okno"
          data-lenis-prevent=""
        role="dialog"
        aria-modal={stan.arkusz ? true : undefined}
        aria-labelledby={`${id}-tytul`}
        aria-hidden={!stan.otwarte}
        inert={!stan.otwarte}
      >
        <header className="cz-glowa">
          <ZnakWSzkle />
          <div className="cz-nazwa">
            <h2 id={`${id}-tytul`}>{teksty.tytul}</h2>
            <p className="cz-pod">{teksty.podtytul}</p>
          </div>
          <button type="button" className="cz-ikb" onClick={() => silnik.odNowa()} aria-label={teksty.odNowa} title={teksty.odNowa}>
            <Ikona nazwa="powtorz" />
          </button>
          <button type="button" className="cz-ikb" onClick={() => void silnik.uchwyt.zamknij()} aria-label={teksty.zamknij} title={teksty.zamknij}>
            <Ikona nazwa="x" />
          </button>
        </header>
        <div ref={lista} className="cz-lista" data-lenis-prevent="" role="log" aria-live="polite" aria-relevant="additions" aria-label={teksty.tytul} tabIndex={-1}>
          <KontekstZal value={kz}>
            {stan.wpisy.map((w) => (
              <Wiadomosc key={w.id} w={w} teksty={teksty} />
            ))}
          </KontekstZal>
          {stan.mysli && (
            <Mysli teksty={teksty} />
          )}
        </div>
        <div className="cz-dol">
          {chipy.length > 0 && !stan.mysli && (
            <div className="cz-chipy" role="group" aria-label={teksty.podpowiedziEtykieta}>
              {chipy.map((c) => (
                <button key={c} type="button" className="cz-chip" onClick={() => silnik.kliknijChip(c)}>
                  {c}
                </button>
              ))}
            </div>
          )}
          <form className="cz-pisz" onSubmit={wyslij}>
            <textarea
              ref={ta}
              value={tekst}
              onChange={(e) => {
                setTekst(e.target.value);
                dopasuj();
              }}
              onKeyDown={klawisz}
              rows={1}
              maxLength={LIMITY.poleTekstowe}
              placeholder={teksty.placeholder}
              aria-label={teksty.wiadomosc}
              enterKeyHint="send"
              autoComplete="off"
            />
            <button type="submit" className="cz-wyslij" disabled={!tekst.trim() || stan.mysli} aria-label={teksty.wyslij}>
              <Ikona nazwa="wyslij" />
            </button>
          </form>
          <p className="cz-uwaga">{teksty.uwaga}</p>
        </div>
      </section>
      <button
        ref={kb}
        type="button"
        className="cz-kropla"
        aria-expanded={stan.otwarte}
        aria-controls={`${id}-okno`}
        aria-label={stan.otwarte ? teksty.zamknij : stan.nowe ? `${teksty.otworz}. ${teksty.nowa}` : teksty.otworz}
        inert={ukryta || undefined}
        onClick={() => silnik.przelacz()}
        onPointerEnter={(e) => e.pointerType === "mouse" && silnik.hover(true)}
        onPointerLeave={() => silnik.hover(false)}
      >
        <span ref={pole} className="cz-sz" aria-hidden="true">
          <svg className="cz-sz-cien" viewBox="0 0 100 100">
            <path d={KOLO} />
          </svg>
          <i ref={tafla} className="cz-sz-tafla" />
          <i ref={blask} className="cz-sz-blask" />
          <svg className="cz-sz-obw" viewBox="0 0 100 100">
            <defs>
              <clipPath id={`${id}c`}>
                <path d={KOLO} />
              </clipPath>
              <linearGradient ref={gradient} id={`${id}s`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#fff" />
                <stop offset=".10" stopColor="#fff" />
                <stop offset=".135" stopColor="#ff9a3d" />
                <stop offset=".155" stopColor="#3f8cff" />
                <stop offset=".19" className="cz-sz-mid" />
                <stop offset=".5" className="cz-sz-mid" stopOpacity=".5" />
                <stop offset=".81" className="cz-sz-mid" />
                <stop offset=".845" stopColor="#3f8cff" />
                <stop offset=".865" stopColor="#ff9a3d" />
                <stop offset=".90" stopColor="#fff" />
                <stop offset="1" stopColor="#fff" />
              </linearGradient>
            </defs>
            <g clipPath={`url(#${id}c)`}>
              <path className="cz-sz-kr" d={KOLO} />
              <path className="cz-sz-rant" d={KOLO} stroke={`url(#${id}s)`} />
            </g>
          </svg>
        </span>
        <span className="cz-glif">
          <ZnakCzatu />
          <svg className="cz-strz" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6.5 9.5l5.5 5.5 5.5-5.5" />
          </svg>
        </span>
        <span className={cn("cz-nowe", stan.nowe && "on")} aria-hidden="true" />
      </button>
    </div>
  );
}
