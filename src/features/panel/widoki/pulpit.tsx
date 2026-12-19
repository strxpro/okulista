"use client";

import { useEffect, type ReactNode } from "react";
import { useMagazyn } from "@/lib/szyna";
import { minuty } from "@/lib/czas";
import { ZmienTekst } from "@/components/ui/zmien-tekst";
import { Ik, type NazwaIkony } from "../ikony";
import { domow } from "../akcje";
import { pobierzStat, statM, tgM, tgStan, zmianaProc } from "../dane-zdalne";
import { czekajace, magazynAlarm, opisHurt, opisRez, stanW, usluga, wizytyDnia, zeStrony } from "../liczby";
import { useP, useSterownik } from "../sterownik";
import type { Zakladka } from "../typy";
import { DLUGOSC_WIZYTY_MIN } from "@/lib/typy-wspolne";
import { NAZWA_SALONU, fmt, odm, proc, wielka } from "../wspolne";
import { useCzas } from "../zegar";
import { WykresLinia } from "./wykres";

/* PULPIT: powitanie, cztery kafle, dziś w salonach, do zrobienia, ruch na stronie w tym tygodniu */
function Kafel({ z, t, v, sub, ik, busy }: { z: Zakladka; t: string; v: string; sub: string; ik: NazwaIkony; busy?: boolean }) {
  const s = useSterownik();
  return (
    <button type="button" className="pn-kafel" data-k={`kafel-${z}`} aria-busy={busy || undefined} onClick={() => s.idz(z)}>
      <span className="pn-kafel-g">
        <small>{t}</small>
        <Ik n={ik} />
      </span>
      <b>
        <ZmienTekst tekst={v} />
      </b>
      <span className="pn-kafel-s">{sub}</span>
    </button>
  );
}

type Alert = { k: string; tresc: ReactNode; akcja: ReactNode; typ?: "brak" | "ok" };

