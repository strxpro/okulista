"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Oprawka } from "@/server/typy";
import { slowaOprawek, zKolorem } from "@/i18n/oprawki";
import { t, tekst, zl } from "@/i18n/slownik";
import type { Jezyk } from "@/i18n/jezyki";
import { Ikona } from "@/components/ui/ikony";
import { Przycisk } from "@/components/ui/przycisk";
import { Zakladki } from "@/components/ui/zakladki";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { czyMniejRuchu, EXPO } from "@/lib/ruch";
import { bezSierot, ksztalt, lekkosc, rodzajMaterialu, twarz, wymiary } from "./dane";

/*
 * Opis oprawki w podglądzie i na stronie produktu (port opiszOprawke z galeria.js): rodzaj, nazwa, cena, kolory
 * (prawdziwe przyciski), stan w obu salonach, zakładki Opis / Wymiary / Dopasowanie. Zakładki przenikają się
 * w miejscu, wysokość panelu się nie zmienia. Przy Wymiarach linie miary rysują się od zera.
 */
export type SalonKrotki = { id: "skoczow" | "wapienica"; nazwa: string; miasto: string; ulica: string; kod: string };
type Karta = "opis" | "wymiary" | "dopasowanie";

export function stanKlasa(n: number) {
  return n >= 2 ? "" : n === 1 ? " malo" : " sprowadz";
}

