"use client";

import { Fragment, useEffect, useLayoutEffect, useRef } from "react";
import { useMagazyn } from "@/lib/szyna";
import { dodajDni, dzienTygodnia } from "@/lib/czas";
import { zdjecieKafla } from "@/lib/galeria";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { DNI_ZAKRESU, pobierzStat, statM, tgM, tgStan, type Zakres } from "../dane-zdalne";
import { Seg } from "../kontrolki";
import { mniej, OUT, RAMPA, SPR } from "../ruch";
import { useP, useSterownik } from "../sterownik";
import { fmt, odm, proc } from "../wspolne";
import { useCzas } from "../zegar";
import { WykresLinia } from "./wykres";

/*
 * STATYSTYKI z GET /api/statystyki?zakres=7d|30d|90d (funkcja telegram). Czysty SVG i paski CSS, stonowane kolory;
 * zieleń i czerwień tylko dla kierunku zmiany. Gdy serwer milczy, liczby są przykładowe i pasek mówi to wprost.
 */
const DN = ["pn", "wt", "śr", "czw", "pt", "sob", "nd"];
const DNP = ["poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota", "niedziela"];

export function Statystyki() {
  const s = useSterownik();
  const zakres = useP((x) => x.ui.zakres);
  const katalog = useP((x) => x.stan.katalog);
  const ust = useP((x) => x.stan.ustawienia.telegram);
  const { dzis } = useCzas();
  const d = useMagazyn(statM, (x) => x.cache[zakres]);
  const tg = useMagazyn(tgM, (x) => x.stan);
  const animowane = useRef<number>(0);

  useEffect(() => {
    void pobierzStat(zakres, katalog, dzis);
    if (!tgM.pobierz().stan && s.moze("ustawienia")) void tgStan();
  }, [zakres, katalog, dzis, s]);

  /* paski rosną, gdy przychodzą nowe liczby */
  useLayoutEffect(() => {
    const W = s.el.widok;
    if (!d || !W || mniej() || animowane.current === d.t) return;
    animowane.current = d.t;
    W.querySelectorAll(".pn-paskiH i, .pn-top i").forEach((e, i) =>
      e.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: 900, delay: 160 + i * 40, easing: RAMPA, fill: "backwards" }),
    );
    W.querySelectorAll(".pn-lejek li").forEach((e, i) =>
      e.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: 900, delay: 200 + i * 70, easing: RAMPA, fill: "backwards", pseudoElement: "::before" }),
    );
    W.querySelectorAll(".pn-stos i").forEach((e, i) =>
      e.animate([{ opacity: 0, transform: "scaleX(.2)" }, { opacity: 1, transform: "none" }], { duration: 760, delay: 200 + i * 90, easing: OUT, fill: "backwards" }),
    );
    W.querySelectorAll(".pn-heat i").forEach((e, i) =>
      e.animate([{ opacity: 0, transform: "scale(.4)" }, { opacity: 1, transform: "none" }], { duration: 520, delay: 220 + (i % 9) * 22 + Math.floor(i / 9) * 40, easing: SPR.e, fill: "backwards" }),
    );
  }, [d, s]);

  const zr = !d ? "Liczę" : d.skad === "serwer" ? (d.czesciowo ? "Z serwera, część przykładowa" : "Dane z serwera") : d.skad === "demo" ? "Z serwera, liczby przykładowe" : "Serwer milczy, liczby przykładowe";
  const pasek = (
    <div className="pn-pasek pn-lepki">
      <Seg
        opcje={[
          ["7d", "7 dni"],
          ["30d", "30 dni"],
          ["90d", "90 dni"],
        ]}
        v={zakres}
        onChange={(v: Zakres) => {
          s.ustawUi({ zakres: v });
          return pobierzStat(v, katalog, dzis);
        }}
        label="Zakres statystyk"
      />
      <span className={d?.skad === "serwer" ? "pn-zrodlo zywo" : "pn-zrodlo"}>
        <i />
        {zr}
      </span>
    </div>
  );
  if (!d)
    return (
      <>
        {pasek}
        <div className="pn-kpi-rzad">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="pn-szkielet" style={{ height: 118 }} />
          ))}
        </div>
        <div className="pn-szkielet" style={{ height: 300 }} />
      </>
    );

  const n = DNI_ZAKRESU[zakres],
    Z = d.zmiana,
    sm = d.suma;
  /* raporty na Telegram: z serwera, a bez niego z harmonogramu */
  let tgN = d.telegram?.raporty ?? 0,
    tgOpis = "przykład, bot nieznany";
  /* licznik raportów z serwera jest zawsze prawdziwy (także gdy ruch na stronie jest jeszcze przykładowy) */
  if (d.telegram && d.skad !== "brak") tgOpis = "wysłane w tym okresie";
  else if (tg) {
    if (!tg.polaczony || !ust.raporty) {
      tgN = 0;
      tgOpis = tg.polaczony ? "raporty są wyłączone" : "bot jeszcze niepołączony";
    } else {
      const od = tg.polaczony_od ? Date.parse(tg.polaczony_od) : 0;
      let c = 0;
      for (let i = 1; i <= n; i++) {
        const dd = dodajDni(dzis, -i);
        if (Date.parse(dd) + 864e5 < od) continue;
        if (ust.dni.includes(dzienTygodnia(dd))) c += ust.godziny.length;
      }
      tgN = c;
      tgOpis = "według harmonogramu";
    }
  }
  const L = d.lejek,
    L0 = L[0]?.[1] || 1,
    sumZr = d.zrodla.reduce((a, x) => a + x[1], 0) || 1,
    sumUr = d.urzadzenia.reduce((a, x) => a + x[1], 0) || 1,
    maxO = Math.max(1, ...d.oprawki.map((x) => x.wyswietlenia));
  const hmax = Math.max(1, ...d.heat.flat()),
    hk = Math.max(1, ...d.heat.map((w) => w.length)),
    H0 = hk > 9 ? 8 : 9;
  let best: [number, number, number] = [0, 0, -1];
  d.heat.forEach((w, r) => w.forEach((v, c) => (v > best[2] ? (best = [r, c, v]) : null)));

  return (
    <>
      {pasek}
      <div className="pn-kpi-rzad">
        <Kpi k="odw" t="Odwiedziny" v={sm.odwiedziny} dl={Z.odwiedziny} n={n} />
        <Kpi k="uni" t="Unikalni goście" v={sm.unikalni} dl={Z.unikalni} n={n} />
        <Kpi k="zap" t="Zapytania o oprawki" v={sm.zapytania} dl={Z.zapytania} n={n} />
        <Kpi k="rez" t="Rezerwacje wizyt" v={sm.rezerwacje} dl={Z.rezerwacje} n={n} />
      </div>
      <section className="pn-karta">
        <header className="pn-kh">
          <h4>Odwiedziny</h4>
          <span className="pn-legenda">
            <i className="l1" />
            wszystkie
            <i className="l2" />
            unikalni
          </span>
        </header>
        <WykresLinia dni={d.dni} wys={240} druga etykieta={`Odwiedziny dzień po dniu, razem ${fmt(sm.odwiedziny)}`} />
      </section>
      <div className="pn-dwa">
        <section className="pn-karta">
          <header className="pn-kh">
            <h4>Skąd przychodzą</h4>
          </header>
          <ul className="pn-paskiH">
            {d.zrodla.map(([k, v]) => (
              <li key={k}>
                <span>{k}</span>
                <i style={{ "--w": (v / sumZr).toFixed(4) }} />
                <b>{proc(v / sumZr)}</b>
              </li>
            ))}
          </ul>
        </section>
        <section className="pn-karta">
          <header className="pn-kh">
            <h4>Urządzenia</h4>
          </header>
          <div className="pn-stos" role="img" aria-label={d.urzadzenia.map(([k, v]) => `${k} ${proc(v / sumUr)}`).join(", ")}>
            {d.urzadzenia.map(([k, v], i) => (
              <i key={k} className={`u${i}`} style={{ "--w": (v / sumUr).toFixed(4) }} />
            ))}
          </div>
          <ul className="pn-leg">
            {d.urzadzenia.map(([k, v], i) => (
              <li key={k}>
                <i className={`u${i}`} />
                {k}
                <b>{proc(v / sumUr)}</b>
              </li>
            ))}
          </ul>
          <div className="pn-male">
            <div>
              <small>Rozmowy z czatem AI</small>
              <b>
                <ZmienTekst tekst={fmt(d.czat.rozmowy)} />
              </b>
              <span>średnio {String(d.czat.wiadomosci).replace(".", ",")} wiadomości</span>
            </div>
            <div>
              <small>Raporty na Telegram</small>
              <b>
                <ZmienTekst tekst={fmt(tgN)} />
              </b>
              <span>{tgOpis}</span>
            </div>
          </div>
        </section>
      </div>
      <div className="pn-dwa">
        <section className="pn-karta">
          <header className="pn-kh">
            <h4>Najczęściej oglądane oprawki</h4>
          </header>
          <ol className="pn-top">
            {d.oprawki.map((x) => {
              const op = katalog.find((q) => q.id === x.id);
              return (
                <li key={x.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {op ? <img src={zdjecieKafla(op)} alt="" loading="lazy" width={54} height={36} /> : <span />}
                  <span className="pn-top-t">
                    <b>{x.n}</b>
                    <i style={{ "--w": (x.wyswietlenia / maxO).toFixed(4) }} />
                  </span>
                  <span className="pn-top-l">
                    <b>{fmt(x.wyswietlenia)}</b>
                    <small>
                      {fmt(x.zapytania)} {odm(x.zapytania, "zapytanie", "zapytania", "zapytań")}
                    </small>
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
        <section className="pn-karta">
          <header className="pn-kh">
            <h4>Od galerii do zapytania</h4>
            <b className="pn-konw">
              <ZmienTekst tekst={proc(d.konw || 0, 1)} />
            </b>
          </header>
          <p className="pn-konw-o">Tyle {d.konwOpis}.</p>
          <ol className="pn-lejek">
            {L.map(([t, v], i) => (
              <li key={t} style={{ "--w": (v / L0).toFixed(4), "--i": i }}>
                <span>{t}</span>
                <b>
                  {fmt(v)}
                  {i > 0 && <small>{proc(v / L0, 1)}</small>}
                </b>
              </li>
            ))}
          </ol>
        </section>
      </div>
      <section className="pn-karta">
        <header className="pn-kh">
          <h4>Kiedy ludzie rezerwują wizyty</h4>
          <span className="pn-legenda skala">
            mniej
            <i />
            więcej
          </span>
        </header>
        {d.heatSzac && <p className="pn-konw-o">Szacunek z rozkładu dni i godzin rezerwacji.</p>}
        <div className="pn-heat" style={{ "--n": hk }} role="img" aria-label={`Rezerwacje według dnia tygodnia i godziny. Najwięcej: ${DNP[best[0]] ?? ""} około ${H0 + best[1]}:00`}>
          <span />
          {Array.from({ length: hk }, (_, c) => (
            <small key={`h${c}`}>{H0 + c}</small>
          ))}
          {d.heat.map((w, r) => (
            <Fragment key={r}>
              <small>{DN[r] ?? ""}</small>
              {Array.from({ length: hk }, (_, c) => {
                const v = w[c] || 0;
                return (
                  <i
                    key={c}
                    style={{ "--v": (v / hmax).toFixed(3) }}
                    title={`${DN[r]} ${H0 + c}:00, ${d.heatSzac ? "około " : ""}${Math.round(v)} ${odm(Math.round(v), "rezerwacja", "rezerwacje", "rezerwacji")}`}
                  />
                );
              })}
            </Fragment>
          ))}
        </div>
      </section>
    </>
  );
}

function Kpi({ k, t, v, dl, n }: { k: string; t: string; v: number; dl: number | null; n: number }) {
  const kier = dl == null ? "brak" : dl > 0.004 ? "w-gore" : dl < -0.004 ? "w-dol" : "";
  return (
    <div className="pn-kpi" data-k={`kpi-${k}`}>
      <small>{t}</small>
      <b>
        <ZmienTekst tekst={fmt(v)} />
      </b>
      <span className={`pn-delta ${kier}`}>
        {kier === "brak" ? (
          <i>przez ostatnie {n} dni</i>
        ) : (
          <>
            {kier ? `${kier === "w-gore" ? "↑ " : "↓ "}${proc(Math.abs(dl!))}` : "bez zmian"}
            <i> do poprzednich {n} dni</i>
          </>
        )}
      </span>
    </div>
  );
}