export function Pulpit() {
  const s = useSterownik();
  const stan = useP((x) => x.stan);
  const { dzis, min, godz } = useCzas();
  const st = useMagazyn(statM, (x) => x.cache["7d"]);
  const tg = useMagazyn(tgM, (x) => x.stan);
  const mozeStat = s.moze("statystyki");
  const mozeUst = s.moze("ustawienia", "edytuje");

  useEffect(() => {
    if (mozeStat) void pobierzStat("7d", stan.katalog, dzis);
    if (mozeUst && !tgM.pobierz().stan) void tgStan();
  }, [mozeStat, mozeUst, stan.katalog, dzis]);

  const dz = stan.wizyty ? wizytyDnia(stan, dzis) : [];
  const nast = dz.find((w) => minuty(w.godzina) + DLUGOSC_WIZYTY_MIN > min);
  const cz = stan.rezerwacje ? czekajace(stan) : null;
  const mag = stan.oprawki ? magazynAlarm(stan) : null;
  const prog = stan.automat?.prog ?? 2,
    ile = stan.automat?.ilosc ?? 3;
  const pow = godz < 5 || godz >= 18 ? "Dobry wieczór" : "Dzień dobry";
  const zd = [stan.wizyty ? (dz.length ? `dziś ${dz.length} ${odm(dz.length, "wizyta", "wizyty", "wizyt")}` : "dziś bez wizyt") : null, cz ? (cz.razem ? `${cz.razem} ${odm(cz.razem, "sprawa czeka", "sprawy czekają", "spraw czeka")} na Ciebie` : "zamówienia zatwierdzone") : null].filter(Boolean);

  /* do zrobienia */
  const al: Alert[] = [];
  const edytujeMag = s.moze("magazyn", "edytuje");
  if (mag) {
    for (const o of mag.brak.slice(0, 4)) {
      const gdzie = stan.ja.salony.filter((x) => !stanW(o.stan, x));
      al.push({
        k: `brak-${o.id}`,
        typ: "brak",
        tresc: (
          <>
            <b>{o.nazwa}</b> nie ma już na półce{stan.ja.salony.length > 1 ? ` (${gdzie.map((x) => NAZWA_SALONU[x]).join(", ")})` : ""}.
          </>
        ),
        akcja: edytujeMag ? (
          <button type="button" className="pn-btn drobny ciemny" onClick={() => void domow(s, "oprawka", o.id, gdzie[0], ile)}>
            Domów {ile}
          </button>
        ) : null,
      });
    }
    const reszta = mag.malo.length - mag.brak.length + mag.maloPoz.length;
    if (reszta > 0)
      al.push({
        k: "malo",
        tresc: `${reszta} ${odm(reszta, "pozycja się kończy", "pozycje się kończą", "pozycji się kończy")}.`,
        akcja: (
          <button type="button" className="pn-btn drobny" onClick={() => s.idz("magazyn", { ui: { mf: "malo" } })}>
            Magazyn
          </button>
        ),
      });
  }
  if (cz?.hurt.length)
    al.push({
      k: "hurt",
      tresc: `${cz.hurt.length} ${odm(cz.hurt.length, "zamówienie u dostawcy czeka", "zamówienia u dostawcy czekają", "zamówień u dostawcy czeka")} na Twoją zgodę.`,
      akcja: (
        <button type="button" className="pn-btn drobny" onClick={() => s.idz("zamowienia", { ui: { zf: "dostawcy" } })}>
          Zatwierdź
        </button>
      ),
    });
  if (cz?.rezerwacje.length)
    al.push({
      k: "rez",
      typ: "ok",
      tresc: `${cz.rezerwacje.length} ${odm(cz.rezerwacje.length, "nowa rezerwacja", "nowe rezerwacje", "nowych rezerwacji")} produktów ze strony.`,
      akcja: (
        <button type="button" className="pn-btn drobny" onClick={() => s.idz("zamowienia", { ui: { zf: "klienci" } })}>
          Zobacz
        </button>
      ),
    });
  if (cz?.zapytania.length)
    al.push({
      k: "zap",
      tresc: `${cz.zapytania.length} ${odm(cz.zapytania.length, "pytanie ze strony czeka", "pytania ze strony czekają", "pytań ze strony czeka")} na odpowiedź.`,
      akcja: (
        <button type="button" className="pn-btn drobny" onClick={() => s.idz("zamowienia", { ui: { zf: "zapytania" } })}>
          Odpowiedz
        </button>
      ),
    });
  const nowe = (stan.wizyty ?? []).filter((w) => zeStrony(w) && w.data >= dzis);
  if (nowe.length)
    al.push({
      k: "nowe-wiz",
      typ: "ok",
      tresc: `${nowe.length} ${odm(nowe.length, "nowa wizyta", "nowe wizyty", "nowych wizyt")} zapisanych przez stronę.`,
      akcja: (
        <button
          type="button"
          className="pn-btn drobny"
          onClick={() => {
            const w = nowe[0];
            s.idz("wizyty", { dz: w.data, ui: { sal: "oba" } });
            s.podswietl(`[data-k="w${w.id}"]`);
          }}
        >
          Zobacz
        </button>
      ),
    });
  if (mozeUst && tg && !tg.polaczony)
    al.push({
      k: "tg",
      tresc: "Raporty na Telegramie nie są jeszcze połączone.",
      akcja: (
        <button
          type="button"
          className="pn-btn drobny"
          onClick={() => {
            s.idz("ustawienia");
            s.podswietl("#pn-tg");
          }}
        >
          Połącz
        </button>
      ),
    });
  const bezZgody = (stan.klienci ?? []).filter((k) => !k.zgody.kontakt.zgoda).length;
  if (bezZgody)
    al.push({
      k: "zgody",
      tresc: `${bezZgody} ${odm(bezZgody, "klient nie ma", "klientów nie ma", "klientów nie ma")} zgody na kontakt.`,
      akcja: (
        <button type="button" className="pn-btn drobny" onClick={() => s.idz("klienci", { ui: { kf: "zgody" } })}>
          Sprawdź
        </button>
      ),
    });

  const pierwszyCz = cz ? (cz.hurt[0] ? opisHurt(cz.hurt[0]) : cz.rezerwacje[0] ? opisRez(cz.rezerwacje[0]) : cz.zapytania[0] ? `Pytanie: ${cz.zapytania[0].imie.split(" ")[0]}` : "") : "";
  const delta = st ? zmianaProc(st) : 0;

  return (
    <>
      <div className="pn-witaj">
        <p className="pn-hero">
          {pow}
          {zd.length ? `. ${wielka(zd.join(", "))}.` : "."}
        </p>
      </div>
      <div className="pn-kafle">
        {stan.wizyty && (
          <Kafel z="wizyty" t="Wizyty dziś" v={String(dz.length)} sub={nast ? `Następna ${nast.godzina}, ${nast.imie}` : "Na dziś to wszystko"} ik="wizyty" />
        )}
        {cz && <Kafel z="zamowienia" t="Czeka na Ciebie" v={String(cz.razem)} sub={cz.razem ? pierwszyCz : "Wszystko zatwierdzone"} ik="zamowienia" />}
        {mag && (
          <Kafel
            z="magazyn"
            t="Kończy się"
            v={String(mag.malo.length)}
            sub={mag.brak.length ? `${mag.brak.length} ${odm(mag.brak.length, "model", "modele", "modeli")} bez sztuk` : `Próg: ${prog} ${odm(prog, "sztuka", "sztuki", "sztuk")}`}
            ik="magazyn"
          />
        )}
        {mozeStat && (
          <Kafel
            z="statystyki"
            t="Odwiedziny, 7 dni"
            v={st ? fmt(st.suma.odwiedziny) : "…"}
            sub={st ? `${delta >= 0 ? "↑" : "↓"} ${proc(Math.abs(delta))} do poprzedniego tygodnia` : "Liczę"}
            ik="statystyki"
            busy={!st}
          />
        )}
      </div>
      <div className="pn-dwa">
        {stan.wizyty && (
          <section className="pn-karta">
            <header className="pn-kh">
              <h4>Dziś w salonach</h4>
              <button type="button" className="pn-link" onClick={() => s.idz("wizyty", { dz: dzis })}>
                Kalendarz <Ik n="strz" />
              </button>
            </header>
            <ol className="pn-dzis">
              {dz.length ? (
                dz.map((w) => {
                  const m = minuty(w.godzina),
                    byla = m + DLUGOSC_WIZYTY_MIN <= min,
                    tu = m <= min && m + DLUGOSC_WIZYTY_MIN > min;
                  return (
                    <li key={w.id} className={`${byla ? "bylo" : ""}${tu ? " teraz" : ""}`} data-k={`pd-${w.id}`}>
                      <time>{w.godzina}</time>
                      <span>
                        <b>{w.imie}</b>
                        <small>
                          {usluga(w)}, {NAZWA_SALONU[w.salon]}
                        </small>
                      </span>
                      {tu ? <em>teraz</em> : zeStrony(w) ? <em className="pn-nowa">ze strony</em> : null}
                    </li>
                  );
                })
              ) : (
                <li className="pn-pusto">Dziś nikt się nie zapisał.</li>
              )}
            </ol>
          </section>
        )}
        <section className="pn-karta">
          <header className="pn-kh">
            <h4>Do zrobienia</h4>
            <span className="pn-licz">
              <ZmienTekst tekst={String(al.length)} />
            </span>
          </header>
          <ul className="pn-alerty">
            {al.length ? (
              al.map((a) => (
                <li key={a.k} className={a.typ} data-k={`al-${a.k}`}>
                  <span className="pn-al-k" aria-hidden="true" />
                  <p>{a.tresc}</p>
                  {a.akcja ?? <span />}
                </li>
              ))
            ) : (
              <li className="pn-pusto">Nic pilnego. Miłego dnia.</li>
            )}
          </ul>
        </section>
      </div>
      {mozeStat && (
        <section className="pn-karta pn-ruch">
          <header className="pn-kh">
            <h4>Strona w tym tygodniu</h4>
            <button type="button" className="pn-link" onClick={() => s.idz("statystyki")}>
              Statystyki <Ik n="strz" />
            </button>
          </header>
          {st ? (
            <WykresLinia dni={st.dni} wys={190} etykieta={`Odwiedziny strony z ostatnich 7 dni, razem ${fmt(st.suma.odwiedziny)}`} />
          ) : (
            <div className="pn-szkielet" style={{ height: 190 }} />
          )}
        </section>
      )}
    </>
  );
}