export function OpisOprawki({
  o,
  kolor,
  onKolor,
  salony,
  jezyk,
  naglowek = "h2",
}: {
  o: Oprawka;
  kolor: string;
  onKolor(slug: string): void;
  salony: SalonKrotki[];
  jezyk: Jezyk;
  naglowek?: "h1" | "h2";
}) {
  const s = t(slowaOprawek, jezyk);
  const p = (x: string) => (jezyk === "pl" ? bezSierot(x) : x);
  const k0 = o.kolory.find((k) => k.slug === kolor) ?? o.kolory[0];
  const { szk, most, zaus, cala } = wymiary(o);
  const cm = (v: number) => (v / 10).toLocaleString("pl-PL", { maximumFractionDigits: 1 });
  const tw = twarz(cala);
  const H = naglowek;

  return (
    <div className="op-info">
      <p className="op-meta">
        {s.typ[o.typ]}, {s.dla[o.dla]}
      </p>
      <H className="op-nazwa">{o.nazwa}</H>
      <p className="op-cena-v">{zl(o.cena)}</p>
      {o.kolory.length > 0 && (
        <div className="op-kolory">
          <p className="op-etyk">
            {s.kolor}: <ZmienTekst as="b" tekst={tekst(k0.nazwa, jezyk)} />
          </p>
          <div className="op-kol-w" role="group" aria-label={s.kolorOprawki}>
            {o.kolory.map((k) => (
              <button
                key={k.slug}
                type="button"
                className="op-kol"
                aria-pressed={k.slug === k0.slug}
                style={{ "--k": k.hex } as CSSProperties}
                onClick={() => onKolor(k.slug)}
              >
                <i aria-hidden="true" />
                <span>{tekst(k.nazwa, jezyk)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="op-salony">
        <p className="op-etyk">{s.wSalonach}</p>
        <ul>
          {salony.map((sl) => {
            const n = o.stan[sl.id];
            return (
              <li key={sl.id}>
                <span>{sl.miasto}</span>
                <ZmienTekst className={`op-st${stanKlasa(n)}`} tekst={s.sztuk(n)} stan={n === 1 ? "nie" : undefined} />
              </li>
            );
          })}
        </ul>
      </div>
      <KartyOpisu
        etykieta={s.szczegoly}
        opcje={[
          { wartosc: "opis", etykieta: s.zakladka.opis },
          { wartosc: "wymiary", etykieta: s.zakladka.wymiary },
          { wartosc: "dopasowanie", etykieta: s.zakladka.dopasowanie },
        ]}
        resetuj={o.id}
        tresc={{
          opis: (
            <>
              <p className="op-tekst">{p(zKolorem(tekst(o.opis, jezyk), o.id, k0.slug, jezyk))}</p>
              <p className="op-tekst cicho">{p(s[rodzajMaterialu(o)])}</p>
              {o.typ === "przeciwsloneczne" && <p className="op-tekst cicho">{p(s.slonce)}</p>}
              <dl className="op-dane">
                <div>
                  <dt>{s.materialEt}</dt>
                  <dd>{zKolorem(tekst(o.materialOpis, jezyk), o.id, k0.slug, jezyk)}</dd>
                </div>
                <div>
                  <dt>{s.wagaEt}</dt>
                  <dd>{o.waga} g</dd>
                </div>
              </dl>
            </>
          ),
          wymiary: (
            <>
              {szk > 0 && (
                <svg className="op-wym-rys" viewBox="0 0 320 132" aria-hidden="true">
                  <rect className="ob" x="16" y="38" width="122" height="72" rx="32" />
                  <rect className="ob" x="182" y="38" width="122" height="72" rx="32" />
                  <path className="ob" d="M138 58q22-15 44 0" />
                  <path className="mi" d="M16 22h122M16 16v12M138 16v12M138 124h44M138 118v12M182 118v12" />
                  <text x="77" y="13">
                    {szk}
                  </text>
                  <text x="160" y="104">
                    {most}
                  </text>
                </svg>
              )}
              <dl className="op-wym-l">
                {szk > 0 && (
                  <div>
                    <dt>{szk} mm</dt>
                    <dd>{s.szerokoscSzkla}</dd>
                  </div>
                )}
                {most > 0 && (
                  <div>
                    <dt>{most} mm</dt>
                    <dd>{p(s.mostek)}</dd>
                  </div>
                )}
                {zaus > 0 && (
                  <div>
                    <dt>{zaus} mm</dt>
                    <dd>{s.zausznik}</dd>
                  </div>
                )}
                {cala > 0 && (
                  <div>
                    <dt>
                      {s.ok} {cm(cala)} cm
                    </dt>
                    <dd>{s.calaSzerokosc}</dd>
                  </div>
                )}
              </dl>
              <p className="op-tekst cicho">{p(s.trzyLiczby)}</p>
            </>
          ),
          dopasowanie: (
            <ul className="op-rady">
              {tw && (
                <li>
                  <b>{s.twarz[tw]}</b>
                  {cala > 0 && (
                    <span className="cicho">
                      {" "}
                      ({s.oprawkaMa} {cm(cala)} cm)
                    </span>
                  )}
                </li>
              )}
              <li>{p(s.ksztalt[ksztalt(o)])}</li>
              <li>{p(s.lekkie[lekkosc(o.waga)])}</li>
              <li>{p(s.przymiarkaRada)}</li>
            </ul>
          ),
        }}
      />
    </div>
  );
}

/**
 * Przyciski pod opisem: rezerwacja, przymiarka, pytanie. Zwarte (telefon, niskie okno): jeden rząd, rezerwacja z ceną
 * i dwa małe przyciski z ikoną i krótkim podpisem; pełna nazwa zostaje dla czytników ekranu.
 */
export function AkcjeOprawki({
  cena,
  brak,
  zwarte,
  jezyk,
  onZarezerwuj,
  onPrzymierz,
  onZapytaj,
}: {
  cena: number;
  /** nie ma na stanie w żadnym salonie */
  brak: boolean;
  zwarte: boolean;
  jezyk: Jezyk;
  onZarezerwuj(): void;
  onPrzymierz(): void;
  onZapytaj(): void;
}) {
  const s = t(slowaOprawek, jezyk);
  const rezerwuj = brak ? s.zarezerwujSprowadz : s.zarezerwuj;
  if (zwarte)
    return (
      <div className="op-kup zwarte" data-brak={brak ? "" : undefined}>
        <Przycisk id="op-zamow" wariant="ciemny" onClick={onZarezerwuj} aria-label={`${rezerwuj}, ${zl(cena)}`}>
          <span>
            <span className="op-kup-dlugi">{rezerwuj}</span>
            <span className="op-kup-krotki">{s.krotko.zarezerwuj}</span>
            <span className="op-kup-cena">{zl(cena)}</span>
          </span>
        </Przycisk>
        <Przycisk
          className="op-kup-maly"
          wariant="jasny"
          onClick={onPrzymierz}
          aria-label={s.przymierz}
          ikonaPrzed={
            <svg className="ikona" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="6.8" cy="14" r="4" />
              <circle cx="17.2" cy="14" r="4" />
              <path d="M10.8 13.4c.7-.7 1.7-.7 2.4 0M2.9 13l1.8-6M21.1 13l-1.8-6" />
            </svg>
          }
        >
          <span>{s.krotko.przymierz}</span>
        </Przycisk>
        <Przycisk className="op-kup-maly" wariant="jasny" onClick={onZapytaj} aria-label={s.zapytaj} ikonaPrzed={<Ikona nazwa="dymek" className="ikona" />}>
          <span>{s.krotko.zapytaj}</span>
        </Przycisk>
      </div>
    );
  return (
    <div className="op-kup">
      <Przycisk id="op-zamow" wariant="ciemny" onClick={onZarezerwuj}>
        <span>
          {rezerwuj}
          <span className="op-kup-cena">{zl(cena)}</span>
        </span>
      </Przycisk>
      <Przycisk rozmiar="maly" wariant="jasny" onClick={onPrzymierz}>
        {s.przymierz}
      </Przycisk>
      <Przycisk rozmiar="maly" wariant="jasny" onClick={onZapytaj} ikonaPrzed={<Ikona nazwa="dymek" className="ikona" />}>
        {s.zapytaj}
      </Przycisk>
    </div>
  );
}

/** zakładki w opisie: stara treść gaśnie (150 ms), nowa wchodzi z lekkim uniesieniem; przy Wymiarach linie się rysują */
function KartyOpisu({
  etykieta,
  opcje,
  tresc,
  resetuj,
}: {
  etykieta: string;
  opcje: { wartosc: Karta; etykieta: string }[];
  tresc: Record<Karta, ReactNode>;
  resetuj: string;
}) {
  const [karta, setKarta] = useState<Karta>("opis");
  const [cel, setCel] = useState<Karta>("opis");
  const pudlo = useRef<HTMLDivElement>(null);
  const nowa = useRef(false);

  /* inna oprawka: od razu pierwsza zakładka, bez animacji */
  const [byla, setByla] = useState(resetuj);
  if (byla !== resetuj) {
    setByla(resetuj);
    setKarta("opis");
    setCel("opis");
  }

  useEffect(() => {
    if (cel === karta) return;
    const el = pudlo.current;
    if (!el || czyMniejRuchu()) {
      setKarta(cel);
      return;
    }
    let zyje = true;
    const a = el.animate([{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(6px)" }], { duration: 150, easing: "cubic-bezier(.7,0,.84,0)", fill: "forwards" });
    a.finished
      .catch(() => undefined)
      .then(() => {
        if (!zyje) return;
        nowa.current = true;
        setKarta(cel);
      });
    return () => {
      zyje = false;
    };
  }, [cel, karta]);

  useLayoutEffect(() => {
    const el = pudlo.current;
    if (!el || !nowa.current) return;
    nowa.current = false;
    el.getAnimations().forEach((a) => a.cancel());
    el.animate([{ opacity: 0, filter: "blur(6px)", transform: "translateY(8px)" }, { opacity: 1, filter: "blur(0)", transform: "none" }], { duration: 460, easing: EXPO });
    if (karta === "wymiary")
      el.querySelectorAll<SVGPathElement>(".op-wym-rys .mi").forEach((p) => {
        const L = p.getTotalLength ? p.getTotalLength() : 400;
        p.animate([{ strokeDasharray: `${L}`, strokeDashoffset: `${L}` }, { strokeDasharray: `${L}`, strokeDashoffset: "0" }], { duration: 900, delay: 120, easing: EXPO, fill: "backwards" });
      });
  }, [karta]);

  return (
    <>
      <Zakladki className="op-zakl" etykieta={etykieta} opcje={opcje} wartosc={cel} onZmiana={setCel} />
      <div ref={pudlo} className="op-karta" data-k={karta}>
        {tresc[karta]}
      </div>
    </>
  );
}
