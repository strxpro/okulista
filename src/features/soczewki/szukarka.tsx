"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { Ikona } from "@/components/ui/ikony";
import { useSlowa } from "@/i18n/klient";
import { zl } from "@/i18n/slownik";
import { slowaSoczewek } from "@/i18n/soczewki";
import { czyMniejRuchu, EXPO, RAMPA_CSS } from "@/lib/ruch";
import { norm, szukaj } from "./dobor";
import { idPozycji, PRODUCENCI, producent, type Producent, type ProducentId, type Soczewka } from "./katalog";
import { Segmenty } from "./segmenty";
import type { CennikSoczewek } from "./serwer";

/*
 * Pierwszy rząd karty soczewek: cztery firmy (logo w jednym kolorze strony), "Inne" i lupa. Lupa zamienia rząd w pole
 * szukania, pod nim rozwija się lista wszystkich soczewek z cenami; gdy nic nie pasuje, prowadzi do pytania o zamówienie.
 * Logotypy: public/soczewki/logo/<id>.svg rysowane maską w kolorze tekstu. Gdy pliku nie ma, zostaje nazwa złożona pismem.
 */
export type FirmaAlboInne = ProducentId | "inne";
/** otwarte szukanie; sam = otwarte zdarzeniem z innego miejsca strony, więc bez zabierania fokusu */
export type Szukanie = { q: string; sam: boolean };

/* proporcje znaku i wysokość (w em), przy której wszystkie ważą na oku tyle samo: cienkie znaki są wyższe, grube niższe */
const ZNAKI: Record<ProducentId, { pro: number; h: number }> = {
  acuvue: { pro: 176 / 32, h: 1 },
  alcon: { pro: 117 / 32, h: 1.06 },
  cooper: { pro: 720 / 128, h: 1.16 },
  bausch: { pro: 315 / 28, h: 0.66 },
};

function Logo({ firma }: { firma: Producent }) {
  const [brak, setBrak] = useState(false);
  const plik = `/soczewki/logo/${firma.id}.svg`;
  useEffect(() => {
    const i = new Image();
    i.onerror = () => setBrak(true);
    i.src = plik;
    return () => {
      i.onerror = null;
    };
  }, [plik]);
  if (brak) return <span className="so-logo-n">{firma.nazwa}</span>;
  const z = ZNAKI[firma.id];
  return (
    <>
      <span className="vh">{firma.nazwa}</span>
      <i className="so-logo" data-firma={firma.id} aria-hidden="true" style={{ "--plik": `url("${plik}")`, "--pro": z.pro, "--h": z.h } as CSSProperties} />
    </>
  );
}

type Lista = {
  lista: readonly Soczewka[];
  cennik: CennikSoczewek;
  wybrana: string;
  onWybor: (s: Soczewka) => void;
  /** "Nie widzisz swoich? Zapytaj" z tym, co wpisano */
  onPytanie: (q: string) => void;
};

export function Firmy({
  firma,
  onFirma,
  szuka,
  onSzuka,
  ...reszta
}: Lista & {
  firma: FirmaAlboInne;
  onFirma: (f: FirmaAlboInne) => void;
  /** null = schowane */
  szuka: Szukanie | null;
  onSzuka: (s: Szukanie | null) => void;
}) {
  const s = useSlowa(slowaSoczewek);
  const lupa = useRef<HTMLButtonElement>(null);
  return (
    <div className="so-firmy" data-szuka={szuka ? "" : undefined}>
      <Segmenty
        className="so-seg-firmy"
        etykieta={s.firma}
        opcje={[...PRODUCENCI.map((p) => ({ wartosc: p.id as FirmaAlboInne, etykieta: <Logo firma={p} /> })), { wartosc: "inne" as const, etykieta: s.inne }]}
        wartosc={firma}
        onZmiana={onFirma}
        nieaktywne={!!szuka}
      >
        <button ref={lupa} type="button" className="so-lupka" aria-label={s.szukaj} aria-expanded={!!szuka} onClick={() => onSzuka({ q: "", sam: false })}>
          <Ikona nazwa="szukaj" />
          <span aria-hidden="true">{s.szukajKrotko}</span>
        </button>
      </Segmenty>
      {szuka && (
        <Szukaj
          {...reszta}
          q={szuka.q}
          sam={szuka.sam}
          onQ={(q) => onSzuka({ q, sam: szuka.sam })}
          onZamknij={(naLupe) => {
            /* rząd firm jest nieaktywny do końca szukania: najpierw render, potem fokus */
            flushSync(() => onSzuka(null));
            if (naLupe) lupa.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </div>
  );
}

function Szukaj({
  lista,
  cennik,
  wybrana,
  onWybor,
  onPytanie,
  q,
  sam,
  onQ,
  onZamknij,
}: Lista & {
  q: string;
  sam: boolean;
  onQ: (q: string) => void;
  onZamknij: (naLupe: boolean) => void;
}) {
  const s = useSlowa(slowaSoczewek);
  const id = useId();
  const calosc = useRef<HTMLDivElement>(null);
  const pole = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const wejscie = useRef<HTMLInputElement>(null);
  const zamyka = useRef(false);
  const wyniki = norm(q) ? szukaj(lista, q) : lista;
  const [aktywny, setAktywny] = useState(0);
  const akt = Math.min(aktywny, wyniki.length - 1);

  /* pole wyrasta z lupy (prawy koniec rzędu), lista spływa pod nim */
  useLayoutEffect(() => {
    if (!sam) wejscie.current?.focus({ preventScroll: true });
    if (czyMniejRuchu()) return;
    pole.current?.animate([{ clipPath: "inset(0 0 0 calc(100% - 56px) round 26px)", opacity: 0.4 }, { clipPath: "inset(0 0 0 0 round 26px)", opacity: 1 }], { duration: 460, easing: RAMPA_CSS });
    panel.current?.animate(
      [
        { opacity: 0, transform: "translateY(-14px) scale(.985)", filter: "blur(8px)" },
        { opacity: 1, transform: "none", filter: "blur(0)" },
      ],
      { duration: 520, delay: 170, easing: EXPO, fill: "backwards" },
    );
  }, [sam]);

  const zamknij = (naLupe: boolean, potem?: () => void) => {
    if (zamyka.current) return;
    zamyka.current = true;
    const koniec = () => {
      onZamknij(naLupe);
      potem?.();
    };
    if (czyMniejRuchu() || !pole.current) return koniec();
    panel.current?.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-10px) scale(.985)" }], { duration: 170, easing: "ease-in", fill: "forwards" });
    pole.current
      .animate([{ clipPath: "inset(0 0 0 0 round 26px)", opacity: 1 }, { clipPath: "inset(0 0 0 calc(100% - 56px) round 26px)", opacity: 0 }], { duration: 300, easing: RAMPA_CSS, fill: "forwards" })
      .finished.then(koniec, koniec);
  };
  const akcja = useRef(zamknij);
  useEffect(() => {
    akcja.current = zamknij;
  });
  useEffect(() => {
    const poza = (e: PointerEvent) => {
      if (!calosc.current?.contains(e.target as Node)) akcja.current(false);
    };
    document.addEventListener("pointerdown", poza);
    return () => document.removeEventListener("pointerdown", poza);
  }, []);

  /* zaznaczony wiersz zawsze widać: przewija się sama lista, nie strona */
  useEffect(() => {
    const el = panel.current?.querySelector<HTMLElement>('[aria-selected="true"]'),
      ul = el?.parentElement;
    if (!el || !ul) return;
    if (el.offsetTop < ul.scrollTop) ul.scrollTop = el.offsetTop;
    else if (el.offsetTop + el.offsetHeight > ul.scrollTop + ul.clientHeight) ul.scrollTop = el.offsetTop + el.offsetHeight - ul.clientHeight;
  }, [akt, q]);

  const wybierz = (x: Soczewka) => zamknij(true, () => onWybor(x));
  const klawisz = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      zamknij(true);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!wyniki.length || e.target !== wejscie.current) return;
      e.preventDefault();
      setAktywny((akt + (e.key === "ArrowDown" ? 1 : -1) + wyniki.length) % wyniki.length);
    } else if (e.key === "Enter" && e.target === wejscie.current) {
      e.preventDefault();
      /* Enter przytrzymany na lupie powtarza się już w polu: to jeszcze nie wybór */
      if (e.repeat) return;
      if (wyniki[akt]) wybierz(wyniki[akt]);
      else zamknij(false, () => onPytanie(q));
    }
  };

  return (
    <div ref={calosc} className="so-szukaj" role="search" onKeyDown={klawisz}>
      <div ref={pole} className="so-szukaj-pole">
        <Ikona nazwa="szukaj" />
        <input
          ref={wejscie}
          type="text"
          role="combobox"
          aria-label={s.szukaj}
          aria-expanded="true"
          aria-controls={`${id}-l`}
          aria-autocomplete="list"
          aria-activedescendant={wyniki[akt] ? `${id}-${wyniki[akt].id}` : undefined}
          value={q}
          maxLength={60}
          placeholder={s.szukajPole}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          onChange={(e) => {
            onQ(e.target.value);
            setAktywny(0);
          }}
        />
        <button type="button" className="so-x" aria-label={s.zamknij} onClick={() => zamknij(true)}>
          <Ikona nazwa="x" />
        </button>
      </div>
      <div ref={panel} className="so-lista">
        <p className="vh" role="status">
          {q ? s.ileWynikow(wyniki.length) : ""}
        </p>
        {/* klik w wiersz nie zabiera fokusu z pola */}
        <ul id={`${id}-l`} role="listbox" aria-label={s.wyniki} data-wlasny-scroll="" onPointerDown={(e) => e.pointerType === "mouse" && e.preventDefault()} hidden={!wyniki.length}>
          {wyniki.map((x, i) => {
            const ceny = x.opakowania.map((o) => cennik[idPozycji(x, o.sztuk)]?.cena).filter((c) => c !== undefined);
            return (
              <li
                key={x.id}
                id={`${id}-${x.id}`}
                role="option"
                aria-selected={i === akt}
                data-soczewka={x.id}
                data-teraz={x.id === wybrana ? "" : undefined}
                onPointerMove={(e) => e.pointerType === "mouse" && i !== akt && setAktywny(i)}
                onClick={() => wybierz(x)}
              >
                <b>{x.nazwa}</b>
                <small>
                  {producent(x.producent).firma}, {s.okresy[x.okres].toLowerCase()}
                </small>
                <span>{s.od(zl(Math.min(...ceny)))}</span>
              </li>
            );
          })}
        </ul>
        <button type="button" className="so-dopytaj" onClick={() => zamknij(false, () => onPytanie(q))}>
          <span>{wyniki.length ? s.nieWidzisz : s.nic}</span>
          <b>
            {s.zapytaj}
            <Ikona nazwa="strzalka" />
          </b>
        </button>
      </div>
    </div>
  );
}
